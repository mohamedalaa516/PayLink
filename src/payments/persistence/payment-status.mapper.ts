import { PaymentStatus } from '../state-machine';

/**
 * The `payments.status` column predates the in-process state machine and its
 * CHECK constraint uses PascalCase values. Mapping at the repository boundary
 * keeps the persisted schema (and existing SQL in the fraud provider) intact.
 */
const TO_DATABASE: Readonly<Record<PaymentStatus, string>> = {
  [PaymentStatus.INITIATED]: 'Initiated',
  [PaymentStatus.FUNDS_HELD]: 'FundsHeld',
  [PaymentStatus.SENT_TO_BILLER]: 'SentToBiller',
  [PaymentStatus.COMPLETED]: 'Completed',
  [PaymentStatus.FAILED]: 'Failed',
  [PaymentStatus.UNKNOWN]: 'Unknown',
  [PaymentStatus.REJECTED]: 'Rejected',
  [PaymentStatus.REFUNDED]: 'Refunded',
};

const FROM_DATABASE: Readonly<Record<string, PaymentStatus>> = Object.fromEntries(
  Object.entries(TO_DATABASE).map(([status, stored]) => [stored, status as PaymentStatus]),
);

export function toDatabaseStatus(status: PaymentStatus): string {
  const stored = TO_DATABASE[status];
  if (!stored) {
    throw new Error(`Unsupported payment status: ${status}`);
  }
  return stored;
}

export function fromDatabaseStatus(stored: string): PaymentStatus {
  const status = FROM_DATABASE[stored];
  if (!status) {
    throw new Error(`Unsupported persisted payment status: ${stored}`);
  }
  return status;
}
