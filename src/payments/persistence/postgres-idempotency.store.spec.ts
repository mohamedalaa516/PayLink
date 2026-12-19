import { QueryFailedError, type DataSource } from 'typeorm';

import { IdempotencyStatus } from '../idempotency/idempotency.types';
import { PostgresIdempotencyStore } from './postgres-idempotency.store';

describe('PostgresIdempotencyStore', () => {
  const now = new Date('2026-12-19T10:00:00.000Z');
  const expiresAt = new Date('2026-12-20T10:00:00.000Z');
  const record = {
    key: 'idem-1',
    userId: '7',
    payloadHash: 'a'.repeat(64),
    status: IdempotencyStatus.IN_PROGRESS,
    responsePayload: null,
    expiresAt,
    createdAt: now,
  };

  let store: PostgresIdempotencyStore;
  let repo: { insert: jest.Mock; findOne: jest.Mock; save: jest.Mock; delete: jest.Mock };
  let dataSource: { getRepository: jest.Mock; transaction: jest.Mock };

  beforeEach(() => {
    repo = {
      insert: jest.fn().mockResolvedValue({ identifiers: [{ id: '9' }] }),
      findOne: jest.fn(),
      save: jest.fn().mockResolvedValue(undefined),
      delete: jest.fn().mockResolvedValue(undefined),
    };
    dataSource = {
      getRepository: jest.fn().mockReturnValue(repo),
      transaction: jest.fn(async (fn: (manager: unknown) => unknown) =>
        fn({ getRepository: () => repo }),
      ),
    };
    store = new PostgresIdempotencyStore(dataSource as unknown as DataSource);
  });

  it('acquires a new key through the unique-constrained insert', async () => {
    await expect(store.tryAcquire(record, now)).resolves.toEqual({
      acquired: true,
      record,
    });
    expect(repo.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        key: 'idem-1',
        accountId: '7',
        payloadHash: record.payloadHash,
        status: 'IN_PROGRESS',
      }),
    );
  });

  it('returns the existing record when a concurrent request owns the key', async () => {
    const existing = {
      ...record,
      payloadHash: 'b'.repeat(64),
      status: IdempotencyStatus.IN_PROGRESS,
      expiresAt,
    };
    repo.insert.mockRejectedValueOnce(
      new QueryFailedError('insert', [], { code: '23505' }),
    );
    repo.findOne.mockResolvedValue(existing);

    const result = await store.tryAcquire(record, now);

    expect(result.acquired).toBe(false);
    if (!result.acquired) {
      expect(result.existing.payloadHash).toBe('b'.repeat(64));
    }
    expect(dataSource.transaction).toHaveBeenCalled();
  });

  it('reclaims an expired lock under a row lock', async () => {
    repo.insert.mockRejectedValueOnce(
      new QueryFailedError('insert', [], { code: '23505' }),
    );
    repo.findOne.mockResolvedValue({
      ...record,
      expiresAt: new Date(now.getTime() - 1000),
    });

    const result = await store.tryAcquire(record, now);

    expect(result.acquired).toBe(true);
    expect(repo.save).toHaveBeenCalled();
  });

  it('marks a key as completed with its cached response', async () => {
    repo.findOne.mockResolvedValue({ ...record });

    await store.markCompleted('7', 'idem-1', { id: '42', status: 'COMPLETED' });

    expect(repo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        status: IdempotencyStatus.COMPLETED,
        responsePayload: { id: '42', status: 'COMPLETED' },
      }),
    );
  });

  it('releases an in-progress key after an unexpected failure', async () => {
    await store.delete('7', 'idem-1');
    expect(repo.delete).toHaveBeenCalledWith({ key: 'idem-1', accountId: '7' });
  });
});
