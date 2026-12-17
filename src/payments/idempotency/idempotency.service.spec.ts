import { ConflictException } from '@nestjs/common';
import {
  IDEMPOTENCY_TTL_MS,
  IdempotencyService,
} from './idempotency.service';
import { InMemoryIdempotencyStore } from './in-memory-idempotency.store';

describe('IdempotencyService', () => {
  let store: InMemoryIdempotencyStore;
  let service: IdempotencyService;

  const baseTime = new Date('2026-12-12T10:00:00.000Z');
  const samplePayload = {
    billerId: 'electroco',
    meterNumber: '123456',
    amount: '350.00',
  };

  beforeEach(() => {
    store = new InMemoryIdempotencyStore();
    service = new IdempotencyService(store);
  });

  describe('canonical payload hashing', () => {
    it('produces identical SHA-256 hashes regardless of object key order', () => {
      const hash1 = service.computePayloadHash({
        amount: '350.00',
        billerId: 'electroco',
        meta: { b: 2, a: 1 },
      });
      const hash2 = service.computePayloadHash({
        meta: { a: 1, b: 2 },
        billerId: 'electroco',
        amount: '350.00',
      });

      expect(hash1).toBe(hash2);
      expect(hash1).toMatch(/^[a-f0-9]{64}$/);
    });

    it('produces different hashes for different values or array ordering', () => {
      const hash1 = service.computePayloadHash({ items: [1, 2] });
      const hash2 = service.computePayloadHash({ items: [2, 1] });
      const hash3 = service.computePayloadHash({ items: [1, 3] });

      expect(hash1).not.toBe(hash2);
      expect(hash1).not.toBe(hash3);
    });
  });

  describe('checkOrLock — 4 core cases (Decision D5 / FR-10)', () => {
    it('Case 1: acquires a NEW lock for an unseen key', async () => {
      const result = await service.checkOrLock(
        'user-1',
        'idem-001',
        samplePayload,
        baseTime,
      );

      expect(result).toEqual({ status: 'NEW' });
    });

    it('Case 2: returns CACHED response for a COMPLETED key with identical payload', async () => {
      const savedResponse = { paymentId: 'PAY-001', status: 'COMPLETED' };

      await service.checkOrLock('user-1', 'idem-001', samplePayload, baseTime);
      await service.markCompleted('user-1', 'idem-001', savedResponse);

      // Re-submit with keys in different order to verify canonical matching
      const retryResult = await service.checkOrLock(
        'user-1',
        'idem-001',
        {
          amount: '350.00',
          meterNumber: '123456',
          billerId: 'electroco',
        },
        new Date(baseTime.getTime() + 60_000),
      );

      expect(retryResult).toEqual({
        status: 'CACHED',
        response: savedResponse,
      });
    });

    it('Case 3: throws ConflictException (409) when reusing a key with a different payload', async () => {
      await service.checkOrLock('user-1', 'idem-001', samplePayload, baseTime);
      await service.markCompleted('user-1', 'idem-001', {
        paymentId: 'PAY-001',
      });

      const modifiedPayload = { ...samplePayload, amount: '500.00' };

      await expect(
        service.checkOrLock('user-1', 'idem-001', modifiedPayload, baseTime),
      ).rejects.toThrow(ConflictException);
    });

    it('Case 4: throws ConflictException (409) when an identical request is already IN_PROGRESS', async () => {
      await service.checkOrLock('user-1', 'idem-002', samplePayload, baseTime);

      await expect(
        service.checkOrLock('user-1', 'idem-002', samplePayload, baseTime),
      ).rejects.toThrow(ConflictException);
    });

    it('allows only one request to win when two identical requests arrive concurrently', async () => {
      const results = await Promise.allSettled([
        service.checkOrLock('user-1', 'idem-concurrent', samplePayload, baseTime),
        service.checkOrLock('user-1', 'idem-concurrent', samplePayload, baseTime),
      ]);

      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r) => r.status === 'rejected');

      expect(fulfilled).toHaveLength(1);
      expect(fulfilled[0].value).toEqual({ status: 'NEW' });
      expect(rejected).toHaveLength(1);
      expect(rejected[0].reason).toBeInstanceOf(ConflictException);
    });
  });

  describe('24-hour TTL expiration', () => {
    it('treats key as active just before 24 hours', async () => {
      await service.checkOrLock('user-1', 'idem-ttl', samplePayload, baseTime);
      await service.markCompleted('user-1', 'idem-ttl', { paymentId: 'PAY-1' });

      const justBeforeExpiry = new Date(
        baseTime.getTime() + IDEMPOTENCY_TTL_MS - 1,
      );
      const result = await service.checkOrLock(
        'user-1',
        'idem-ttl',
        samplePayload,
        justBeforeExpiry,
      );

      expect(result).toEqual({
        status: 'CACHED',
        response: { paymentId: 'PAY-1' },
      });
    });

    it('allows acquiring a NEW lock once the 24-hour TTL has elapsed (even with a new payload)', async () => {
      await service.checkOrLock('user-1', 'idem-ttl', samplePayload, baseTime);
      await service.markCompleted('user-1', 'idem-ttl', { paymentId: 'PAY-1' });

      const afterExpiry = new Date(baseTime.getTime() + IDEMPOTENCY_TTL_MS);
      const newPayload = { ...samplePayload, amount: '999.00' };

      const result = await service.checkOrLock(
        'user-1',
        'idem-ttl',
        newPayload,
        afterExpiry,
      );

      expect(result).toEqual({ status: 'NEW' });
    });
  });

  describe('per-user isolation', () => {
    it('isolates the same idempotency key across different users', async () => {
      const resUser1 = await service.checkOrLock(
        'user-1',
        'shared-key',
        samplePayload,
        baseTime,
      );
      await service.markCompleted('user-1', 'shared-key', {
        paymentId: 'PAY-U1',
      });

      const resUser2 = await service.checkOrLock(
        'user-2',
        'shared-key',
        { ...samplePayload, amount: '700.00' },
        baseTime,
      );

      expect(resUser1).toEqual({ status: 'NEW' });
      expect(resUser2).toEqual({ status: 'NEW' });
    });
  });

  describe('releaseOnFailure', () => {
    it('releases an IN_PROGRESS lock so a subsequent retry can acquire NEW', async () => {
      await service.checkOrLock('user-1', 'idem-fail', samplePayload, baseTime);
      await service.releaseOnFailure('user-1', 'idem-fail');

      const retryResult = await service.checkOrLock(
        'user-1',
        'idem-fail',
        samplePayload,
        baseTime,
      );

      expect(retryResult).toEqual({ status: 'NEW' });
    });
  });
});