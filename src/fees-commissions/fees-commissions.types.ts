export enum FeeStrategyType {
  FIXED = 'FIXED',
  PERCENTAGE = 'PERCENTAGE',
  TIERED = 'TIERED',
  ZERO_PROMO = 'ZERO_PROMO',
}

export interface PromoWindowConfig {
  readonly code: string;
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly allowedBillers?: ReadonlyArray<string>;
}

export interface FeeStrategyContext {
  readonly billerCode?: string;
  readonly billerCategory: string;
  readonly billAmount: number;
  readonly promoCode?: string;
  readonly now?: Date;
  readonly activePromotion?: PromoWindowConfig | null;
  readonly tierThresholdAmount?: number; // default: 200 EGP
  readonly lowTierFee?: number; // default: 2.00 EGP
  readonly highTierFee?: number; // default: 4.00 EGP
}

export interface IFeeStrategy {
  readonly type: FeeStrategyType;
  calculateFee(ctx: FeeStrategyContext): number;
}

export type CommissionEntryType = 'COMMISSION_ACCRUED' | 'COMMISSION_REVERSED';

export interface AgentCommissionRecord {
  readonly id: string;
  readonly paymentId: string;
  readonly agentId: string;
  readonly type: CommissionEntryType;
  readonly baseFeeAmount: number;
  readonly rate: number;
  readonly amount: number; // positive on ACCRUED, negative on REVERSED
  readonly createdAt: Date;
}
