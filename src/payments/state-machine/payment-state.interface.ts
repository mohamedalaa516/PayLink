import { PaymentStatus } from './payment-status.enum';

export interface PaymentState {
  readonly status: PaymentStatus;
  canTransitionTo(next: PaymentStatus): boolean;
  isFinal(): boolean;
}