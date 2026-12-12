import { PaymentState } from '../payment-state.interface';
import { PaymentStatus } from '../payment-status.enum';

abstract class BasePaymentState implements PaymentState {
  abstract readonly status: PaymentStatus;
  protected abstract readonly allowedTransitions: ReadonlySet<PaymentStatus>;

  canTransitionTo(next: PaymentStatus): boolean {
    return this.allowedTransitions.has(next);
  }

  getAllowedTransitions(): ReadonlyArray<PaymentStatus> {
    return Object.freeze(Array.from(this.allowedTransitions));
  }

  isFinal(): boolean {
    return this.allowedTransitions.size === 0;
  }
}

export class InitiatedState extends BasePaymentState {
  readonly status = PaymentStatus.INITIATED;
  protected readonly allowedTransitions: ReadonlySet<PaymentStatus> = new Set([
    PaymentStatus.FUNDS_HELD,
    PaymentStatus.REJECTED,
  ]);
}

export class FundsHeldState extends BasePaymentState {
  readonly status = PaymentStatus.FUNDS_HELD;
  protected readonly allowedTransitions: ReadonlySet<PaymentStatus> = new Set([
    PaymentStatus.SENT_TO_BILLER,
  ]);
}

export class SentToBillerState extends BasePaymentState {
  readonly status = PaymentStatus.SENT_TO_BILLER;
  protected readonly allowedTransitions: ReadonlySet<PaymentStatus> = new Set([
    PaymentStatus.COMPLETED,
    PaymentStatus.FAILED,
    PaymentStatus.UNKNOWN,
  ]);
}

export class UnknownState extends BasePaymentState {
  readonly status = PaymentStatus.UNKNOWN;
  protected readonly allowedTransitions: ReadonlySet<PaymentStatus> = new Set([
    PaymentStatus.COMPLETED,
    PaymentStatus.FAILED,
  ]);
}

export class FailedState extends BasePaymentState {
  readonly status = PaymentStatus.FAILED;
  protected readonly allowedTransitions: ReadonlySet<PaymentStatus> = new Set([
    PaymentStatus.REFUNDED,
  ]);
}

export class CompletedState extends BasePaymentState {
  readonly status = PaymentStatus.COMPLETED;
  protected readonly allowedTransitions: ReadonlySet<PaymentStatus> = new Set();
}

export class RejectedState extends BasePaymentState {
  readonly status = PaymentStatus.REJECTED;
  protected readonly allowedTransitions: ReadonlySet<PaymentStatus> = new Set();
}

export class RefundedState extends BasePaymentState {
  readonly status = PaymentStatus.REFUNDED;
  protected readonly allowedTransitions: ReadonlySet<PaymentStatus> = new Set();
}