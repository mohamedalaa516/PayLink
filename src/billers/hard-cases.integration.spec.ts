import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Test } from '@nestjs/testing';
import { IdempotencyService } from '../payments/idempotency';
import {
  BILLER_ADAPTER_FACTORY,
  FEE_CALCULATOR,
  FRAUD_CHECK_SERVICE,
  NOTIFICATION_SERVICE,
  PAYMENT_REPOSITORY,
  WALLET_LEDGER_SERVICE,
  type BillerResponse,
  type CreatePaymentInput,
  type FeeCalculationInput,
  type FeeCalculationResult,
  type IFeeCalculator,
  type IFraudCheckService,
  type INotificationService,
  type IPaymentRepository,
  type IWalletLedgerService,
  type PaymentEntity,
  type PaymentStatusNotificationInput,
  type SendPaymentInput,
} from '../payments/interfaces/payment-dependencies.interfaces';
import { PaymentProcessorService } from '../payments/processor/payment-processor.service';
import { UnknownRetryScheduler } from '../payments/retry';
import { PaymentStateMachine, PaymentStatus } from '../payments/state-machine';
import { AquaCoAdapter } from './adapters/aquaco.adapter';
import { ElectroCoAdapter } from './adapters/electroco.adapter';
import { TopUpNetAdapter } from './adapters/topupnet.adapter';
import { TopUpNetCallbackService } from './callbacks/topupnet-callback.service';
import {
  BILLER_CONFIG,
  loadBillerConfig,
  type BillerConfig,
} from './config/biller.config';
import { BillerAdapterFactory } from './factory/biller-adapter.factory';
import { BillerHttpClient } from './http/biller-http.client';
import {
  BILLER_ADAPTERS,
  type BillInquiryResult,
  type IExtendedBillerAdapter,
} from './interfaces/biller-integration.interfaces';

class InMemoryWalletLedger implements IWalletLedgerService {
  private availablePiasters: number;
  private heldPiasters = 0;
  public captureCount = 0;
  public releaseCount = 0;

  constructor(initialAvailableEgp: number) {
    this.availablePiasters = Math.round(initialAvailableEgp * 100);
  }

  get availableEgp(): number {
    return this.availablePiasters / 100;
  }

  get heldEgp(): number {
    return this.heldPiasters / 100;
  }

  holdFunds(input: { amount: number }) {
    const amountPiasters = Math.round(input.amount * 100);
    if (this.availablePiasters < amountPiasters) {
      return Promise.resolve({ success: false, reason: 'Insufficient funds' });
    }
    this.availablePiasters -= amountPiasters;
    this.heldPiasters += amountPiasters;
    return Promise.resolve({ success: true });
  }

  captureHold(input: { amount: number }) {
    const amountPiasters = Math.round(input.amount * 100);
    this.heldPiasters -= amountPiasters;
    this.captureCount += 1;
    return Promise.resolve();
  }

  releaseHold(input: { amount: number }) {
    const amountPiasters = Math.round(input.amount * 100);
    this.heldPiasters -= amountPiasters;
    this.availablePiasters += amountPiasters;
    this.releaseCount += 1;
    return Promise.resolve();
  }
}

class InMemoryPaymentRepository implements IPaymentRepository {
  private seq = 1;
  private readonly store = new Map<string, PaymentEntity>();

  create(input: CreatePaymentInput): Promise<PaymentEntity> {
    const entity: PaymentEntity = {
      ...input,
      id: `PAY-HC-${this.seq++}`,
    };
    this.store.set(entity.id, { ...entity });
    return Promise.resolve({ ...entity });
  }

  findById(id: string): Promise<PaymentEntity | null> {
    const found = this.store.get(id);
    return Promise.resolve(found ? { ...found } : null);
  }

  update(payment: PaymentEntity): Promise<PaymentEntity> {
    this.store.set(payment.id, { ...payment });
    return Promise.resolve({ ...payment });
  }
}

