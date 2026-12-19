import type { DataSource } from 'typeorm';

import { PaymentStatus } from '../state-machine';
import { DatabasePaymentRepository } from './database-payment-repository';

describe('DatabasePaymentRepository', () => {
  const createdAt = new Date('2026-12-19T10:00:00.000Z');
  let repository: DatabasePaymentRepository;
  let paymentRepo: {
    create: jest.Mock;
    save: jest.Mock;
    findOne: jest.Mock;
    find: jest.Mock;
  };
  let idempotencyRepo: { findOne: jest.Mock };

  function makeRow(overrides: Record<string, unknown> = {}) {
    return {
      id: '42',
      reference: 'PAY-test',
      payerAccountId: '7',
      initiatedByAccountId: '7',
      serviceId: null,
      billReference: '123456',
      billerReference: null,
      billAmount: '350.0000',
      serviceFee: '2.5000',
      totalAmount: '352.5000',
      status: 'Initiated',
      failureReason: null,
      retryCount: 0,
      nextRetryAt: null,
      idempotencyKeyId: '9',
      walletId: '11',
      billerCode: 'ELECTROCO',
      billerCategory: 'electricity',
      idempotencyKeyValue: 'idem-1',
      agentId: null,
      createdAt,
      updatedAt: createdAt,
      ...overrides,
    };
  }

  beforeEach(() => {
    paymentRepo = {
      create: jest.fn((row) => row),
      save: jest.fn(async (row) => ({ ...makeRow(), ...row })),
      findOne: jest.fn().mockResolvedValue(makeRow()),
      find: jest.fn().mockResolvedValue([makeRow()]),
    };
    idempotencyRepo = { findOne: jest.fn().mockResolvedValue({ id: '9' }) };

    const dataSource = {
      getRepository: jest.fn((entity: unknown) =>
        entity && (entity as { name: string }).name === 'Payment'
          ? paymentRepo
          : idempotencyRepo,
      ),
    } as unknown as DataSource;

    repository = new DatabasePaymentRepository(dataSource);
  });

  it('persists processor fields into the payments table and links the idempotency row', async () => {
    const result = await repository.create({
      userId: '7',
      walletId: '11',
      billerCode: 'ELECTROCO',
      billerCategory: 'electricity',
      accountNumber: '123456',
      billAmount: 350,
      feeAmount: 2.5,
      totalAmount: 352.5,
      status: PaymentStatus.INITIATED,
      retryCount: 0,
      nextRetryAt: null,
      idempotencyKey: 'idem-1',
    });

    expect(idempotencyRepo.findOne).toHaveBeenCalledWith({
      where: { key: 'idem-1', accountId: '7' },
    });
    expect(paymentRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        reference: expect.stringMatching(/^PAY-/),
        payerAccountId: '7',
        walletId: '11',
        billerCode: 'ELECTROCO',
        billerCategory: 'electricity',
        billReference: '123456',
        billAmount: '350',
        serviceFee: '2.5',
        totalAmount: '352.5',
        status: 'Initiated',
        idempotencyKeyId: '9',
      }),
    );
    expect(result).toEqual(
      expect.objectContaining({
        id: '42',
        userId: '7',
        status: PaymentStatus.INITIATED,
        billAmount: 350,
        feeAmount: 2.5,
        totalAmount: 352.5,
        createdAt,
      }),
    );
  });

  it('maps persisted statuses back to the state-machine enum', async () => {
    paymentRepo.findOne.mockResolvedValueOnce(makeRow({ status: 'Rejected' }));

    const found = await repository.findById('42');

    expect(found?.status).toBe(PaymentStatus.REJECTED);
  });

  it('updates money, status and retry columns on an existing row', async () => {
    await repository.update({
      id: '42',
      userId: '7',
      walletId: '11',
      billerCode: 'ELECTROCO',
      billerCategory: 'electricity',
      accountNumber: '123456',
      billAmount: 350,
      feeAmount: 2.5,
      totalAmount: 352.5,
      status: PaymentStatus.UNKNOWN,
      retryCount: 1,
      nextRetryAt: new Date('2026-12-19T10:01:00.000Z'),
    });

    expect(paymentRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'Unknown',
        retryCount: 1,
        nextRetryAt: new Date('2026-12-19T10:01:00.000Z'),
      }),
    );
  });

  it('returns null when a payment does not exist', async () => {
    paymentRepo.findOne.mockResolvedValueOnce(null);
    await expect(repository.findById('missing')).resolves.toBeNull();
  });

  it('exposes the same rows to reporting and reconciliation', async () => {
    const all = await repository.findAllForReport();
    expect(paymentRepo.find).toHaveBeenCalled();
    expect(all).toHaveLength(1);
    expect(all[0].billerCode).toBe('ELECTROCO');
  });
});
