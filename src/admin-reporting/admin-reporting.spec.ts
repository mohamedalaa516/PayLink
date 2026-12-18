import { AdminReportingService } from '../admin-reporting/admin-reporting.service';
import type {
  IPaymentRepository,
  PaymentEntity,
} from '../payments/interfaces/payment-dependencies.interfaces';
import { PaymentStatus } from '../payments/state-machine';

describe('AdminReportingService', () => {
  let reporting: AdminReportingService;
  let paymentRepo: jest.Mocked<IPaymentRepository>;

  beforeEach(() => {
    paymentRepo = {
      create: jest.fn(),
      findById: jest.fn(),
      update: jest.fn(),
    };

    reporting = new AdminReportingService(paymentRepo);
  });

  it('should calculate daily totals correctly', async () => {
    const payments: PaymentEntity[] = [
      {
        id: 'p-1',
        userId: 'u-1',
        walletId: 'w-1',
        billerCode: 'ELECTROCO',
        billerCategory: 'ELECTRICITY',
        accountNumber: '111',
        billAmount: 400,
        feeAmount: 5,
        totalAmount: 405,
        status: PaymentStatus.COMPLETED,
        retryCount: 0,
        nextRetryAt: null,
        agentId: 'agent-1',
      },
      {
        id: 'p-2',
        userId: 'u-2',
        walletId: 'w-2',
        billerCode: 'ELECTROCO',
        billerCategory: 'ELECTRICITY',
        accountNumber: '222',
        billAmount: 100,
        feeAmount: 2.5,
        totalAmount: 102.5,
        status: PaymentStatus.COMPLETED,
        retryCount: 0,
        nextRetryAt: null,
      },
      {
        id: 'p-3',
        userId: 'u-3',
        walletId: 'w-3',
        billerCode: 'ELECTROCO',
        billerCategory: 'ELECTRICITY',
        accountNumber: '333',
        billAmount: 200,
        feeAmount: 2.5,
        totalAmount: 202.5,
        status: PaymentStatus.REFUNDED,
        retryCount: 0,
        nextRetryAt: null,
      },
    ];

    const report = await reporting.getDailyTotals('2026-12-17', payments);

    expect(report.completedCount).toBe(2);
    expect(report.refundedCount).toBe(1);
    expect(report.grossBillAmount).toBe(500);
    expect(report.totalFees).toBe(7.5);
    expect(report.totalCollected).toBe(507.5);
    expect(report.agentCommissionTotal).toBe(2);
    expect(report.netPlatformFee).toBe(5.5);
  });
});