class ExactDecimalFeeCalculator implements IFeeCalculator {
  calculate(input: FeeCalculationInput): FeeCalculationResult {
    const billPiasters = Math.round(input.billAmount * 100);
    let feePiasters = 0;

    if (input.billerCategory === 'electricity' || input.billerCategory === 'water') {
      feePiasters = 250;
    } else if (input.billerCategory === 'mobile') {
      feePiasters = Math.max(100, Math.floor((billPiasters * 3 + 100) / 200));
    } else if (input.billerCategory === 'internet') {
      feePiasters = billPiasters <= 20000 ? 200 : 400;
    }

    return {
      feeAmount: feePiasters / 100,
      totalAmount: (billPiasters + feePiasters) / 100,
    };
  }
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function startLocalServer(
  handler: (req: IncomingMessage, res: ServerResponse) => void | Promise<void>,
): Promise<{ server: http.Server; baseUrl: string }> {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      void handler(req, res);
    });
    server.listen(0, '127.0.0.1', () => {
      const address = server.address() as AddressInfo;
      resolve({ server, baseUrl: `http://127.0.0.1:${address.port}` });
    });
  });
}

function closeLocalServer(server: http.Server): Promise<void> {
  return new Promise((resolve) => {
    server.close(() => resolve());
  });
}

