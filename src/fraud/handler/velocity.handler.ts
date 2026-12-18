import { Inject, Injectable } from '@nestjs/common';

import { AbstractFraudHandler } from './abstract-fraud.handler';

import {
  FRAUD_DATA_PROVIDER,
  IFraudDataProvider,
  FraudCheckContext,
  FraudCheckResult,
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

  protected async check(
    context: FraudCheckContext,
  ): Promise<FraudCheckResult> {
    const now = new Date();

    const windowStart = new Date(
      now.getTime() - this.WINDOW_MS,
    );

    const attempts =
      await this.fraudDataProvider.countUniqueRecentAttempts(
        context.userId,
        windowStart,
      );

    if (attempts > this.MAX_ATTEMPTS) {
      const blockedUntil = new Date(
        now.getTime() + this.BLOCK_DURATION_MS,
      );

      await this.fraudDataProvider.blockAccount(
        context.userId,
        blockedUntil,
      );

      return {
        passed: false,
        reason: 'Too many payment attempts. Account blocked for 10 minutes.',
      };
    }

    return { passed: true };
  }
}