import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import {
  IDEMPOTENCY_STORE,
  type IIdempotencyStore,
} from './idempotency-store.interface';
import {
  IdempotencyCheckResult,
  IdempotencyStatus,
} from './idempotency.types';

export const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours (Decision D5)

@Injectable()
export class IdempotencyService {
  constructor(
    @Inject(IDEMPOTENCY_STORE)
    private readonly store: IIdempotencyStore,
  ) {}

  computePayloadHash(payload: unknown): string {
    const canonical = this.canonicalize(payload);
    return createHash('sha256').update(canonical).digest('hex');
  }

  async checkOrLock<TResponse = unknown>(
    userId: string,
    key: string,
    payload: unknown,
    now: Date = new Date(),
  ): Promise<IdempotencyCheckResult<TResponse>> {
    const payloadHash = this.computePayloadHash(payload);
    const expiresAt = new Date(now.getTime() + IDEMPOTENCY_TTL_MS);

    const result = await this.store.tryAcquire<TResponse>(
      {
        key,
        userId,
        payloadHash,
        status: IdempotencyStatus.IN_PROGRESS,
        responsePayload: null,
        expiresAt,
        createdAt: new Date(now.getTime()),
      },
      now,
    );

    if (result.acquired) {
      return { status: 'NEW' };
    }

    const { existing } = result;

    if (existing.payloadHash !== payloadHash) {
      throw new ConflictException(
        'Idempotency key was already used with a different request payload',
      );
    }

    if (existing.status === IdempotencyStatus.IN_PROGRESS) {
      throw new ConflictException(
        'A request with this idempotency key is currently in progress',
      );
    }

    return {
      status: 'CACHED',
      response: existing.responsePayload as TResponse,
    };
  }

  async markCompleted<TResponse = unknown>(
    userId: string,
    key: string,
    response: TResponse,
  ): Promise<void> {
    await this.store.markCompleted(userId, key, response);
  }

  async releaseOnFailure(userId: string, key: string): Promise<void> {
    await this.store.delete(userId, key);
  }

  private canonicalize(value: unknown): string {
    if (value === null || typeof value !== 'object') {
      return JSON.stringify(value);
    }

    if (value instanceof Date) {
      return JSON.stringify(value.toISOString());
    }

    if (Array.isArray(value)) {
      const items = value.map((item) =>
        item === undefined ? 'null' : this.canonicalize(item),
      );
      return `[${items.join(',')}]`;
    }

    const record = value as Record<string, unknown>;
    const sortedKeys = Object.keys(record).sort();
    const entries: string[] = [];

    for (const key of sortedKeys) {
      const propValue = record[key];
      if (propValue !== undefined) {
        entries.push(`${JSON.stringify(key)}:${this.canonicalize(propValue)}`);
      }
    }

    return `{${entries.join(',')}}`;
  }
}