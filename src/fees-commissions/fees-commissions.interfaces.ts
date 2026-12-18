import type {
  FeeCalculationInput,
  FeeCalculationResult,
} from '../payments/interfaces/payment-dependencies.interfaces';
import type {
  AgentCommissionRecord,
  FeeStrategyContext,
  FeeStrategyType,
  PromoWindowConfig,
} from './fees-commissions.types';

export const FEE_STRATEGY_REGISTRY = Symbol('FEE_STRATEGY_REGISTRY');
export const AGENT_COMMISSION_SERVICE = Symbol('AGENT_COMMISSION_SERVICE');

export interface IFeeStrategy {
  readonly type: FeeStrategyType;
  calculateFee(ctx: FeeStrategyContext): number;
}

export interface IPromoWindowEvaluator {
  isPromoActive(ctx: FeeStrategyContext): boolean;
}

export interface ExtendedFeeCalculationInput extends FeeCalculationInput {
  readonly billerCode?: string;
  readonly strategyType?: FeeStrategyType;
  readonly now?: Date;
  readonly activePromotion?: PromoWindowConfig | null;
}

export interface IFeeCalculatorService {
  calculate(input: ExtendedFeeCalculationInput): FeeCalculationResult;
}

export interface IAgentCommissionService {
  calculateCommission(feeAmount: number): number;
  accrueCommission(
    paymentId: string,
    agentId: string,
    feeAmount: number,
    now?: Date,
  ): AgentCommissionRecord;
  reverseCommission(paymentId: string, now?: Date): AgentCommissionRecord;
  getAgentBalance(agentId: string): number;
  getRecordsForPayment(paymentId: string): AgentCommissionRecord[];
}
