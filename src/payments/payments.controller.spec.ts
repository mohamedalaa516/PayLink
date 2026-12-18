/* oxlint-disable typescript/unbound-method */
import { NotFoundException } from '@nestjs/common';
import type {
  IPaymentRepository,
  PaymentEntity,
} from './interfaces/payment-dependencies.interfaces';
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
  let paymentRepo: jest.Mocked<IPaymentRepository> & {
    findAll: jest.Mock<Promise<ReadonlyArray<PaymentEntity>>, []>;
  };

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
    paymentRepo = {
      create: jest.fn(),
      findById: jest.fn().mockResolvedValue(mockPayment),
      update: jest.fn(),
      findAll: jest.fn().mockResolvedValue([mockPayment]),
    };

    controller = new PaymentsController(
      paymentProcessor as unknown as PaymentProcessorService,
      paymentRepo,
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

  it('GET /payments lists payments and GET /payments/:id returns or throws 404', async () => {
    expect(await controller.listPayments()).toEqual([mockPayment]);
    expect(await controller.getPaymentById('pay-001')).toEqual(mockPayment);

    paymentRepo.findById.mockResolvedValueOnce(null);
    await expect(controller.getPaymentById('missing')).rejects.toThrow(
      NotFoundException,
    );

    const noRepoController = new PaymentsController(
      paymentProcessor as unknown as PaymentProcessorService,
    );
    expect(await noRepoController.listPayments()).toEqual([]);
  });
});
