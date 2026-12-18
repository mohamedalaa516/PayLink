import {
  NotificationDispatcherService,
} from '../notification&reconciliation/notification-dispatcher.service';
import type { INotificationObserver } from '../notification&reconciliation/notification&reconciliation.interfaces';
import { ReconciliationService } from '../notification&reconciliation/reconciliation.service';
import {
  IdempotencyService,
  InMemoryIdempotencyStore,
} from '../payments/idempotency';
import type {
  IBillerAdapter,
  IBillerAdapterFactory,
  IFeeCalculator,
  IFraudCheckService,
  IPaymentRepository,
  IWalletLedgerService,
  PaymentEntity,
} from '../payments/interfaces/payment-dependencies.interfaces';
import { PaymentProcessorService } from '../payments/processor/payment-processor.service';
import { UnknownRetryScheduler } from '../payments/retry';
import {
  PaymentStateMachine,
  PaymentStatus,
} from '../payments/state-machine';

describe('Hard Cases #5 & #7 (Final Delivery)', () => {
  describe('Hard Case #5: SMS outage never rolls back a COMPLETED payment', () => {
    it('completes payment, captures funds, and marks SMS undelivered after 3 retries while Push/Email succeed', async () => {
      const stateMachine = new PaymentStateMachine();
      const idempotencyService = new IdempotencyService(
        new InMemoryIdempotencyStore(),
      );
      const retryScheduler = new UnknownRetryScheduler();

      const smsSend = jest
        .fn()
        .mockRejectedValue(new Error('SMS gateway 503 Service Unavailable'));
      const pushSend = jest.fn().mockResolvedValue(undefined);
      const emailSend = jest.fn().mockResolvedValue(undefined);

      const observers: INotificationObserver[] = [
        { channel: 'SMS', send: smsSend },
        { channel: 'PUSH', send: pushSend },
        { channel: 'EMAIL', send: emailSend },
      ];

      const notificationDispatcher = new NotificationDispatcherService(
        undefined,
        observers,
        { baseDelayMs: 0 },
      );

      const fraudCheckService: jest.Mocked<IFraudCheckService> = {
        validate: jest.fn().mockResolvedValue({ passed: true }),
      };

      const walletLedgerService: jest.Mocked<IWalletLedgerService> = {
        holdFunds: jest.fn().mockResolvedValue({ success: true }),
        captureHold: jest.fn().mockResolvedValue(undefined),
        releaseHold: jest.fn().mockResolvedValue(undefined),
      };

      const feeCalculator: jest.Mocked<IFeeCalculator> = {
        calculate: jest.fn().mockReturnValue({
          feeAmount: 2.5,
          totalAmount: 352.5,
        }),
      };

      const billerAdapter: jest.Mocked<IBillerAdapter> = {
        sendPayment: jest.fn().mockResolvedValue({
          outcome: 'CONFIRMED',
          billerReference: 'ELEC-HC5-001',
        }),
        queryPaymentStatus: jest.fn(),
      };

      const billerAdapterFactory: jest.Mocked<IBillerAdapterFactory> = {
        getAdapter: jest.fn().mockReturnValue(billerAdapter),
      };

      const paymentRepository: jest.Mocked<IPaymentRepository> = {
        create: jest.fn().mockImplementation(async (input) => ({
          id: 'pay-hc5',
          ...input,
        })),
        findById: jest.fn(),
        update: jest.fn().mockImplementation(async (p) => ({ ...p })),
      };

      const processor = new PaymentProcessorService(
        stateMachine,
        idempotencyService,
        retryScheduler,
        fraudCheckService,
        walletLedgerService,
        feeCalculator,
        notificationDispatcher,
        billerAdapterFactory,
        paymentRepository,
      );

      const result = await processor.processPayment({
        userId: 'user-hc5',
        walletId: 'wallet-hc5',
        idempotencyKey: 'idem-hc5-001',
        billerCode: 'ELECTROCO',
        billerCategory: 'ELECTRICITY',
        accountNumber: '123456',
        billAmount: 350,
      });

      // Allow fire-and-forget notifySafely() promise to settle
      await new Promise((resolve) => setImmediate(resolve));

      // Payment remains COMPLETED and funds are captured, NEVER released
      expect(result.status).toBe(PaymentStatus.COMPLETED);
      expect(result.billerReference).toBe('ELEC-HC5-001');
      expect(walletLedgerService.captureHold).toHaveBeenCalledTimes(1);
      expect(walletLedgerService.releaseHold).not.toHaveBeenCalled();

      // SMS retried 3 times then marked undelivered; Push & Email unaffected
      expect(smsSend).toHaveBeenCalledTimes(3);
      expect(pushSend).toHaveBeenCalledTimes(1);
      expect(emailSend).toHaveBeenCalledTimes(1);

      const deliveries =
        notificationDispatcher.getDeliveriesForPayment('pay-hc5');
      expect(deliveries.find((d) => d.channel === 'SMS')?.status).toBe(
        'undelivered',
      );
      expect(deliveries.find((d) => d.channel === 'SMS')?.attempts).toBe(3);
      expect(deliveries.find((d) => d.channel === 'PUSH')?.status).toBe(
        'delivered',
      );
      expect(deliveries.find((d) => d.channel === 'EMAIL')?.status).toBe(
        'delivered',
      );
    });
  });

  describe('Hard Case #7: Settlement mismatch is flagged in nightly reconciliation', () => {
    it('flags STATUS_MISMATCH, AMOUNT_MISMATCH, and MISSING_LOCAL without mutating completed payments', async () => {
      const store = new Map<string, PaymentEntity>([
        [
          'pay-matched',
          {
            id: 'pay-matched',
            userId: 'u-1',
            walletId: 'w-1',
            billerCode: 'ELECTROCO',
            billerCategory: 'ELECTRICITY',
            accountNumber: '111',
            billAmount: 350,
            feeAmount: 2.5,
            totalAmount: 352.5,
            status: PaymentStatus.COMPLETED,
            retryCount: 0,
            nextRetryAt: null,
          },
        ],
        [
          'pay-status-mismatch',
          {
            id: 'pay-status-mismatch',
            userId: 'u-2',
            walletId: 'w-2',
            billerCode: 'VODAFONE',
            billerCategory: 'MOBILE',
            accountNumber: '222',
            billAmount: 100,
            feeAmount: 2.5,
            totalAmount: 102.5,
            status: PaymentStatus.UNKNOWN,
            retryCount: 3,
            nextRetryAt: null,
          },
        ],
        [
          'pay-amount-mismatch',
          {
            id: 'pay-amount-mismatch',
            userId: 'u-3',
            walletId: 'w-3',
            billerCode: 'WATERCO',
            billerCategory: 'WATER',
            accountNumber: '333',
            billAmount: 200,
            feeAmount: 2,
            totalAmount: 202,
            status: PaymentStatus.COMPLETED,
            retryCount: 0,
            nextRetryAt: null,
          },
        ],
      ]);

      const repo: jest.Mocked<IPaymentRepository> = {
        create: jest.fn(),
        findById: jest.fn().mockImplementation(async (id) => store.get(id) ?? null),
        update: jest.fn(),
      };

      const recon = new ReconciliationService(repo);
      const report = await recon.reconcileSettlement({
        settlementDate: '2026-12-18',
        items: [
          { paymentId: 'pay-matched', settledAmount: 350, outcome: 'CONFIRMED' },
          {
            paymentId: 'pay-status-mismatch',
            settledAmount: 100,
            outcome: 'CONFIRMED',
          },
          {
            paymentId: 'pay-amount-mismatch',
            settledAmount: 185,
            outcome: 'CONFIRMED',
          },
          {
            paymentId: 'pay-missing-local',
            settledAmount: 75,
            outcome: 'CONFIRMED',
          },
        ],
      });

      expect(report.totalSettlementItems).toBe(4);
      expect(report.matchedCount).toBe(1);
      expect(report.discrepancyCount).toBe(3);

      expect(report.discrepancies).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            paymentId: 'pay-status-mismatch',
            type: 'STATUS_MISMATCH',
          }),
          expect.objectContaining({
            paymentId: 'pay-amount-mismatch',
            type: 'AMOUNT_MISMATCH',
          }),
          expect.objectContaining({
            paymentId: 'pay-missing-local',
            type: 'MISSING_LOCAL',
          }),
        ]),
      );

      // Reconciliation reports discrepancies; it never blindly overwrites local records
      expect(repo.update).not.toHaveBeenCalled();
    });
  });
});
