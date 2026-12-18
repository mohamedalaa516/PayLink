import type { EntityManager } from 'typeorm';

export interface FraudCheckContext {
  readonly userId: string;
  readonly billAmount: number;
  readonly idempotencyKey: string;
  readonly paymentId?: string;
  readonly manager?: EntityManager;
}

export interface FraudCheckResult {
  readonly passed: boolean;
  readonly reason?: string;
}

export interface FraudAccountProfile {
  readonly status: 'ACTIVE' | 'BLOCKED';
  readonly blockedUntil: Date | null;
  readonly verificationLevel: 'BASIC' | 'VERIFIED';
  readonly dailyLimit: string | null;
}

export interface FraudAuditInput {
  readonly actorId: string | null;
  readonly actorRole: 'CUSTOMER' | 'SYSTEM';
  readonly action: string;
  readonly entityType: 'ACCOUNT' | 'PAYMENT';
  readonly entityId: string | null;
  readonly amount: string | null;
  readonly reason: string;
}

export interface IFraudDataProvider {
  runInAccountLock<T>(
    context: FraudCheckContext,
    operation: (
      manager: EntityManager,
      account: FraudAccountProfile | null,
    ) => Promise<T>,
  ): Promise<T>;

  // Account information
  getAccountProfile(
    userId: string,
    manager?: EntityManager,
  ): Promise<FraudAccountProfile | null>;

  // Total bill amount paid today, excluding fees
  getDailyBillTotal(
    userId: string,
    start: Date,
    end: Date,
    idempotencyKey: string,
    manager?: EntityManager,
  ): Promise<number>;

  // Number of unique payment attempts in the last 60 seconds
  countUniqueRecentAttempts(
    userId: string,
    since: Date,
    idempotencyKey: string,
    manager?: EntityManager,
  ): Promise<number>;

  // Temporarily block an account
  blockAccount(
    userId: string,
    blockedUntil: Date,
    manager?: EntityManager,
  ): Promise<void>;

  reactivateAccount(
    userId: string,
    manager?: EntityManager,
  ): Promise<void>;

  recordAudit(
    input: FraudAuditInput,
    manager?: EntityManager,
  ): Promise<void>;
}

export const FRAUD_DATA_PROVIDER = Symbol('FRAUD_DATA_PROVIDER');
