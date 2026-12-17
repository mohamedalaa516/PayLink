import {
  MAX_UNKNOWN_RETRIES,
  UnknownRetryScheduler,
} from './unknown-retry-scheduler';

describe('UnknownRetryScheduler (FR-13 / Section 2.6)', () => {
  let scheduler: UnknownRetryScheduler;
  const baseTime = new Date('2026-12-12T12:00:00.000Z');

  beforeEach(() => {
    scheduler = new UnknownRetryScheduler();
  });

  describe('retry schedule intervals', () => {
    const scheduleCases: Array<[number, number, string]> = [
      [0, 60_000, '2026-12-12T12:01:00.000Z'], // +1 min
      [1, 300_000, '2026-12-12T12:05:00.000Z'], // +5 min
      [2, 900_000, '2026-12-12T12:15:00.000Z'], // +15 min
    ];

    it.each(scheduleCases)(
      'schedules attempt %i with delay %i ms (%s)',
      (retryCount, expectedDelayMs, expectedIso) => {
        expect(scheduler.shouldRetry(retryCount)).toBe(true);
        expect(scheduler.getNextRetryDelayMs(retryCount)).toBe(expectedDelayMs);

        const nextRetryAt = scheduler.getNextRetryAt(retryCount, baseTime);
        expect(nextRetryAt).toEqual(new Date(expectedIso));
      },
    );

    it('does not mutate the provided now Date instance', () => {
      const now = new Date(baseTime.getTime());
      const next = scheduler.getNextRetryAt(0, now);

      expect(now.toISOString()).toBe(baseTime.toISOString());
      expect(next).not.toBe(now);
    });
  });

  describe('stop condition after 3 retries', () => {
    it('exposes MAX_UNKNOWN_RETRIES as 3', () => {
      expect(MAX_UNKNOWN_RETRIES).toBe(3);
    });

    it.each([3, 4, 10])(
      'stops retrying and returns null when retryCount is %i',
      (retryCount) => {
        expect(scheduler.shouldRetry(retryCount)).toBe(false);
        expect(scheduler.getNextRetryDelayMs(retryCount)).toBeNull();
        expect(scheduler.getNextRetryAt(retryCount, baseTime)).toBeNull();
      },
    );
  });

  describe('input validation', () => {
    it.each([-1, -5, 1.5, Number.NaN])(
      'throws RangeError for invalid retryCount %s',
      (invalidCount) => {
        expect(() => scheduler.shouldRetry(invalidCount)).toThrow(RangeError);
        expect(() => scheduler.getNextRetryDelayMs(invalidCount)).toThrow(
          RangeError,
        );
        expect(() =>
          scheduler.getNextRetryAt(invalidCount, baseTime),
        ).toThrow(RangeError);
      },
    );
  });
});