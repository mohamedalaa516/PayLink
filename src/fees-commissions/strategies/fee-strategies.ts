import {
  FeeStrategyContext,
  FeeStrategyType,
  IFeeStrategy,
} from '../fees-commissions.types';
import { roundHalfUp2 } from '../rounding.util';

export class FixedFeeStrategy implements IFeeStrategy {
  readonly type = FeeStrategyType.FIXED;
  private readonly fixedAmount = 2.5;

  calculateFee(_ctx: FeeStrategyContext): number {
    return roundHalfUp2(this.fixedAmount);
  }
}

export class PercentageFeeStrategy implements IFeeStrategy {
  readonly type = FeeStrategyType.PERCENTAGE;
  private readonly rate = 0.015; // 1.5%
  private readonly minFee = 1.0; // 1.00 EGP minimum

  calculateFee(ctx: FeeStrategyContext): number {
    const rawFee = ctx.billAmount * this.rate;
    const rounded = roundHalfUp2(rawFee);
    return Math.max(this.minFee, rounded);
  }
}

export class TieredFeeStrategy implements IFeeStrategy {
  readonly type = FeeStrategyType.TIERED;
  private readonly defaultThreshold = 200;
  private readonly defaultLowFee = 2.0;
  private readonly defaultHighFee = 4.0;

  calculateFee(ctx: FeeStrategyContext): number {
    const threshold = ctx.tierThresholdAmount ?? this.defaultThreshold;
    const lowFee = ctx.lowTierFee ?? this.defaultLowFee;
    const highFee = ctx.highTierFee ?? this.defaultHighFee;

    const fee = ctx.billAmount >= threshold ? highFee : lowFee;
    return roundHalfUp2(fee);
  }
}

export class ZeroFeePromoStrategy implements IFeeStrategy {
  readonly type = FeeStrategyType.ZERO_PROMO;

  calculateFee(_ctx: FeeStrategyContext): number {
    return 0;
  }

  isPromoActive(ctx: FeeStrategyContext): boolean {
    const promo = ctx.activePromotion;
    if (!promo) return false;

    const nowMs = (ctx.now ?? new Date()).getTime();
    const inWindow =
      nowMs >= promo.startsAt.getTime() && nowMs <= promo.endsAt.getTime();
    if (!inWindow) return false;

    if (
      ctx.promoCode &&
      ctx.promoCode.trim().toUpperCase() !== promo.code.trim().toUpperCase()
    ) {
      return false;
    }

    if (
      promo.allowedBillers &&
      promo.allowedBillers.length > 0 &&
      ctx.billerCode
    ) {
      const normalizedAllowed = promo.allowedBillers.map((b) =>
        b.trim().toUpperCase(),
      );
      if (!normalizedAllowed.includes(ctx.billerCode.trim().toUpperCase())) {
        return false;
      }
    }

    return true;
  }
}
