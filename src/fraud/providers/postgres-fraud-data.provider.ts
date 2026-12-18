import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';

import { AuditService } from '../../audit/audit.service';
import { Account } from '../../database/entities/account.entity';
import { Customer } from '../../database/entities/customer.entity';
import {
  FraudAuditInput,
  FraudAccountProfile,
  FraudCheckContext,
  IFraudDataProvider,
} from '../interfaces/fraud.types';

@Injectable()
export class PostgresFraudDataProvider implements IFraudDataProvider {
  constructor(
    private readonly dataSource: DataSource,
    private readonly auditService: AuditService,
  ) {}

  async runInAccountLock<T>(
    context: FraudCheckContext,
    operation: (
      manager: EntityManager,
      account: FraudAccountProfile | null,
    ) => Promise<T>,
  ): Promise<T> {
    return this.dataSource.transaction(async (manager) => {
      const account = await manager
        .createQueryBuilder(Account, 'account')
        .setLock('pessimistic_write')
        .where('account.id = :accountId', { accountId: context.userId })
        .getOne();

      const profile = account
        ? await this.getAccountProfile(context.userId, manager)
        : null;

      return operation(manager, profile);
    });
  }

  async getAccountProfile(
    userId: string,
    manager?: EntityManager,
  ): Promise<FraudAccountProfile | null> {
    const runner = manager ?? this.dataSource.manager;
    const account = await runner.findOne(Account, {
      where: { id: userId },
    });

    if (!account) {
      return null;
    }

    const customer = await runner.findOne(Customer, {
      where: { id: userId },
    });

    return {
      status: account.status,
      blockedUntil: account.blockedUntil,
      verificationLevel: customer?.verificationLevel ?? 'BASIC',
      dailyLimit: customer?.dailyLimit ?? null,
    };
  }

  async getDailyBillTotal(
    userId: string,
    start: Date,
    end: Date,
    idempotencyKey: string,
    manager?: EntityManager,
  ): Promise<number> {
    const runner = manager ?? this.dataSource.manager;
    const result = await runner.query(
      `
        SELECT COALESCE(SUM(p.bill_amount), 0)::text AS total
        FROM payments p
        LEFT JOIN idempotency_keys ik
          ON ik.id = p.idempotency_key_id
        WHERE p.payer_account_id = $1
          AND p.created_at >= $2
          AND p.created_at < $3
          AND p.status NOT IN ('Rejected', 'REJECTED')
          AND (ik.key IS NULL OR ik.key <> $4)
      `,
      [userId, start, end, idempotencyKey],
    ) as Array<{ total: string }>;

    return Number(result[0]?.total ?? 0);
  }

  async countUniqueRecentAttempts(
    userId: string,
    since: Date,
    idempotencyKey: string,
    manager?: EntityManager,
  ): Promise<number> {
    const runner = manager ?? this.dataSource.manager;
    const windowEnd = new Date(since.getTime() + 60_000);
    const result = await runner.query(
      `
        SELECT
          (
            COUNT(DISTINCT ik.key)
            + CASE
                WHEN EXISTS (
                  SELECT 1
                  FROM payments p2
                  JOIN idempotency_keys ik2
                    ON ik2.id = p2.idempotency_key_id
                  WHERE p2.payer_account_id = $1
                    AND p2.created_at >= $2
                    AND p2.created_at <= $4
                    AND ik2.key = $3
                )
                THEN 0
                ELSE 1
              END
          )::int AS attempt_count
        FROM payments p
        JOIN idempotency_keys ik
          ON ik.id = p.idempotency_key_id
        WHERE p.payer_account_id = $1
          AND p.created_at >= $2
          AND p.created_at <= $4
      `,
      [userId, since, idempotencyKey, windowEnd],
    ) as Array<{ attempt_count: number }>;

    return Number(result[0]?.attempt_count ?? 0);
  }

  async blockAccount(
    userId: string,
    blockedUntil: Date,
    manager?: EntityManager,
  ): Promise<void> {
    const runner = manager ?? this.dataSource.manager;
    const account = await runner.findOne(Account, {
      where: { id: userId },
    });

    if (!account) {
      throw new NotFoundException(`Account ${userId} not found`);
    }

    account.status = 'BLOCKED';
    account.blockedUntil = blockedUntil;
    await runner.save(Account, account);
  }

  async reactivateAccount(
    userId: string,
    manager?: EntityManager,
  ): Promise<void> {
    const runner = manager ?? this.dataSource.manager;
    const account = await runner.findOne(Account, {
      where: { id: userId },
    });

    if (!account) {
      throw new NotFoundException(`Account ${userId} not found`);
    }

    account.status = 'ACTIVE';
    account.blockedUntil = null;
    await runner.save(Account, account);
  }

  async recordAudit(
    input: FraudAuditInput,
    manager?: EntityManager,
  ): Promise<void> {
    await this.auditService.record(
      {
        actorId: input.actorId,
        actorRole: input.actorRole,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        amount: input.amount,
        reason: input.reason,
      },
      manager,
    );
  }
}
