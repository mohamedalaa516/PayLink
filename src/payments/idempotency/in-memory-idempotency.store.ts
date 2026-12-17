import { Injectable } from '@nestjs/common';
import { IIdempotencyStore } from './idempotency-store.interface';
import {
  AcquireResult,
  IdempotencyRecord,
  IdempotencyStatus,
} from './idempotency.types';

@Injectable()
export class InMemoryIdempotencyStore implements IIdempotencyStore {
  private readonly records = new Map<string, IdempotencyRecord>();

  private buildCompositeKey(userId: string, key: string): string {
    return `${userId}::${key}`;
  }

  tryAcquire<TResponse = unknown>(
    record: IdempotencyRecord<TResponse>,
    now: Date,
  ): Promise<AcquireResult<TResponse>> {
    const compositeKey = this.buildCompositeKey(record.userId, record.key);
    const existing = this.records.get(compositeKey) as
      | IdempotencyRecord<TResponse>
      | undefined;

    if (existing && existing.expiresAt.getTime() > now.getTime()) {
      return Promise.resolve({ acquired: false, existing });
    }

    this.records.set(compositeKey, record);
    return Promise.resolve({ acquired: true, record });
  }

  markCompleted<TResponse = unknown>(
    userId: string,
    key: string,
    response: TResponse,
  ): Promise<void> {
    const compositeKey = this.buildCompositeKey(userId, key);
    const existing = this.records.get(compositeKey);

    if (!existing) {
      return Promise.resolve();
    }

    this.records.set(compositeKey, {
      ...existing,
      status: IdempotencyStatus.COMPLETED,
      responsePayload: response,
    });

    return Promise.resolve();
  }

  delete(userId: string, key: string): Promise<void> {
    const compositeKey = this.buildCompositeKey(userId, key);
    this.records.delete(compositeKey);
    return Promise.resolve();
  }

  clear(): void {
    this.records.clear();
  }
}