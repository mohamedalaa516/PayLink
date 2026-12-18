import type { BillerOutcome } from '../payments/interfaces/payment-dependencies.interfaces';
import type { PaymentStatus } from '../payments/state-machine';

export type NotificationChannel = 'SMS' | 'PUSH' | 'EMAIL';
export type DeliveryStatus = 'delivered' | 'undelivered';

export interface NotificationEventPayload {
  readonly userId: string;
  readonly paymentId: string;
  readonly status: PaymentStatus | string;
  readonly amount: number;
  readonly occurredAt: Date;
}

export interface NotificationDeliveryRecord {
  readonly id: string;
  readonly paymentId: string;
  readonly userId: string;
  readonly channel: NotificationChannel;
  readonly status: DeliveryStatus;
  readonly attempts: number;
  readonly lastError?: string;
  readonly updatedAt: Date;
}

export interface SettlementItem {
  readonly paymentId: string;
  readonly billerReference?: string;
  readonly settledAmount: number;
  readonly outcome: BillerOutcome;
}

export interface ReconciliationRequestEvent {
  readonly settlementDate: string; // YYYY-MM-DD
  readonly items: ReadonlyArray<SettlementItem>;
  readonly requestedAt?: Date;
}

export type DiscrepancyType =
  | 'STATUS_MISMATCH'
  | 'AMOUNT_MISMATCH'
  | 'MISSING_LOCAL'
  | 'MISSING_IN_SETTLEMENT';

export interface ReconciliationDiscrepancy {
  readonly paymentId: string;
  readonly type: DiscrepancyType;
  readonly localStatus?: PaymentStatus;
  readonly settlementOutcome?: BillerOutcome;
  readonly localAmount?: number;
  readonly settledAmount?: number;
  readonly details: string;
}

export interface ReconciliationReport {
  readonly settlementDate: string;
  readonly generatedAt: Date;
  readonly totalSettlementItems: number;
  readonly matchedCount: number;
  readonly discrepancyCount: number;
  readonly discrepancies: ReadonlyArray<ReconciliationDiscrepancy>;
}
