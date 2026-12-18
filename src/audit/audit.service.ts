import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { EntityManager, Repository } from 'typeorm';

import { AuditLog } from '../database/entities/audit-log.entity';

export type AuditActorRole =
  | 'CUSTOMER'
  | 'AGENT'
  | 'ADMIN'
  | 'SUPPORT'
  | 'SYSTEM';

export interface AuditRecordInput {
  readonly actorId: string | null;
  readonly actorRole: AuditActorRole;
  readonly action: string;
  readonly entityType: string;
  readonly entityId: string | null;
  readonly amount: string | null;
  readonly reason: string;
}

@Injectable()
export class AuditService {
  constructor(
    @InjectRepository(AuditLog)
    private readonly auditLogRepository: Repository<AuditLog>,
  ) {}

  async record(
    input: AuditRecordInput,
    manager?: EntityManager,
  ): Promise<void> {
    this.validate(input);
    const repository =
      manager?.getRepository(AuditLog) ?? this.auditLogRepository;

    await repository.insert({
      actorId: input.actorId,
      actorRole: input.actorRole,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      amount: input.amount,
      reason: input.reason,
    });
  }

  private validate(input: AuditRecordInput): void {
    const roles: readonly AuditActorRole[] = [
      'CUSTOMER',
      'AGENT',
      'ADMIN',
      'SUPPORT',
      'SYSTEM',
    ];

    if (!roles.includes(input.actorRole)) {
      throw new BadRequestException('Unsupported audit actor role');
    }

    if (!input.action.trim() || input.action.length > 100) {
      throw new BadRequestException(
        'Audit action must contain 1 to 100 characters',
      );
    }

    if (!input.entityType.trim() || input.entityType.length > 50) {
      throw new BadRequestException(
        'Audit entity type must contain 1 to 50 characters',
      );
    }

    if (!input.reason.trim()) {
      throw new BadRequestException('Audit reason must not be empty');
    }

    if (
      input.amount !== null &&
      !/^\d{1,15}(?:\.\d{1,4})?$/.test(input.amount)
    ) {
      throw new BadRequestException(
        'Audit amount must be a non-negative decimal with at most 4 decimal places',
      );
    }
  }
}
