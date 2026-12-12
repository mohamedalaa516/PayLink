import { AcquireResult, IdempotencyRecord } from './idempotency.types';

export const IDEMPOTENCY_STORE = Symbol('IDEMPOTENCY_STORE');

export interface IIdempotencyStore {
  /**
   * Atomically attempts to acquire a new IN_PROGRESS lock for (userId, key).
   * If a non-expired record already exists, returns { acquired: false, existing }.
   * If no record exists or the existing record is expired (expiresAt <= now),
   * stores the new IN_PROGRESS record and returns { acquired: true, record }.
   */
  tryAcquire<TResponse = unknown>(
    record: IdempotencyRecord<TResponse>,
    now: Date,
  ): Promise<AcquireResult<TResponse>>;

  /**
   * Marks an existing (userId, key) record as COMPLETED and persists its response payload.
   */
  markCompleted<TResponse = unknown>(
    userId: string,
    key: string,
    response: TResponse,
  ): Promise<void>;

  /**
   * Deletes an IN_PROGRESS lock so the client can safely retry after an unexpected failure.
   */
  delete(userId: string, key: string): Promise<void>;
}