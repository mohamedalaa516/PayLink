// biller-catalog/biller-catalog.types.ts
export enum FeeStrategyType {
  FIXED = 'FIXED',
  PERCENTAGE = 'PERCENTAGE',
  TIERED = 'TIERED',
  ZERO_PROMO = 'ZERO_PROMO',
}

export interface TierRule {
  readonly maxAmountInclusive: number | null;
  readonly feeAmount: number;
}

export interface PromotionWindow {
  readonly code: string;
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly billerCodes?: ReadonlyArray<string>;
}

export interface RuntimePolicyConfig {
  readonly feeStrategy: FeeStrategyType;
  readonly fixedFeeAmount: number;
  readonly percentageRate: number; // e.g. 0.015 for 1.5%
  readonly minPercentageFee: number; // e.g. 1.0 EGP
  readonly tierRules: ReadonlyArray<TierRule>;
  readonly promotion: PromotionWindow | null;
  readonly perTxMaxAmount: number;
  readonly dailyLimitPerUser: number;
}

export interface BillerServiceEntity {
  id: string;
  billerId: string;
  code: string;
  name: string;
  minAmount: number;
  maxAmount: number;
  isActive: boolean;
}

export interface BillerEntity {
  id: string;
  code: string;
  name: string;
  category: string;
  isActive: boolean;
  policy: RuntimePolicyConfig;
  services: BillerServiceEntity[];
}

export interface CreateBillerDto {
  readonly code: string;
  readonly name: string;
  readonly category: string;
  readonly policy?: Partial<RuntimePolicyConfig>;
}

export interface UpdateBillerDto {
  readonly name?: string;
  readonly category?: string;
  readonly isActive?: boolean;
}

export interface CreateServiceDto {
  readonly code: string;
  readonly name: string;
  readonly minAmount: number;
  readonly maxAmount: number;
}

export interface UpdateServiceDto {
  readonly name?: string;
  readonly minAmount?: number;
  readonly maxAmount?: number;
  readonly isActive?: boolean;
}

export interface BillerDailySummary {
  readonly billerCode: string;
  readonly category: string;
  readonly completedCount: number;
  readonly refundedCount: number;
  readonly grossBillAmount: number;
  readonly totalFees: number;
  readonly totalCollected: number;
  readonly agentCommissionTotal: number;
  readonly netPlatformFee: number;
}

export interface DailyFinancialReport {
  readonly date: string; // YYYY-MM-DD (UTC)
  readonly completedCount: number;
  readonly refundedCount: number;
  readonly grossBillAmount: number;
  readonly totalFees: number;
  readonly totalCollected: number;
  readonly agentCommissionTotal: number;
  readonly netPlatformFee: number;
  readonly byBiller: ReadonlyArray<BillerDailySummary>;
}
