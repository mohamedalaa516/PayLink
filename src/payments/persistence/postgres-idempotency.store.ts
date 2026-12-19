import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { isUniqueViolation } from '../../common/database/postgres-error';
import { IdempotencyKey } from '../../database/entities/idempotency-key.entity';
import type { IIdempotencyStore } from '../idempotency/idempotency-store.interface';
import { IdempotencyStatus } from '../idempotency/idempotency.types';
import type {
  AcquireResult,
  IdempotencyRecord,
} from '../idempotency/idempotency.types';

/**
 * Persistent idempotency store backed by `idempotency_keys`. The
 * (key, account_id) unique constraint is the concurrency boundary; expired
 * locks are reclaimed under a row lock.
 */
@Injectable()
export class PostgresIdempotencyStore implements IIdempotencyStore {
  constructor(private readonly dataSource: DataSource) {}

  async tryAcquire<TResponse = unknown>(
    record: IdempotencyRecord<TResponse>,
    now: Date,
  ): Promise<AcquireResult<TResponse>> {
    const repository = this.dataSource.getRepository(IdempotencyKey);
    const values = {
      key: record.key,
      accountId: record.userId,
      payloadHash: record.payloadHash,
      status: IdempotencyStatus.IN_PROGRESS,
      responsePayload: null,
      expiresAt: record.expiresAt,
    };

    try {
      await repository.insert(values);
      return { acquired: true, record };
    } catch (error) {
      if (!isUniqueViolation(error)) {
        throw error;
      }
    }

    return this.dataSource.transaction(async (manager) => {
      const locked = await manager
        .getRepository(IdempotencyKey)
        .findOne({
          where: { key: record.key, accountId: record.userId },
          lock: { mode: 'pessimistic_write' },
        });

      if (!locked) {
        // The unique conflict can disappear if a concurrent request rolled
        // back; creating the lock here keeps acquisition atomic.
        await manager.getRepository(IdempotencyKey).insert(values);
        return { acquired: true, record };
      }

      if (locked.expiresAt.getTime() > now.getTime()) {
        return { acquired: false, existing: toRecord<TResponse>(locked) };
      }

      locked.payloadHash = record.payloadHash;
      locked.status = IdempotencyStatus.IN_PROGRESS;
      locked.responsePayload = null;
      locked.expiresAt = record.expiresAt;
      await manager.getRepository(IdempotencyKey).save(locked);
      return { acquired: true, record };
    });
  }

  async markCompleted<TResponse = unknown>(
    userId: string,
    key: string,
    response: TResponse,
  ): Promise<void> {
    const repository = this.dataSource.getRepository(IdempotencyKey);
    const existing = await repository.findOne({
      where: { key, accountId: userId },
    });
    if (!existing) {
      return;
    }

    existing.status = IdempotencyStatus.COMPLETED;
    existing.responsePayload = response as unknown as Record<string, unknown>;
    await repository.save(existing);
  }

  async delete(userId: string, key: string): Promise<void> {
    await this.dataSource.getRepository(IdempotencyKey).delete({
      key,
      accountId: userId,
    });
  }
}

function toRecord<TResponse>(row: IdempotencyKey): IdempotencyRecord<TResponse> {
  return {
    key: row.key,
    userId: row.accountId,
    payloadHash: row.payloadHash,
    status: row.status as IdempotencyStatus,
    responsePayload: row.responsePayload as TResponse | null,
    expiresAt: row.expiresAt,
    createdAt: row.createdAt,
  };
}
