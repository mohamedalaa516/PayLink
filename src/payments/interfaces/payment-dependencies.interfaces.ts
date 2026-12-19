import { PaymentStatus } from '../state-machine';

export const FRAUD_CHECK_SERVICE = Symbol('FRAUD_CHECK_SERVICE');
export const WALLET_LEDGER_SERVICE = Symbol('WALLET_LEDGER_SERVICE');
export const FEE_CALCULATOR = Symbol('FEE_CALCULATOR');
export const NOTIFICATION_SERVICE = Symbol('NOTIFICATION_SERVICE');
export const BILLER_ADAPTER_FACTORY = Symbol('BILLER_ADAPTER_FACTORY');
export const PAYMENT_REPOSITORY = Symbol('PAYMENT_REPOSITORY');

export interface FraudValidationInput {
  readonly userId: string;
  readonly billAmount: number;
  readonly idempotencyKey: string;
  readonly paymentId?: string;
}

export interface FraudValidationResult {
  readonly passed: boolean;
  readonly reason?: string;
}

export interface IFraudCheckService {
  validate(input: FraudValidationInput): Promise<FraudValidationResult>;
}

export interface HoldFundsInput {
  readonly walletId: string;
  readonly paymentId: string;
  readonly amount: number;
}

export interface HoldFundsResult {
  readonly success: boolean;
  readonly reason?: string;
}

export interface CaptureHoldInput {
  readonly walletId: string;
  readonly paymentId: string;
  readonly amount: number;
  readonly feeAmount: number;
  readonly agentId?: string;
}

export interface ReleaseHoldInput {
  readonly walletId: string;
  readonly paymentId: string;
  readonly amount: number;
  readonly reason?: string;
}

export interface IWalletLedgerService {
  holdFunds(input: HoldFundsInput): Promise<HoldFundsResult>;
  captureHold(input: CaptureHoldInput): Promise<void>;
  releaseHold(input: ReleaseHoldInput): Promise<void>;
}

export interface FeeCalculationInput {
  readonly billerCategory: string;
  readonly billAmount: number;
  readonly promoCode?: string;
}

export interface FeeCalculationResult {
  readonly feeAmount: number;
  readonly totalAmount: number;
}

export interface IFeeCalculator {
  calculate(input: FeeCalculationInput): FeeCalculationResult;
}

export interface PaymentStatusNotificationInput {
  readonly userId: string;
  readonly paymentId: string;
  readonly status: PaymentStatus;
  readonly amount: number;
  readonly reason?: string;
}

export interface INotificationService {
  notifyPaymentStatus(input: PaymentStatusNotificationInput): Promise<void>;
}

export type BillerOutcome = 'CONFIRMED' | 'REFUSED' | 'TIMEOUT';

export interface BillerResponse {
  readonly outcome: BillerOutcome;
  readonly billerReference?: string;
  readonly reason?: string;
}

export interface SendPaymentInput {
  readonly paymentId: string;
  readonly accountNumber: string;
  readonly billAmount: number;
}

export interface IBillerAdapter {
  sendPayment(input: SendPaymentInput): Promise<BillerResponse>;
  queryPaymentStatus(paymentId: string): Promise<BillerResponse>;
}

export interface IBillerAdapterFactory {
  getAdapter(billerCode: string): IBillerAdapter;
}

export interface PaymentEntity {
  id: string;
  userId: string;
  walletId: string;
  billerCode: string;
  billerCategory: string;
  accountNumber: string;
  billAmount: number;
  feeAmount: number;
  totalAmount: number;
  status: PaymentStatus;
  retryCount: number;
  nextRetryAt: Date | null;
  billerReference?: string;
  failureReason?: string;
  agentId?: string;
}

export type CreatePaymentInput = Omit<PaymentEntity, 'id'> & {
  /** Links the persisted payment to its idempotency key row. */
  readonly idempotencyKey?: string;
};

export interface IPaymentRepository {
  create(input: CreatePaymentInput): Promise<PaymentEntity>;
  findById(id: string): Promise<PaymentEntity | null>;
  update(payment: PaymentEntity): Promise<PaymentEntity>;
}
