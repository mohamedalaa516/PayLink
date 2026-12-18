import { BadRequestException, Injectable } from '@nestjs/common';
import type {
  FeeCalculationInput,
  FeeCalculationResult,
  IFeeCalculator,
} from '../payments/interfaces/payment-dependencies.interfaces';
import {
  FeeStrategyContext,
  FeeStrategyType,
  IFeeStrategy,
  PromoWindowConfig,
} from './fees-commissions.types';
import { addMoney2, roundHalfUp2 } from './rounding.util';
import {
  FixedFeeStrategy,
  PercentageFeeStrategy,
  TieredFeeStrategy,
  ZeroFeePromoStrategy,
} from './strategies/fee-strategies';

export interface ExtendedFeeCalculationInput extends FeeCalculationInput {
  readonly billerCode?: string;
  readonly strategyType?: FeeStrategyType;
  readonly now?: Date;
  readonly activePromotion?: PromoWindowConfig | null;
}

@Injectable()
export class FeeCalculatorService implements IFeeCalculator {
  private readonly zeroPromoStrategy = new ZeroFeePromoStrategy();
  private readonly strategies: Readonly<Record<FeeStrategyType, IFeeStrategy>>;

  constructor(
    private readonly defaultStrategyType: FeeStrategyType = FeeStrategyType.FIXED,
  ) {
    this.strategies = Object.freeze({
      [FeeStrategyType.FIXED]: new FixedFeeStrategy(),
      [FeeStrategyType.PERCENTAGE]: new PercentageFeeStrategy(),
      [FeeStrategyType.TIERED]: new TieredFeeStrategy(),
      [FeeStrategyType.ZERO_PROMO]: this.zeroPromoStrategy,
    });
  }

  calculate(input: ExtendedFeeCalculationInput): FeeCalculationResult {
    if (!Number.isFinite(input.billAmount) || input.billAmount <= 0) {
      throw new BadRequestException(
        `Invalid billAmount: ${input.billAmount}. Must be greater than 0`,
      );
    }

    const context: FeeStrategyContext = {
      billerCode: input.billerCode,
      billerCategory: input.billerCategory,
      billAmount: input.billAmount,
      promoCode: input.promoCode,
      now: input.now,
      activePromotion: input.activePromotion,
    };

    const feeAmount = this.zeroPromoStrategy.isPromoActive(context)
      ? 0
      : this.strategies[input.strategyType ?? this.defaultStrategyType].calculateFee(
        context,
      );

    const normalizedBill = roundHalfUp2(input.billAmount);
    const totalAmount = addMoney2(normalizedBill, feeAmount);

    return {
      feeAmount,
      totalAmount,
    };
  }
}
