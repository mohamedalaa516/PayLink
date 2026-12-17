/* oxlint-disable typescript/unbound-method */
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { IdempotencyService, InMemoryIdempotencyStore } from '../idempotency';
import type {
  IBillerAdapter,
  IBillerAdapterFactory,
  IFeeCalculator,
  IFraudCheckService,
  INotificationService,
  IPaymentRuntimeRules,
  IPaymentRepository,
  IWalletLedgerService,
  PaymentEntity,
} from '../interfaces/payment-dependencies.interfaces';
import { UnknownRetryScheduler } from '../retry';
import { PaymentStateMachine, PaymentStatus } from '../state-machine';
import {
  PaymentProcessorService,
  type ProcessPaymentDto,
} from './payment-processor.service';

describe('PaymentProcessorService', () => {
  let service: PaymentProcessorService;
  let stateMachine: PaymentStateMachine;
  let idempotencyStore: InMemoryIdempotencyStore;
  let idempotencyService: IdempotencyService;
  let retryScheduler: UnknownRetryScheduler;

  let fraudCheckService: jest.Mocked<IFraudCheckService>;
  let walletLedgerService: jest.Mocked<IWalletLedgerService>;
  let feeCalculator: jest.Mocked<IFeeCalculator>;
  let notificationService: jest.Mocked<INotificationService>;
  let billerAdapter: jest.Mocked<IBillerAdapter>;
  let billerAdapterFactory: jest.Mocked<IBillerAdapterFactory>;
  let paymentRepository: jest.Mocked<IPaymentRepository>;

  const baseDto: ProcessPaymentDto = {
    userId: 'user-1',
    walletId: 'wallet-1',
    idempotencyKey: 'idem-001',
    billerCode: 'ELECTROCO',
    billerCategory: 'ELECTRICITY',
    accountNumber: '123456',
    billAmount: 350,
  };

  beforeEach(() => {
    stateMachine = new PaymentStateMachine();
    idempotencyStore = new InMemoryIdempotencyStore();
    idempotencyService = new IdempotencyService(idempotencyStore);
    retryScheduler = new UnknownRetryScheduler();

    fraudCheckService = {
      validate: jest.fn().mockResolvedValue({ passed: true }),
    };

    walletLedgerService = {
      holdFunds: jest.fn().mockResolvedValue({ success: true }),
      captureHold: jest.fn().mockResolvedValue(undefined),
      releaseHold: jest.fn().mockResolvedValue(undefined),
      reverseCommission: jest.fn().mockResolvedValue(undefined),
    };

    feeCalculator = {
      calculate: jest.fn().mockReturnValue({
        feeAmount: 2.5,
        totalAmount: 352.5,
      }),
    };

    notificationService = {
      notifyPaymentStatus: jest.fn().mockResolvedValue(undefined),
    };

    billerAdapter = {
      sendPayment: jest.fn().mockResolvedValue({
        outcome: 'CONFIRMED',
        billerReference: 'ELEC-REF-999',
      }),
      queryPaymentStatus: jest.fn(),
    };

    billerAdapterFactory = {
      getAdapter: jest.fn().mockReturnValue(billerAdapter),
    };

    paymentRepository = {
      create: jest.fn().mockImplementation(async (input) => ({
        id: 'pay-001',
        ...input,
      })),
      findById: jest.fn(),
      update: jest.fn().mockImplementation(async (payment) => ({ ...payment })),
    };

    service = new PaymentProcessorService(
      stateMachine,
      idempotencyService,
      retryScheduler,
      fraudCheckService,
      walletLedgerService,
      feeCalculator,
      notificationService,
      billerAdapterFactory,
      paymentRepository,
    );
  });

  describe('processPayment', () => {
    it('completes happy path: INITIATED -> FUNDS_HELD -> SENT_TO_BILLER -> COMPLETED', async () => {
      const result = await service.processPayment(baseDto);

      expect(result.status).toBe(PaymentStatus.COMPLETED);
      expect(result.billerReference).toBe('ELEC-REF-999');
      expect(result.feeAmount).toBe(2.5);
      expect(result.totalAmount).toBe(352.5);

      expect(walletLedgerService.holdFunds).toHaveBeenCalledWith({
        walletId: 'wallet-1',
        paymentId: 'pay-001',
        amount: 352.5,
      });
      expect(walletLedgerService.captureHold).toHaveBeenCalledWith({
        walletId: 'wallet-1',
        paymentId: 'pay-001',
        amount: 352.5,
        feeAmount: 2.5,
        commissionAmount: 0,
        agentId: undefined,
      });
      expect(notificationService.notifyPaymentStatus).toHaveBeenCalledWith({
        userId: 'user-1',
        paymentId: 'pay-001',
        status: PaymentStatus.COMPLETED,
        amount: 352.5,
        reason: undefined,
      });
    });

    it('returns cached result on idempotent duplicate without calling fraud, wallet, or biller', async () => {
      const firstResult = await service.processPayment(baseDto);

      jest.clearAllMocks();

      const secondResult = await service.processPayment(baseDto);

      expect(secondResult).toEqual(firstResult);
      expect(fraudCheckService.validate).not.toHaveBeenCalled();
      expect(walletLedgerService.holdFunds).not.toHaveBeenCalled();
      expect(billerAdapter.sendPayment).not.toHaveBeenCalled();
      expect(paymentRepository.create).not.toHaveBeenCalled();
    });

    it('transitions INITIATED -> REJECTED on fraud check failure and never touches wallet or biller', async () => {
      fraudCheckService.validate.mockResolvedValue({
        passed: false,
        reason: 'Daily limit exceeded',
      });

      const result = await service.processPayment(baseDto);

      expect(result.status).toBe(PaymentStatus.REJECTED);
      expect(result.failureReason).toBe('Daily limit exceeded');
      expect(walletLedgerService.holdFunds).not.toHaveBeenCalled();
      expect(billerAdapter.sendPayment).not.toHaveBeenCalled();
      expect(notificationService.notifyPaymentStatus).toHaveBeenCalledWith(
        expect.objectContaining({
          status: PaymentStatus.REJECTED,
          reason: 'Daily limit exceeded',
        }),
      );
    });

    it('transitions INITIATED -> REJECTED on insufficient funds and never calls biller', async () => {
      walletLedgerService.holdFunds.mockResolvedValue({
        success: false,
        reason: 'Insufficient available balance',
      });

      const result = await service.processPayment(baseDto);

      expect(result.status).toBe(PaymentStatus.REJECTED);
      expect(result.failureReason).toBe('Insufficient available balance');
      expect(billerAdapter.sendPayment).not.toHaveBeenCalled();
      expect(walletLedgerService.captureHold).not.toHaveBeenCalled();
    });

    it('credits 40 percent of the fee as agent commission only after biller confirmation', async () => {
      const result = await service.processPayment({ ...baseDto, agentId: 'agent-1' });

      expect(result.status).toBe(PaymentStatus.COMPLETED);
      expect(result.commissionAmount).toBe(1);
      expect(walletLedgerService.captureHold).toHaveBeenCalledWith({
        walletId: 'wallet-1',
        paymentId: 'pay-001',
        amount: 352.5,
        feeAmount: 2.5,
        commissionAmount: 1,
        agentId: 'agent-1',
      });
    });

    it('uses the agent daily limit tier whenever an agent initiates a payment', async () => {
      const paymentRuntimeRules: jest.Mocked<IPaymentRuntimeRules> = {
        getPaymentRules: jest.fn().mockResolvedValue({
          dailyLimit: '12000.00',
          minPayment: '5.00',
          maxPayment: '10000.00',
        }),
      };
      const processor = new PaymentProcessorService(
        stateMachine,
        idempotencyService,
        retryScheduler,
        fraudCheckService,
        walletLedgerService,
        feeCalculator,
        notificationService,
        billerAdapterFactory,
        paymentRepository,
        undefined,
        undefined,
        paymentRuntimeRules,
      );

      await processor.processPayment({
        ...baseDto,
        agentId: 'agent-1',
        verificationTier: 'verified',
      });

      expect(paymentRuntimeRules.getPaymentRules).toHaveBeenCalledWith('ELECTROCO', 'agent');
      expect(fraudCheckService.validate).toHaveBeenCalledWith(expect.objectContaining({
        dailyLimit: '12000.00',
      }));
    });

    it('handles biller REFUSED: SENT_TO_BILLER -> FAILED -> REFUNDED and releases hold', async () => {
      billerAdapter.sendPayment.mockResolvedValue({
        outcome: 'REFUSED',
        reason: 'ERR_AMOUNT_EXCEEDED',
      });

      const result = await service.processPayment(baseDto);

      expect(result.status).toBe(PaymentStatus.REFUNDED);
      expect(result.failureReason).toBe('ERR_AMOUNT_EXCEEDED');
      expect(walletLedgerService.releaseHold).toHaveBeenCalledWith({
        walletId: 'wallet-1',
        paymentId: 'pay-001',
        amount: 352.5,
        reason: 'ERR_AMOUNT_EXCEEDED',
      });
      expect(walletLedgerService.captureHold).not.toHaveBeenCalled();
    });

    it('handles biller TIMEOUT: SENT_TO_BILLER -> UNKNOWN and schedules nextRetryAt at +1 min', async () => {
      billerAdapter.sendPayment.mockResolvedValue({ outcome: 'TIMEOUT' });

      const beforeCall = Date.now();
      const result = await service.processPayment(baseDto);
      const afterCall = Date.now();

      expect(result.status).toBe(PaymentStatus.UNKNOWN);
      expect(result.retryCount).toBe(0);
      expect(result.nextRetryAt).toBeInstanceOf(Date);

      const scheduledMs = result.nextRetryAt!.getTime();
      expect(scheduledMs).toBeGreaterThanOrEqual(beforeCall + 60_000);
      expect(scheduledMs).toBeLessThanOrEqual(afterCall + 60_000);

      expect(walletLedgerService.captureHold).not.toHaveBeenCalled();
      expect(walletLedgerService.releaseHold).not.toHaveBeenCalled();
    });

    it('does not fail a COMPLETED payment when notification provider throws (Hard Case #5)', async () => {
      notificationService.notifyPaymentStatus.mockRejectedValue(
        new Error('SMS gateway 503'),
      );

      const result = await service.processPayment(baseDto);

      expect(result.status).toBe(PaymentStatus.COMPLETED);
      expect(walletLedgerService.captureHold).toHaveBeenCalledTimes(1);
    });

    it('releases idempotency lock when an unexpected error occurs so client can retry', async () => {
      billerAdapter.sendPayment.mockRejectedValueOnce(
        new Error('Unexpected socket reset'),
      );

      await expect(service.processPayment(baseDto)).rejects.toThrow(
        'Unexpected socket reset',
      );

      // Lock was released, so retrying with the exact same idempotencyKey succeeds
      billerAdapter.sendPayment.mockResolvedValueOnce({
        outcome: 'CONFIRMED',
        billerReference: 'ELEC-RETRY-OK',
      });

      const retryResult = await service.processPayment(baseDto);
      expect(retryResult.status).toBe(PaymentStatus.COMPLETED);
      expect(retryResult.billerReference).toBe('ELEC-RETRY-OK');
    });
  });

  describe('retryUnknownPayment', () => {
    const createUnknownPayment = (
      overrides: Partial<PaymentEntity> = {},
    ): PaymentEntity => ({
      id: 'pay-unknown-1',
      userId: 'user-1',
      walletId: 'wallet-1',
      billerCode: 'ELECTROCO',
      billerCategory: 'ELECTRICITY',
      accountNumber: '123456',
      billAmount: 350,
      feeAmount: 2.5,
      totalAmount: 352.5,
      status: PaymentStatus.UNKNOWN,
      retryCount: 0,
      nextRetryAt: new Date('2026-12-12T12:01:00.000Z'),
      ...overrides,
    });

    it('resolves UNKNOWN -> COMPLETED when biller confirms on retry', async () => {
      paymentRepository.findById.mockResolvedValue(createUnknownPayment());
      billerAdapter.queryPaymentStatus.mockResolvedValue({
        outcome: 'CONFIRMED',
        billerReference: 'ELEC-LATE-OK',
      });

      const result = await service.retryUnknownPayment('pay-unknown-1');

      expect(result.status).toBe(PaymentStatus.COMPLETED);
      expect(result.billerReference).toBe('ELEC-LATE-OK');
      expect(result.nextRetryAt).toBeNull();
      expect(walletLedgerService.captureHold).toHaveBeenCalledTimes(1);
      expect(notificationService.notifyPaymentStatus).toHaveBeenCalledWith(
        expect.objectContaining({ status: PaymentStatus.COMPLETED }),
      );
    });

    it('calculates and captures agent commission when an unknown payment later confirms', async () => {
      paymentRepository.findById.mockResolvedValue(
        createUnknownPayment({ agentId: 'agent-1' }),
      );
      billerAdapter.queryPaymentStatus.mockResolvedValue({ outcome: 'CONFIRMED' });

      const result = await service.retryUnknownPayment('pay-unknown-1');

      expect(result.commissionAmount).toBe(1);
      expect(walletLedgerService.captureHold).toHaveBeenCalledWith(expect.objectContaining({
        commissionAmount: 1,
        agentId: 'agent-1',
      }));
    });

    it('resolves UNKNOWN -> FAILED -> REFUNDED when biller refuses on retry', async () => {
      paymentRepository.findById.mockResolvedValue(createUnknownPayment());
      billerAdapter.queryPaymentStatus.mockResolvedValue({
        outcome: 'REFUSED',
        reason: 'Payment not found at biller',
      });

      const result = await service.retryUnknownPayment('pay-unknown-1');

      expect(result.status).toBe(PaymentStatus.REFUNDED);
      expect(result.failureReason).toBe('Payment not found at biller');
      expect(result.nextRetryAt).toBeNull();
      expect(walletLedgerService.releaseHold).toHaveBeenCalledTimes(1);
      expect(notificationService.notifyPaymentStatus).toHaveBeenCalledWith(
        expect.objectContaining({ status: PaymentStatus.REFUNDED }),
      );
    });

    it('increments retryCount and schedules +5 min on second TIMEOUT', async () => {
      paymentRepository.findById.mockResolvedValue(
        createUnknownPayment({ retryCount: 0 }),
      );
      billerAdapter.queryPaymentStatus.mockResolvedValue({
        outcome: 'TIMEOUT',
      });

      const beforeCall = Date.now();
      const result = await service.retryUnknownPayment('pay-unknown-1');
      const afterCall = Date.now();

      expect(result.status).toBe(PaymentStatus.UNKNOWN);
      expect(result.retryCount).toBe(1);
      expect(result.nextRetryAt).toBeInstanceOf(Date);
      expect(result.nextRetryAt!.getTime()).toBeGreaterThanOrEqual(
        beforeCall + 300_000,
      );
      expect(result.nextRetryAt!.getTime()).toBeLessThanOrEqual(
        afterCall + 300_000,
      );
    });

    it('stops retrying and does not call biller once retryCount reaches 3', async () => {
      paymentRepository.findById.mockResolvedValue(
        createUnknownPayment({ retryCount: 3, nextRetryAt: null }),
      );

      const result = await service.retryUnknownPayment('pay-unknown-1');

      expect(result.status).toBe(PaymentStatus.UNKNOWN);
      expect(result.retryCount).toBe(3);
      expect(billerAdapter.queryPaymentStatus).not.toHaveBeenCalled();
      expect(paymentRepository.update).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when payment does not exist', async () => {
      paymentRepository.findById.mockResolvedValue(null);

      await expect(service.retryUnknownPayment('missing-id')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('throws BadRequestException when payment is not in UNKNOWN status', async () => {
      paymentRepository.findById.mockResolvedValue(
        createUnknownPayment({ status: PaymentStatus.COMPLETED }),
      );

      await expect(
        service.retryUnknownPayment('pay-unknown-1'),
      ).rejects.toThrow(BadRequestException);
    });

    it('reverses recorded commission for a completed agent payment', async () => {
      paymentRepository.findById.mockResolvedValue(createUnknownPayment({
        status: PaymentStatus.COMPLETED,
        agentId: 'agent-1',
        commissionAmount: 1,
      }));

      await service.reverseAgentCommission('pay-unknown-1', 'refund approved');

      expect(walletLedgerService.reverseCommission).toHaveBeenCalledWith({
        walletId: 'wallet-1',
        paymentId: 'pay-unknown-1',
        agentId: 'agent-1',
        amount: 1,
        reason: 'refund approved',
        idempotencyKey: 'commission-reversal:pay-unknown-1',
      });
    });
  });
});