import type {
  IPaymentRepository,
  PaymentEntity,
} from '../payments/interfaces/payment-dependencies.interfaces';
import { PaymentStatus } from '../payments/state-machine';
import type { INotificationObserver } from './notification&reconciliation.interfaces';
import { NotificationDispatcherService } from './notification-dispatcher.service';
import { ReconciliationService } from './reconciliation.service';

describe('Event-Driven Notifications & Nightly Reconciliation (FR-22, FR-23, FR-26)', () => {
  it('notifies SMS, Push, and Email observers and marks channel undelivered after 3 failed attempts', async () => {
    const smsSend = jest.fn().mockRejectedValue(new Error('SMS timeout'));
    const pushSend = jest.fn().mockResolvedValue(undefined);
    const emailSend = jest
      .fn()
      .mockRejectedValueOnce(new Error('SMTP 421'))
      .mockResolvedValueOnce(undefined);

    const observers: INotificationObserver[] = [
      { channel: 'SMS', send: smsSend },
      { channel: 'PUSH', send: pushSend },
      { channel: 'EMAIL', send: emailSend },
    ];

    const dispatcher = new NotificationDispatcherService(
      undefined,
      observers,
      { baseDelayMs: 0 },
    );

    const records = await dispatcher.dispatchEvent({
      userId: 'user-1',
      paymentId: 'pay-77',
      status: PaymentStatus.COMPLETED,
      amount: 352.5,
      occurredAt: new Date('2026-12-18T00:00:00.000Z'),
    });

    expect(smsSend).toHaveBeenCalledTimes(3);
    expect(pushSend).toHaveBeenCalledTimes(1);
    expect(emailSend).toHaveBeenCalledTimes(2);

    const smsRecord = records.find((r) => r.channel === 'SMS');
    const pushRecord = records.find((r) => r.channel === 'PUSH');
    const emailRecord = records.find((r) => r.channel === 'EMAIL');

    expect(smsRecord?.status).toBe('undelivered');
    expect(smsRecord?.attempts).toBe(3);
    expect(pushRecord?.status).toBe('delivered');
    expect(emailRecord?.status).toBe('delivered');
    expect(emailRecord?.attempts).toBe(2);
  });

  it('produces a nightly reconciliation report identifying matched items and discrepancies', async () => {
    const completedPayment: PaymentEntity = {
      id: 'pay-1',
      userId: 'u-1',
      walletId: 'w-1',
      billerCode: 'ELECTROCO',
      billerCategory: 'ELECTRICITY',
      accountNumber: '123',
      billAmount: 350,
      feeAmount: 2.5,
      totalAmount: 352.5,
      status: PaymentStatus.COMPLETED,
      retryCount: 0,
      nextRetryAt: null,
    };

    const unknownPayment: PaymentEntity = {
      id: 'pay-2',
      userId: 'u-2',
      walletId: 'w-2',
      billerCode: 'VODAFONE',
      billerCategory: 'MOBILE',
      accountNumber: '456',
      billAmount: 100,
      feeAmount: 2.5,
      totalAmount: 102.5,
      status: PaymentStatus.UNKNOWN,
      retryCount: 3,
      nextRetryAt: null,
    };

    const repo: jest.Mocked<IPaymentRepository> = {
      create: jest.fn(),
      findById: jest.fn().mockImplementation(async (id: string) => {
        if (id === 'pay-1') return completedPayment;
        if (id === 'pay-2') return unknownPayment;
        return null;
      }),
      update: jest.fn(),
    };

    const recon = new ReconciliationService(repo);
    const report = await recon.reconcileSettlement({
      settlementDate: '2026-12-17',
      items: [
        {
          paymentId: 'pay-1',
          settledAmount: 350,
          outcome: 'CONFIRMED',
        },
        {
          paymentId: 'pay-2',
          settledAmount: 100,
          outcome: 'CONFIRMED',
        },
        {
          paymentId: 'pay-external-only',
          settledAmount: 200,
          outcome: 'CONFIRMED',
        },
      ],
    });

    expect(report.totalSettlementItems).toBe(3);
    expect(report.matchedCount).toBe(1);
    expect(report.discrepancyCount).toBe(2);
    expect(report.discrepancies.map((d) => d.type)).toEqual([
      'STATUS_MISMATCH',
      'MISSING_LOCAL',
    ]);
  });
});
