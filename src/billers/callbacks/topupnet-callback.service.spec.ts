import type {
  INotificationService,
  IPaymentRepository,
  IWalletLedgerService,
  PaymentEntity,
} from '../../payments/interfaces/payment-dependencies.interfaces';
import { PaymentStateMachine, PaymentStatus } from '../../payments/state-machine';
import { TopUpNetCallbackService } from './topupnet-callback.service';

describe('TopUpNetCallbackService (FR-14 & Hard Case #6)', () => {
  let stateMachine: PaymentStateMachine;
  let storedPayments: Map<string, PaymentEntity>;
  let paymentRepository: jest.Mocked<IPaymentRepository>;
  let walletLedgerService: jest.Mocked<IWalletLedgerService>;
  let notificationService: jest.Mocked<INotificationService>;
  let service: TopUpNetCallbackService;

  beforeEach(() => {
    stateMachine = new PaymentStateMachine();
    storedPayments = new Map<string, PaymentEntity>();

    storedPayments.set('pay-top-1', {
      id: 'pay-top-1',
      userId: 'user-1',
      walletId: 'wallet-1',
      billerCode: 'TOPUPNET',
      billerCategory: 'mobile',
      accountNumber: '01012345678',
      billAmount: 100,
      feeAmount: 1.5,
      totalAmount: 101.5,
      status: PaymentStatus.UNKNOWN,
      retryCount: 0,
      nextRetryAt: new Date(Date.now() + 60_000),
      billerReference: 'TOP-pay-top-1',
    });

    paymentRepository = {
      create: jest.fn(),
      findById: jest.fn(async (id: string) => {
        const found = storedPayments.get(id);
        return found ? { ...found } : null;
      }),
      update: jest.fn(async (payment: PaymentEntity) => {
        storedPayments.set(payment.id, { ...payment });
        return { ...payment };
      }),
    };

    walletLedgerService = {
      holdFunds: jest.fn().mockResolvedValue({ success: true }),
      captureHold: jest.fn().mockResolvedValue(undefined),
      releaseHold: jest.fn().mockResolvedValue(undefined),
    };

    notificationService = {
      notifyPaymentStatus: jest.fn().mockResolvedValue(undefined),
    };

    service = new TopUpNetCallbackService(
      stateMachine,
      paymentRepository,
      walletLedgerService,
      notificationService,
    );
  });

  it('completes an UNKNOWN payment and captures held funds on "success" callback', async () => {
    const result = await service.handleCallback({
      paymentId: 'pay-top-1',
      transactionId: 'TOP-pay-top-1',
      status: 'success',
    });

    expect(result).toEqual({
      acknowledged: true,
      duplicate: false,
      paymentId: 'pay-top-1',
      finalStatus: PaymentStatus.COMPLETED,
    });
    expect(storedPayments.get('pay-top-1')?.status).toBe(PaymentStatus.COMPLETED);
    expect(walletLedgerService.captureHold).toHaveBeenCalledTimes(1);
    expect(notificationService.notifyPaymentStatus).toHaveBeenCalledWith(
      expect.objectContaining({
        paymentId: 'pay-top-1',
        status: PaymentStatus.COMPLETED,
      }),
    );
  });

  it('ignores duplicate "success" callbacks without double-capturing funds (Hard Case #6)', async () => {
    const payload = {
      paymentId: 'pay-top-1',
      transactionId: 'TOP-pay-top-1',
      status: 'success' as const,
    };

    const first = await service.handleCallback(payload);
    const second = await service.handleCallback(payload);

    expect(first.duplicate).toBe(false);
    expect(second.duplicate).toBe(true);
    expect(second.acknowledged).toBe(true);
    expect(second.finalStatus).toBe(PaymentStatus.COMPLETED);
    expect(walletLedgerService.captureHold).toHaveBeenCalledTimes(1);
    expect(notificationService.notifyPaymentStatus).toHaveBeenCalledTimes(1);
  });

  it('transitions UNKNOWN -> FAILED -> REFUNDED and releases hold on "failed" callback', async () => {
    const result = await service.handleCallback({
      paymentId: 'pay-top-1',
      transactionId: 'TOP-pay-top-1',
      status: 'failed',
      reason: 'Subscriber line barred',
    });

    expect(result).toEqual({
      acknowledged: true,
      duplicate: false,
      paymentId: 'pay-top-1',
      finalStatus: PaymentStatus.REFUNDED,
    });
    expect(storedPayments.get('pay-top-1')?.status).toBe(PaymentStatus.REFUNDED);
    expect(storedPayments.get('pay-top-1')?.failureReason).toBe('Subscriber line barred');
    expect(walletLedgerService.releaseHold).toHaveBeenCalledTimes(1);
    expect(walletLedgerService.captureHold).not.toHaveBeenCalled();
  });

  it('never rolls back a COMPLETED payment if notification delivery throws (Hard Case #5)', async () => {
    notificationService.notifyPaymentStatus.mockRejectedValueOnce(new Error('SMS gateway down'));

    const result = await service.handleCallback({
      paymentId: 'pay-top-1',
      transactionId: 'TOP-pay-top-1',
      status: 'success',
    });

    expect(result.finalStatus).toBe(PaymentStatus.COMPLETED);
    expect(storedPayments.get('pay-top-1')?.status).toBe(PaymentStatus.COMPLETED);
    expect(walletLedgerService.captureHold).toHaveBeenCalledTimes(1);
  });
});