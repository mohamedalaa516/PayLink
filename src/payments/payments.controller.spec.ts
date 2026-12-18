/* oxlint-disable typescript/unbound-method */
import type { PaymentEntity } from './interfaces/payment-dependencies.interfaces';
import { PaymentsController } from './payments.controller';
import type {
  PaymentProcessorService,
  ProcessPaymentDto,
} from './processor';
import { PaymentStatus } from './state-machine';

describe('PaymentsController', () => {
  let controller: PaymentsController;
  let paymentProcessor: jest.Mocked<
    Pick<PaymentProcessorService, 'processPayment' | 'retryUnknownPayment'>
  >;

  const mockPayment: PaymentEntity = {
    id: 'pay-001',
    userId: 'user-1',
    walletId: 'wallet-1',
    billerCode: 'ELECTROCO',
    billerCategory: 'ELECTRICITY',
    accountNumber: '123456',
    billAmount: 350,
    feeAmount: 2.5,
    totalAmount: 352.5,
    status: PaymentStatus.COMPLETED,
    retryCount: 0,
    nextRetryAt: null,
    billerReference: 'ELEC-REF-999',
  };

  beforeEach(() => {
    paymentProcessor = {
      processPayment: jest.fn().mockResolvedValue(mockPayment),
      retryUnknownPayment: jest.fn().mockResolvedValue(mockPayment),
    };

    controller = new PaymentsController(
      paymentProcessor as unknown as PaymentProcessorService,
    );
  });

  it('POST /payments delegates to PaymentProcessorService.processPayment', async () => {
    const dto: ProcessPaymentDto = {
      userId: 'user-1',
      walletId: 'wallet-1',
      idempotencyKey: 'idem-001',
      billerCode: 'ELECTROCO',
      billerCategory: 'ELECTRICITY',
      accountNumber: '123456',
      billAmount: 350,
    };

    const result = await controller.createPayment(dto);

    expect(result).toEqual(mockPayment);
    expect(paymentProcessor.processPayment).toHaveBeenCalledWith(dto);
  });

  it('POST /payments/:id/retry delegates to PaymentProcessorService.retryUnknownPayment', async () => {
    const result = await controller.retryUnknownPayment('pay-001');

    expect(result).toEqual(mockPayment);
    expect(paymentProcessor.retryUnknownPayment).toHaveBeenCalledWith(
      'pay-001',
    );
  });
});