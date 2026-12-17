import { BadRequestException, NotFoundException } from '@nestjs/common';
import type {
  IPaymentRepository,
  PaymentEntity,
} from '../payments/interfaces/payment-dependencies.interfaces';
import { PaymentStatus } from '../payments/state-machine';
import { BillerCatalogService } from './biller-catalog.service';
import { FeeStrategyType } from './biller-catalog.types';

describe('BillerCatalogService & AdminReportingService', () => {
  let catalog: BillerCatalogService;
  let paymentRepo: jest.Mocked<IPaymentRepository>;

  beforeEach(() => {
    catalog = new BillerCatalogService();
    paymentRepo = {
      create: jest.fn(),
      findById: jest.fn(),
      update: jest.fn(),
    };
  });

  it('adds, edits, and disables a biller and its services', () => {
    const biller = catalog.createBiller({
      code: 'electroco',
      name: 'ElectroCo',
      category: 'electricity',
    });
    expect(biller.code).toBe('ELECTROCO');
    expect(biller.isActive).toBe(true);

    const service = catalog.addService('ELECTROCO', {
      code: 'prepaid',
      name: 'Prepaid Meter',
      minAmount: 10,
      maxAmount: 5000,
    });
    expect(service.code).toBe('PREPAID');

    catalog.updateService('ELECTROCO', 'PREPAID', { maxAmount: 2000 });
    expect(() => catalog.assertCanPay('ELECTROCO', 2500, 'PREPAID')).toThrow(
      BadRequestException,
    );

    catalog.setServiceActive('ELECTROCO', 'PREPAID', false);
    expect(() => catalog.assertCanPay('ELECTROCO', 100, 'PREPAID')).toThrow(
      BadRequestException,
    );

    catalog.setBillerActive('ELECTROCO', false);
    expect(() => catalog.assertCanPay('ELECTROCO', 100)).toThrow(
      BadRequestException,
    );
  });

  it('updates fee strategy, limits, and promotion windows at runtime without redeploying', () => {
    catalog.createBiller({
      code: 'VODAFONE',
      name: 'Vodafone',
      category: 'TELECOM',
    });

    const updated = catalog.updateRuntimePolicy('VODAFONE', {
      feeStrategy: FeeStrategyType.PERCENTAGE,
      perTxMaxAmount: 1500,
      promotion: {
        code: 'DEC26',
        startsAt: new Date('2026-12-01T00:00:00.000Z'),
        endsAt: new Date('2026-12-31T23:59:59.999Z'),
      },
    });

    expect(updated.feeStrategy).toBe(FeeStrategyType.PERCENTAGE);
    expect(updated.perTxMaxAmount).toBe(1500);
    expect(updated.promotion?.code).toBe('DEC26');
    expect(catalog.getRuntimePolicy('VODAFONE').feeStrategy).toBe(
      FeeStrategyType.PERCENTAGE,
    );
  });

  it('throws NotFoundException for unknown biller code', () => {
    expect(() => catalog.getRuntimePolicy('MISSING')).toThrow(NotFoundException);
  });

  it('computes daily financial totals including 40% agent commission and net platform fee', async () => {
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
        agentId: 'agent-1', // 40% of 5 = 2.00 commission, 3.00 net platform fee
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


  });
});
