import { Inject, Injectable } from '@nestjs/common';

import { AbstractFraudHandler } from './abstract-fraud.handler';

import {
  FRAUD_DATA_PROVIDER,
  IFraudDataProvider,
  FraudCheckContext,
  FraudCheckResult,
} from '../interfaces/fraud.types';

@Injectable()
export class BlockedAccountHandler extends AbstractFraudHandler {
  constructor(
    @Inject(FRAUD_DATA_PROVIDER)
    private readonly fraudDataProvider: IFraudDataProvider,
  ) {
    super();
  }

  protected async check(
    context: FraudCheckContext,
  ): Promise<FraudCheckResult> {
    const account =
      await this.fraudDataProvider.getAccountProfile(
        context.userId,
      );

    if (!account) {
      return {
        passed: false,
        reason: 'Account not found',
      };
    }

    if (account.status !== 'BLOCKED') {
      return { passed: true };
    }

    // A BLOCKED account without an expiration date
    // is considered permanently blocked.
    if (!account.blockedUntil) {
      return {
        passed: false,
        reason: 'Account is permanently blocked',
      };
    }

    if (account.blockedUntil.getTime() > Date.now()) {
      return {
        passed: false,
        reason: 'Account is temporarily blocked',
      };
    }

    return { passed: true };
  }
}