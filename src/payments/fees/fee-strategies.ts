export type FeeStrategyType = 'FIXED' | 'PERCENTAGE' | 'TIERED' | 'ZERO_FEE';

export interface FeeRule {
    readonly type?: FeeStrategyType;
    readonly value?: unknown;
    readonly minimum?: unknown;
    readonly threshold?: unknown;
    readonly lowerFee?: unknown;
    readonly aboveFee?: unknown;
}

export interface FeeStrategy {
    calculate(principalCents: bigint, rule: FeeRule): bigint;
}

export class FixedFeeStrategy implements FeeStrategy {
    calculate(_principalCents: bigint, rule: FeeRule): bigint {
        return moneyToCents(rule.value);
    }
}

export class PercentageFeeStrategy implements FeeStrategy {
    calculate(principalCents: bigint, rule: FeeRule): bigint {
        const percentageHundredths = moneyToCents(rule.value);
        const calculatedFee = roundHalfUp(principalCents * percentageHundredths, 10_000n);
        const minimumFee = rule.minimum === undefined ? 0n : moneyToCents(rule.minimum);
        return calculatedFee > minimumFee ? calculatedFee : minimumFee;
    }
}

export class TieredFeeStrategy implements FeeStrategy {
    calculate(principalCents: bigint, rule: FeeRule): bigint {
        const threshold = moneyToCents(rule.threshold);
        return principalCents <= threshold
            ? moneyToCents(rule.lowerFee)
            : moneyToCents(rule.aboveFee);
    }
}

export class ZeroFeeStrategy implements FeeStrategy {
    calculate(): bigint {
        return 0n;
    }
}

export const feeStrategies: Record<FeeStrategyType, FeeStrategy> = {
    FIXED: new FixedFeeStrategy(),
    PERCENTAGE: new PercentageFeeStrategy(),
    TIERED: new TieredFeeStrategy(),
    ZERO_FEE: new ZeroFeeStrategy(),
};

export function moneyToCents(value: unknown): bigint {
    const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(value));
    if (!match) throw new RangeError('Amount must be non-negative with at most 2 decimal places');
    return BigInt(match[1]) * 100n + BigInt((match[2] ?? '').padEnd(2, '0'));
}

export function roundHalfUp(numerator: bigint, denominator: bigint): bigint {
    return (numerator + denominator / 2n) / denominator;
}

export function calculateAgentCommission(feeAmount: number): number {
    const commissionCents = roundHalfUp(moneyToCents(feeAmount) * 40n, 100n);
    return Number(commissionCents) / 100;
}