function flushMicrotasks(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

describe('PayLink Biller Integration Hard Cases (#2, #3, #6, #8 & NFR-3)', () => {
  let electroServer: http.Server;
  let aquaServer: http.Server;
  let topUpServer: http.Server;
  let electroBaseUrl: string;
  let aquaBaseUrl: string;
  let topUpBaseUrl: string;

  const activeTimers = new Set<NodeJS.Timeout>();
  let electroMode: 'NORMAL' | 'DELAY_12S' | 'OUTAGE' = 'NORMAL';
  let aquaMode: 'NORMAL' | 'REFUSE_XML' = 'NORMAL';

  let paymentProcessor: PaymentProcessorService;
  let callbackService: TopUpNetCallbackService;
  let adapterFactory: BillerAdapterFactory;
  let walletLedger: InMemoryWalletLedger;
  let paymentRepo: InMemoryPaymentRepository;
  let notifications: PaymentStatusNotificationInput[];

  beforeAll(async () => {
    const electro = await startLocalServer(async (req, res) => {
      await readBody(req);
      if (electroMode === 'OUTAGE') {
        res.writeHead(503, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ errorCode: 'SERVICE_UNAVAILABLE', message: 'ElectroCo outage' }));
        return;
      }

      if (electroMode === 'DELAY_12S') {
        const timer = setTimeout(() => {
          activeTimers.delete(timer);
          if (!res.writableEnded) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ status: 'CONFIRMED', billerReference: 'ELEC-LATE' }));
          }
        }, 12_000);
        activeTimers.add(timer);
        req.on('close', () => {
          clearTimeout(timer);
          activeTimers.delete(timer);
        });
        return;
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'CONFIRMED', billerReference: 'ELEC-OK' }));
    });
    electroServer = electro.server;
    electroBaseUrl = electro.baseUrl;

    const aqua = await startLocalServer(async (req, res) => {
      const xml = await readBody(req);
      const txMatch = xml.match(/<ClientTxRef>([^<]*)<\/ClientTxRef>/);
      const txRef = txMatch ? txMatch[1] : 'UNKNOWN';

      if (aquaMode === 'REFUSE_XML') {
        res.writeHead(200, { 'Content-Type': 'text/xml; charset=utf-8' });
        res.end(
          `<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>` +
            `<SubmitWaterPaymentResponse>` +
            `<ClientTxRef>${txRef}</ClientTxRef>` +
            `<TxOutcome>REJECTED</TxOutcome>` +
            `<FaultCode>ERR_AMOUNT_EXCEEDED</FaultCode>` +
            `<FaultDetail>Payment 250.00 EGP exceeds due water bill 200.00 EGP</FaultDetail>` +
            `</SubmitWaterPaymentResponse></soap:Body></soap:Envelope>`,
        );
        return;
      }

      res.writeHead(200, { 'Content-Type': 'text/xml; charset=utf-8' });
      res.end(
        `<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>` +
          `<SubmitWaterPaymentResponse>` +
          `<ClientTxRef>${txRef}</ClientTxRef>` +
          `<TxOutcome>ACCEPTED</TxOutcome>` +
          `<WaterReceiptNo>AQUA-${txRef}</WaterReceiptNo>` +
          `</SubmitWaterPaymentResponse></soap:Body></soap:Envelope>`,
      );
    });
    aquaServer = aqua.server;
    aquaBaseUrl = aqua.baseUrl;

    const topUp = await startLocalServer(async (req, res) => {
      const raw = await readBody(req);
      const body = raw ? (JSON.parse(raw) as { paymentId?: string }) : {};
      const paymentId = body.paymentId ?? 'UNKNOWN';

      res.writeHead(202, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          status: 'accepted',
          paymentId,
          transactionId: `TOP-${paymentId}`,
        }),
      );
    });
    topUpServer = topUp.server;
    topUpBaseUrl = topUp.baseUrl;
  });

  afterAll(async () => {
    for (const timer of activeTimers) {
      clearTimeout(timer);
    }
    activeTimers.clear();
    await Promise.all([
      closeLocalServer(electroServer),
      closeLocalServer(aquaServer),
      closeLocalServer(topUpServer),
    ]);
  });

  beforeEach(async () => {
    electroMode = 'NORMAL';
    aquaMode = 'NORMAL';
    walletLedger = new InMemoryWalletLedger(500);
    paymentRepo = new InMemoryPaymentRepository();
    notifications = [];

    const config: BillerConfig = {
      ...loadBillerConfig({}),
      electroCoBaseUrl: electroBaseUrl,
      aquaCoBaseUrl: aquaBaseUrl,
      topUpNetBaseUrl: topUpBaseUrl,
    };

    const fraudStub: IFraudCheckService = {
      validate: () => Promise.resolve({ passed: true }),
    };

    const notificationStub: INotificationService = {
      notifyPaymentStatus: (input) => {
        notifications.push(input);
        return Promise.resolve();
      },
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        PaymentStateMachine,
        PaymentProcessorService,
        TopUpNetCallbackService,
        BillerHttpClient,
        ElectroCoAdapter,
        AquaCoAdapter,
        TopUpNetAdapter,
        BillerAdapterFactory,
        { provide: BILLER_CONFIG, useValue: config },
        {
          provide: BILLER_ADAPTERS,
          useFactory: (
            electroCo: ElectroCoAdapter,
            aquaCo: AquaCoAdapter,
            topUpNet: TopUpNetAdapter,
          ) => [electroCo, aquaCo, topUpNet],
          inject: [ElectroCoAdapter, AquaCoAdapter, TopUpNetAdapter],
        },
        { provide: BILLER_ADAPTER_FACTORY, useExisting: BillerAdapterFactory },
        { provide: FRAUD_CHECK_SERVICE, useValue: fraudStub },
        { provide: WALLET_LEDGER_SERVICE, useValue: walletLedger },
        { provide: FEE_CALCULATOR, useValue: new ExactDecimalFeeCalculator() },
        { provide: NOTIFICATION_SERVICE, useValue: notificationStub },
        { provide: PAYMENT_REPOSITORY, useValue: paymentRepo },
        {
          provide: IdempotencyService,
          useValue: {
            checkOrLock: () => Promise.resolve({ status: 'ACQUIRED' }),
            markCompleted: () => Promise.resolve(),
            releaseOnFailure: () => Promise.resolve(),
          },
        },
        {
          provide: UnknownRetryScheduler,
          useValue: {
            getNextRetryAt: (retryCount: number) =>
              new Date(Date.now() + ([60_000, 300_000, 900_000][retryCount] ?? 0)),
            shouldRetry: (retryCount: number) => retryCount < 3,
          },
        },
      ],
    }).compile();

    paymentProcessor = moduleRef.get(PaymentProcessorService);
    callbackService = moduleRef.get(TopUpNetCallbackService);
    adapterFactory = moduleRef.get(BillerAdapterFactory);
  });

  it(
    'Hard Case #2: ElectroCo takes 12s -> 10s live timeout triggers -> payment becomes UNKNOWN and funds stay held',
    async () => {
      electroMode = 'DELAY_12S';
      expect(loadBillerConfig({}).timeoutMs).toBe(10_000);

      const startedAt = Date.now();
      const payment = await paymentProcessor.processPayment({
        userId: 'user-sara',
        walletId: 'wallet-sara',
        idempotencyKey: 'idem-hc2',
        billerCode: 'ELECTROCO',
        billerCategory: 'electricity',
        accountNumber: '123456',
        billAmount: 350,
      });
      const elapsedMs = Date.now() - startedAt;
      await flushMicrotasks();

      expect(elapsedMs).toBeGreaterThanOrEqual(9_900);
      expect(elapsedMs).toBeLessThan(11_800);
      expect(payment.status).toBe(PaymentStatus.UNKNOWN);
      expect(payment.nextRetryAt).toBeInstanceOf(Date);
      expect(walletLedger.availableEgp).toBe(147.5);
      expect(walletLedger.heldEgp).toBe(352.5);
      expect(walletLedger.captureCount).toBe(0);
      expect(walletLedger.releaseCount).toBe(0);
      expect(notifications).toHaveLength(1);
      expect(notifications[0]?.status).toBe(PaymentStatus.UNKNOWN);
    },
    20_000,
  );

  it('Hard Case #3: AquaCo refuses with SOAP XML error code -> FAILED -> REFUNDED, hold released, SMS notification sent with reason', async () => {
    aquaMode = 'REFUSE_XML';

    const payment = await paymentProcessor.processPayment({
      userId: 'user-sara',
      walletId: 'wallet-sara',
      idempotencyKey: 'idem-hc3',
      billerCode: 'AQUACO',
      billerCategory: 'water',
      accountNumber: 'WTR-1001',
      billAmount: 250,
    });
    await flushMicrotasks();

    expect(payment.status).toBe(PaymentStatus.REFUNDED);
    expect(payment.failureReason).toContain('ERR_AMOUNT_EXCEEDED');
    expect(payment.failureReason).toContain('exceeds due water bill');
    expect(walletLedger.availableEgp).toBe(500);
    expect(walletLedger.heldEgp).toBe(0);
    expect(walletLedger.releaseCount).toBe(1);
    expect(walletLedger.captureCount).toBe(0);
    expect(notifications).toHaveLength(1);
    expect(notifications[0]).toEqual(
      expect.objectContaining({
        userId: 'user-sara',
        paymentId: payment.id,
        status: PaymentStatus.REFUNDED,
        amount: 252.5,
      }),
    );
    expect(notifications[0]?.reason).toContain('ERR_AMOUNT_EXCEEDED');
  });

  it('Hard Case #6: TopUpNet accepts async then sends duplicate "success" callbacks -> completes once without double charge', async () => {
    const payment = await paymentProcessor.processPayment({
      userId: 'user-sara',
      walletId: 'wallet-sara',
      idempotencyKey: 'idem-hc6',
      billerCode: 'TOPUPNET',
      billerCategory: 'mobile',
      accountNumber: '01012345678',
      billAmount: 100,
    });
    await flushMicrotasks();

    expect(payment.status).toBe(PaymentStatus.UNKNOWN);
    expect(walletLedger.heldEgp).toBe(101.5);
    expect(walletLedger.availableEgp).toBe(398.5);

    const firstCb = await callbackService.handleCallback({
      paymentId: payment.id,
      transactionId: `TOP-${payment.id}`,
      status: 'success',
    });
    const secondCb = await callbackService.handleCallback({
      paymentId: payment.id,
      transactionId: `TOP-${payment.id}`,
      status: 'success',
    });

    expect(firstCb.duplicate).toBe(false);
    expect(firstCb.finalStatus).toBe(PaymentStatus.COMPLETED);
    expect(secondCb.duplicate).toBe(true);
    expect(secondCb.acknowledged).toBe(true);
    expect(secondCb.finalStatus).toBe(PaymentStatus.COMPLETED);
    expect(walletLedger.captureCount).toBe(1);
    expect(walletLedger.heldEgp).toBe(0);
    expect(walletLedger.availableEgp).toBe(398.5);
  });

  it('Hard Case #8: Adding a new biller (NetCo) works through unmodified PaymentProcessorService & BillerAdapterFactory', async () => {
    class NetCoBatchAdapter implements IExtendedBillerAdapter {
      readonly billerCode = 'NETCO';

      sendPayment(input: SendPaymentInput): Promise<BillerResponse> {
        return Promise.resolve({
          outcome: 'CONFIRMED',
          billerReference: `NETCO-${input.paymentId}`,
        });
      }

      queryPaymentStatus(paymentId: string): Promise<BillerResponse> {
        return Promise.resolve({
          outcome: 'CONFIRMED',
          billerReference: `NETCO-${paymentId}`,
        });
      }

      inquireBill(accountNumber: string): Promise<BillInquiryResult> {
        return Promise.resolve({
          billerCode: this.billerCode,
          accountNumber,
          billAmount: 250,
          currency: 'EGP',
        });
      }
    }

    adapterFactory.registerAdapter(new NetCoBatchAdapter());

    const payment = await paymentProcessor.processPayment({
      userId: 'user-sara',
      walletId: 'wallet-sara',
      idempotencyKey: 'idem-hc8',
      billerCode: 'NETCO',
      billerCategory: 'internet',
      accountNumber: 'NET-7788',
      billAmount: 250,
    });

    expect(payment.status).toBe(PaymentStatus.COMPLETED);
    expect(payment.billerReference).toBe(`NETCO-${payment.id}`);
    expect(payment.feeAmount).toBe(4);
    expect(payment.totalAmount).toBe(254);
    expect(walletLedger.availableEgp).toBe(246);
    expect(walletLedger.heldEgp).toBe(0);
    expect(walletLedger.captureCount).toBe(1);
  });

  it('NFR-3 Resilience: ElectroCo outage (503) does not disrupt concurrent payments to AquaCo', async () => {
    electroMode = 'OUTAGE';
    aquaMode = 'NORMAL';

    const [electroPayment, aquaPayment] = await Promise.all([
      paymentProcessor.processPayment({
        userId: 'user-sara',
        walletId: 'wallet-sara',
        idempotencyKey: 'idem-nfr3-elec',
        billerCode: 'ELECTROCO',
        billerCategory: 'electricity',
        accountNumber: '123456',
        billAmount: 100,
      }),
      paymentProcessor.processPayment({
        userId: 'user-sara',
        walletId: 'wallet-sara',
        idempotencyKey: 'idem-nfr3-aqua',
        billerCode: 'AQUACO',
        billerCategory: 'water',
        accountNumber: 'WTR-1001',
        billAmount: 200,
      }),
    ]);

    expect(electroPayment.status).toBe(PaymentStatus.UNKNOWN);
    expect(aquaPayment.status).toBe(PaymentStatus.COMPLETED);
    expect(aquaPayment.billerReference).toBe(`AQUA-${aquaPayment.id}`);
    // 500.00 - 102.50 (held for ElectroCo) - 202.50 (captured for AquaCo) = 195.00 available, 102.50 held
    expect(walletLedger.availableEgp).toBe(195);
    expect(walletLedger.heldEgp).toBe(102.5);
  });
});