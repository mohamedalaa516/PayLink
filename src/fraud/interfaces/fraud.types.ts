export interface FraudCheckContext {
  readonly userId: string;
  readonly billAmount: number;
  readonly idempotencyKey: string;
}

export interface FraudCheckResult {
  readonly passed: boolean;
  readonly reason?: string;
}

export interface FraudAccountProfile {
  readonly status: 'ACTIVE' | 'BLOCKED';
  readonly blockedUntil: Date | null;
  readonly verificationLevel: 'BASIC' | 'VERIFIED';
}

export interface IFraudDataProvider {
  // Account information
  getAccountProfile(
    userId: string,
  ): Promise<FraudAccountProfile | null>;

  // Total bill amount paid today, excluding fees
  getDailyBillTotal(
    userId: string,
    start: Date,
    end: Date,
  ): Promise<number>;

  // Number of unique payment attempts in the last 60 seconds
  countUniqueRecentAttempts(
    userId: string,
    since: Date,
  ): Promise<number>;

  // Temporarily block an account
  blockAccount(
    userId: string,
    blockedUntil: Date,
  ): Promise<void>;
}

export const FRAUD_DATA_PROVIDER = Symbol('FRAUD_DATA_PROVIDER');