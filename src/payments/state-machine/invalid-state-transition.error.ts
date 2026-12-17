import { PaymentStatus } from './payment-status.enum';

export class InvalidStateTransitionError extends Error {
  constructor(
    public readonly from: PaymentStatus,
    public readonly to: PaymentStatus,
  ) {
    super(`Invalid payment state transition from ${from} to ${to}`);
    this.name = 'InvalidStateTransitionError';
  }
}