import { Inject, Injectable } from '@nestjs/common';

import { AbstractFraudHandler } from './abstract-fraud.handler';

import {
  FRAUD_DATA_PROVIDER,
  type IFraudDataProvider,
  type FraudCheckContext,
  type FraudCheckResult,
} from '../interfaces/fraud.types';

@Injectable()
export class BlockedAccountHandler extends AbstractFraudHandler {
  constructor(
    @Inject(FRAUD_DATA_PROVIDER)
    private readonly fraudDataProvider: IFraudDataProvider,
  ) {
    super();
  }

  protected async check(context: FraudCheckContext): Promise<FraudCheckResult> {
    const account = await this.fraudDataProvider.getAccountProfile(
      context.userId,
      context.manager,
    );

    if (!account) {
      await this.recordAudit(context, 'ACCOUNT_NOT_FOUND', 'Account not found');
      return {
        passed: false,
        reason: 'Account not found',
      };
    }

    if (account.status === 'BLOCKED') {
      // A BLOCKED account without an expiration date is permanently blocked.
      if (!account.blockedUntil) {
        await this.recordAudit(
          context,
          'PAYMENT_REJECTED_BLOCKED_ACCOUNT',
          'Account is permanently blocked',
        );
        return {
          passed: false,
          reason: 'Account is permanently blocked',
        };
      }

      if (account.blockedUntil.getTime() > Date.now()) {
        await this.recordAudit(
          context,
          'PAYMENT_REJECTED_BLOCKED_ACCOUNT',
          'Account is temporarily blocked',
        );
        return {
          passed: false,
          reason: 'Account is temporarily blocked',
        };
      }
    } else if (
      account.blockedUntil &&
      account.blockedUntil.getTime() > Date.now()
    ) {
      await this.recordAudit(
        context,
        'PAYMENT_REJECTED_BLOCKED_ACCOUNT',
        'Account is temporarily blocked',
      );
      return {
        passed: false,
        reason: 'Account is temporarily blocked',
      };
    }

    if (account.blockedUntil) {
      await this.fraudDataProvider.reactivateAccount(
        context.userId,
        context.manager,
      );
      await this.fraudDataProvider.recordAudit(
        {
          actorId: null,
          actorRole: 'SYSTEM',
          action: 'ACCOUNT_REACTIVATED',
          entityType: 'ACCOUNT',
          entityId: context.userId,
          amount: null,
          reason: 'Expired temporary account block was cleared',
        },
        context.manager,
      );
    }

    return { passed: true };
  }

  private async recordAudit(
    context: FraudCheckContext,
    action: string,
    reason: string,
  ): Promise<void> {
    const accountNotFound = action === 'ACCOUNT_NOT_FOUND';
    await this.fraudDataProvider.recordAudit(
      {
        actorId: accountNotFound ? null : context.userId,
        actorRole: accountNotFound ? 'SYSTEM' : 'CUSTOMER',
        action,
        entityType: accountNotFound ? 'ACCOUNT' : 'PAYMENT',
        entityId: accountNotFound
          ? context.userId
          : (context.paymentId ?? null),
        amount: context.billAmount.toFixed(4),
        reason,
      },
      context.manager,
    );
  }
}
