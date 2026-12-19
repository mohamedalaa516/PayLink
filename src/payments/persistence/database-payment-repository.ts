import { Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';

import { IdempotencyKey } from '../../database/entities/idempotency-key.entity';
import { Payment } from '../../database/entities/payment.entity';
import type {
  CreatePaymentInput,
  IPaymentRepository,
  PaymentEntity,
} from '../interfaces/payment-dependencies.interfaces';
import { fromDatabaseStatus, toDatabaseStatus } from './payment-status.mapper';

export type TimestampedPaymentEntity = PaymentEntity & { createdAt: Date };

/**
 * Database-backed implementation of the payment repository used by the
 * processor, callbacks, reconciliation and admin reporting. It adapts the
 * processor's numeric DTO to the existing decimal PostgreSQL `payments` table.
 */
@Injectable()
export class DatabasePaymentRepository implements IPaymentRepository {
  constructor(private readonly dataSource: DataSource) {}

  async create(input: CreatePaymentInput): Promise<TimestampedPaymentEntity> {
    const idempotencyKey = input.idempotencyKey
      ? await this.dataSource.getRepository(IdempotencyKey).findOne({
          where: {
            key: input.idempotencyKey,
            accountId: input.userId,
          },
        })
      : null;

    const row = this.dataSource.getRepository(Payment).create({
      reference: `PAY-${randomUUID()}`,
      payerAccountId: input.userId,
      initiatedByAccountId: input.userId,
      serviceId: undefined,
      billReference: input.accountNumber,
      billerReference: null,
      billAmount: input.billAmount.toString(),
      serviceFee: input.feeAmount.toString(),
      totalAmount: input.totalAmount.toString(),
      status: toDatabaseStatus(input.status),
      failureReason: null,
      retryCount: input.retryCount,
      nextRetryAt: input.nextRetryAt,
      idempotencyKeyId: idempotencyKey?.id ?? null,
      idempotencyKeyValue: input.idempotencyKey ?? null,
      walletId: input.walletId,
      billerCode: input.billerCode,
      billerCategory: input.billerCategory,
      agentId: input.agentId ?? null,
    });

    return toPaymentEntity(await this.dataSource.getRepository(Payment).save(row));
  }

  async findById(id: string): Promise<TimestampedPaymentEntity | null> {
    const row = await this.dataSource
      .getRepository(Payment)
      .findOne({ where: { id } });
    return row ? toPaymentEntity(row) : null;
  }

  async update(payment: PaymentEntity): Promise<TimestampedPaymentEntity> {
    const repository = this.dataSource.getRepository(Payment);
    const row = await repository.findOne({ where: { id: payment.id } });
    if (!row) {
      throw new NotFoundException(`Payment ${payment.id} not found`);
    }

    row.billAmount = payment.billAmount.toString();
    row.serviceFee = payment.feeAmount.toString();
    row.totalAmount = payment.totalAmount.toString();
    row.status = toDatabaseStatus(payment.status);
    row.retryCount = payment.retryCount;
    row.nextRetryAt = payment.nextRetryAt;
    row.billerReference = payment.billerReference ?? null;
    row.failureReason = payment.failureReason ?? null;
    row.updatedAt = new Date();

    return toPaymentEntity(await repository.save(row));
  }

  async findAll(): Promise<ReadonlyArray<TimestampedPaymentEntity>> {
    const rows = await this.dataSource.getRepository(Payment).find();
    return rows.map(toPaymentEntity);
  }

  async findAllForReport(): Promise<ReadonlyArray<TimestampedPaymentEntity>> {
    return this.findAll();
  }
}

function toPaymentEntity(row: Payment): TimestampedPaymentEntity {
  return {
    id: row.id,
    userId: row.payerAccountId,
    walletId: row.walletId ?? '',
    billerCode: row.billerCode ?? '',
    billerCategory: row.billerCategory ?? '',
    accountNumber: row.billReference,
    billAmount: Number(row.billAmount),
    feeAmount: Number(row.serviceFee),
    totalAmount: Number(row.totalAmount),
    status: fromDatabaseStatus(row.status),
    retryCount: row.retryCount,
    nextRetryAt: row.nextRetryAt,
    billerReference: row.billerReference ?? undefined,
    failureReason: row.failureReason ?? undefined,
    agentId: row.agentId ?? undefined,
    createdAt: row.createdAt,
  };
}
