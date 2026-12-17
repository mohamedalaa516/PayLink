import { Injectable } from '@nestjs/common';

const MINUTE_MS = 60 * 1000;

/**
 * FR-13 / Section 2.6 retry schedule for payments in UNKNOWN state:
 * - Attempt 0 -> +1 minute
 * - Attempt 1 -> +5 minutes
 * - Attempt 2 -> +15 minutes
 * - Attempt >= 3 -> null (stop retrying, wait for nightly reconciliation)
 */
export const UNKNOWN_RETRY_DELAYS_MS: ReadonlyArray<number> = Object.freeze([
  1 * MINUTE_MS,
  5 * MINUTE_MS,
  15 * MINUTE_MS,
]);

export const MAX_UNKNOWN_RETRIES = UNKNOWN_RETRY_DELAYS_MS.length;

@Injectable()
export class UnknownRetryScheduler {
  shouldRetry(retryCount: number): boolean {
    this.assertNonNegativeInteger(retryCount);
    return retryCount < MAX_UNKNOWN_RETRIES;
  }

  getNextRetryDelayMs(retryCount: number): number | null {
    this.assertNonNegativeInteger(retryCount);
    if (retryCount >= MAX_UNKNOWN_RETRIES) {
      return null;
    }

    return UNKNOWN_RETRY_DELAYS_MS[retryCount];
  }

  getNextRetryAt(retryCount: number, now: Date = new Date()): Date | null {
    const delayMs = this.getNextRetryDelayMs(retryCount);
    if (delayMs === null) {
      return null;
    }

    return new Date(now.getTime() + delayMs);
  }

  private assertNonNegativeInteger(retryCount: number): void {
    if (!Number.isInteger(retryCount) || retryCount < 0) {
      throw new RangeError(
        `retryCount must be a non-negative integer, received: ${retryCount}`,
      );
    }
  }
}