import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PaymentStatus } from '../payments/state-machine';
import { NotificationDispatcherService } from './notification-dispatcher.service';
import { NotificationReconciliationController } from './notification-reconciliation.controller';
import { ReconciliationService } from './reconciliation.service';

describe('NotificationReconciliationController', () => {
  let dispatcher: NotificationDispatcherService;
  let controller: NotificationReconciliationController;

  beforeEach(() => {
    dispatcher = new NotificationDispatcherService();
    dispatcher.registerObserver({
      channel: 'SMS',
      send: async () => undefined,
    });
    const reconciliation = new ReconciliationService({
      findById: async (id) =>
        id === 'PAY-1'
          ? {
              id: 'PAY-1',
              userId: 'u-1',
              walletId: 'w-1',
              billerCode: 'ELECTROCO',
              billerCategory: 'electricity',
              accountNumber: '123456',
              billAmount: 350,
              feeAmount: 2.5,
              totalAmount: 352.5,
              status: PaymentStatus.COMPLETED,
              retryCount: 0,
              nextRetryAt: null,
            }
          : null,
      findAll: async () => [],
    });
    controller = new NotificationReconciliationController(
      dispatcher,
      reconciliation,
    );
  });

  it('exposes notification delivery lookups and validates status filter', async () => {
    await dispatcher.notifyPaymentStatus({
      userId: 'u-1',
      paymentId: 'PAY-1',
      status: PaymentStatus.COMPLETED,
      amount: 352.5,
    });

    expect(controller.getDeliveriesForPayment('PAY-1')).toHaveLength(1);
    expect(controller.getDeliveriesByStatus('delivered')).toHaveLength(1);
    expect(() => controller.getDeliveriesByStatus('invalid')).toThrow(
      BadRequestException,
    );
  });

  it('runs settlement reconciliation and retrieves stored reports', async () => {
    const report = await controller.runReconciliation({
      settlementDate: '2026-12-18',
      items: [
        { paymentId: 'PAY-1', settledAmount: 350, outcome: 'CONFIRMED' },
      ],
    });

    expect(report.matchedCount).toBe(1);
    expect(controller.getReport('2026-12-18').settlementDate).toBe(
      '2026-12-18',
    );
    expect(() => controller.getReport('2020-01-01')).toThrow(NotFoundException);
  });
});
