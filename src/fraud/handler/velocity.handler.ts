import { Inject, Injectable } from '@nestjs/common';

import { AbstractFraudHandler } from './abstract-fraud.handler';

import {
  FRAUD_DATA_PROVIDER,
  type IFraudDataProvider,
  type FraudCheckContext,
  type FraudCheckResult,
} from '../interfaces/fraud.types';

@Injectable()
export class VelocityHandler extends AbstractFraudHandler {
  private readonly MAX_ATTEMPTS = 5;
  private readonly WINDOW_MS = 60 * 1000;
  private readonly BLOCK_DURATION_MS = 10 * 60 * 1000;

  constructor(
    @Inject(FRAUD_DATA_PROVIDER)
    private readonly fraudDataProvider: IFraudDataProvider,
  ) {
    super();
  }

  protected async check(context: FraudCheckContext): Promise<FraudCheckResult> {
    const now = new Date();

    const windowStart = new Date(now.getTime() - this.WINDOW_MS);

    const attempts = await this.fraudDataProvider.countUniqueRecentAttempts(
      context.userId,
      windowStart,
      context.idempotencyKey,
      context.manager,
    );

    if (attempts > this.MAX_ATTEMPTS) {
      const blockedUntil = new Date(now.getTime() + this.BLOCK_DURATION_MS);

      await this.fraudDataProvider.blockAccount(
        context.userId,
        blockedUntil,
        context.manager,
      );

      await this.fraudDataProvider.recordAudit(
        {
          actorId: null,
          actorRole: 'SYSTEM',
          action: 'ACCOUNT_BLOCKED_TEMPORARY',
          entityType: 'ACCOUNT',
          entityId: context.userId,
          amount: null,
          reason: 'Too many payment attempts. Account blocked for 10 minutes.',
        },
        context.manager,
      );

      await this.fraudDataProvider.recordAudit(
        {
          actorId: context.userId,
          actorRole: 'CUSTOMER',
          action: 'PAYMENT_REJECTED_VELOCITY',
          entityType: 'PAYMENT',
          entityId: context.paymentId ?? null,
          amount: context.billAmount.toFixed(4),
          reason: 'Too many payment attempts. Account blocked for 10 minutes.',
        },
        context.manager,
      );

      return {
        passed: false,
        reason: 'Too many payment attempts. Account blocked for 10 minutes.',
      };
    }

    return { passed: true };
  }
}
