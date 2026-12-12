import { Injectable } from '@nestjs/common';
import { InvalidStateTransitionError } from './invalid-state-transition.error';
import { PaymentState } from './payment-state.interface';
import { PaymentStatus } from './payment-status.enum';
import {
  CompletedState,
  FailedState,
  FundsHeldState,
  InitiatedState,
  RefundedState,
  RejectedState,
  SentToBillerState,
  UnknownState,
} from './states/payment-states';

@Injectable()
export class PaymentStateMachine {
  private readonly states: Readonly<Record<PaymentStatus, PaymentState>> =
    Object.freeze({
      [PaymentStatus.INITIATED]: new InitiatedState(),
      [PaymentStatus.FUNDS_HELD]: new FundsHeldState(),
      [PaymentStatus.SENT_TO_BILLER]: new SentToBillerState(),
      [PaymentStatus.COMPLETED]: new CompletedState(),
      [PaymentStatus.FAILED]: new FailedState(),
      [PaymentStatus.UNKNOWN]: new UnknownState(),
      [PaymentStatus.REJECTED]: new RejectedState(),
      [PaymentStatus.REFUNDED]: new RefundedState(),
    });

  canTransition(from: PaymentStatus, to: PaymentStatus): boolean {
    return this.states[from].canTransitionTo(to);
  }

  transition(from: PaymentStatus, to: PaymentStatus): PaymentStatus {
    if (!this.canTransition(from, to)) {
      throw new InvalidStateTransitionError(from, to);
    }

    return to;
  }

  getAllowedTransitions(status: PaymentStatus): ReadonlyArray<PaymentStatus> {
    return this.states[status].getAllowedTransitions();
  }

  isFinalState(status: PaymentStatus): boolean {
    return this.states[status].isFinal();
  }
}