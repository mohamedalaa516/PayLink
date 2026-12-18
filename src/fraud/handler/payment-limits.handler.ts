import { Inject, Injectable } from '@nestjs/common';

import { AbstractFraudHandler } from './abstract-fraud.handler';

import {
  FRAUD_DATA_PROVIDER,
  IFraudDataProvider,
  FraudCheckContext,
  FraudCheckResult,
} from '../interfaces/fraud.types';

@Injectable()
export class PaymentLimitsHandler extends AbstractFraudHandler {
  private readonly SINGLE_PAYMENT_MIN = 5;
  private readonly SINGLE_PAYMENT_MAX = 10000;

  private readonly BASIC_DAILY_LIMIT = 5000;
  private readonly VERIFIED_DAILY_LIMIT = 30000;

  constructor(
    @Inject(FRAUD_DATA_PROVIDER)
    private readonly fraudDataProvider: IFraudDataProvider,
  ) {
    super();
  }

  protected async check(
    context: FraudCheckContext,
  ): Promise<FraudCheckResult> {
    const { userId, billAmount } = context;

    // Check single payment limits
    if (
      billAmount < this.SINGLE_PAYMENT_MIN ||
      billAmount > this.SINGLE_PAYMENT_MAX
    ) {
      return {
        passed: false,
        reason: 'Payment amount is outside the allowed range',
      };
    }

    const account =
      await this.fraudDataProvider.getAccountProfile(userId);

    if (!account) {
      return {
        passed: false,
        reason: 'Account not found',
      };
    }

    // Daily limits are based on verification level.
    // The provider will supply the verification level.
    const dailyLimit =
      account.verificationLevel === 'VERIFIED'
        ? this.VERIFIED_DAILY_LIMIT
        : this.BASIC_DAILY_LIMIT;

    const now = new Date();

    const { start, end } = this.getCairoDayRange(now);

    const dailyTotal =
      await this.fraudDataProvider.getDailyBillTotal(
        userId,
        start,
        end,
      );

    if (dailyTotal + billAmount > dailyLimit) {
      return {
        passed: false,
        reason: `Daily payment limit exceeded. Limit: ${dailyLimit}`,
      };
    }

    return { passed: true };
  }

  private getCairoDayRange(now: Date): {
    start: Date;
    end: Date;
  } {
    const formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Cairo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });

    const parts = formatter.formatToParts(now);

    const year = Number(
      parts.find((part) => part.type === 'year')?.value,
    );

    const month = Number(
      parts.find((part) => part.type === 'month')?.value,
    );

    const day = Number(
      parts.find((part) => part.type === 'day')?.value,
    );

    const start = this.cairoMidnightToUtc(year, month, day);

    const tomorrow = new Date(
      Date.UTC(year, month - 1, day + 1),
    );

    const end = this.cairoMidnightToUtc(
      tomorrow.getUTCFullYear(),
      tomorrow.getUTCMonth() + 1,
      tomorrow.getUTCDate(),
    );

    return { start, end };
  }

  private cairoMidnightToUtc(
  year: number,
  month: number,
  day: number,
): Date {
  const targetUtc = Date.UTC(year, month - 1, day);

  let guess = targetUtc;

  for (let i = 0; i < 3; i++) {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Cairo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date(guess));

    const get = (type: string) =>
      Number(parts.find((p) => p.type === type)?.value);

    const localAsUtc = Date.UTC(
      get('year'),
      get('month') - 1,
      get('day'),
      get('hour'),
      get('minute'),
      get('second'),
    );

    guess += targetUtc - localAsUtc;
  }

  return new Date(guess);
}
}
