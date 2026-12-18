import type { EntityManager, Repository } from 'typeorm';

import { AuditLog } from '../database/entities/audit-log.entity';
import { AuditService, type AuditRecordInput } from './audit.service';

describe('AuditService', () => {
  const input: AuditRecordInput = {
    actorId: '12',
    actorRole: 'CUSTOMER',
    action: 'PAYMENT_REJECTED_DAILY_LIMIT',
    entityType: 'PAYMENT',
    entityId: '34',
    amount: '25.0000',
    reason: 'Daily limit exceeded',
  };
  let repository: jest.Mocked<Pick<Repository<AuditLog>, 'insert'>>;
  let service: AuditService;

  beforeEach(() => {
    repository = {
      insert: jest.fn().mockResolvedValue({ identifiers: [], generatedMaps: [], raw: [] }),
    };
    service = new AuditService(
      repository as unknown as Repository<AuditLog>,
    );
  });

  it('maps all audit fields to an insert-only operation', async () => {
    await service.record(input);

    expect(repository.insert).toHaveBeenCalledWith({
      actorId: '12',
      actorRole: 'CUSTOMER',
      action: 'PAYMENT_REJECTED_DAILY_LIMIT',
      entityType: 'PAYMENT',
      entityId: '34',
      amount: '25.0000',
      reason: 'Daily limit exceeded',
    });
  });

  it('preserves nullable actor and entity identifiers', async () => {
    await service.record({
      ...input,
      actorId: null,
      actorRole: 'SYSTEM',
      entityId: null,
      amount: null,
    });

    expect(repository.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: null,
        actorRole: 'SYSTEM',
        entityId: null,
        amount: null,
      }),
    );
  });

  it('uses the supplied EntityManager repository', async () => {
    const transactionalRepository = {
      insert: jest.fn().mockResolvedValue({
        identifiers: [],
        generatedMaps: [],
        raw: [],
      }),
    };
    const manager = {
      getRepository: jest.fn().mockReturnValue(transactionalRepository),
    } as unknown as EntityManager;

    await service.record(input, manager);

    expect(manager.getRepository).toHaveBeenCalledWith(AuditLog);
    expect(transactionalRepository.insert).toHaveBeenCalledTimes(1);
    expect(repository.insert).not.toHaveBeenCalled();
  });

  it('propagates database insert failures', async () => {
    const failure = new Error('database unavailable');
    repository.insert.mockRejectedValue(failure);

    await expect(service.record(input)).rejects.toBe(failure);
  });

  it.each([
    [{ ...input, action: ' ' }, 'action'],
    [{ ...input, actorRole: 'INVALID' as AuditRecordInput['actorRole'] }, 'role'],
    [{ ...input, amount: '-1.0000' }, 'amount'],
    [{ ...input, amount: '1.00001' }, 'amount'],
    [{ ...input, reason: ' ' }, 'reason'],
  ])('rejects invalid %s input before inserting', async (invalidInput) => {
    await expect(service.record(invalidInput)).rejects.toThrow();
    expect(repository.insert).not.toHaveBeenCalled();
  });
});
