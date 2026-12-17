import { PaymentStatus } from '../state-machine';

export const FRAUD_CHECK_SERVICE = Symbol('FRAUD_CHECK_SERVICE');
export const WALLET_LEDGER_SERVICE = Symbol('WALLET_LEDGER_SERVICE');
export const FEE_CALCULATOR = Symbol('FEE_CALCULATOR');
export const NOTIFICATION_SERVICE = Symbol('NOTIFICATION_SERVICE');
export const BILLER_ADAPTER_FACTORY = Symbol('BILLER_ADAPTER_FACTORY');
export const PAYMENT_REPOSITORY = Symbol('PAYMENT_REPOSITORY');
export const BILLER_CATALOG_VALIDATOR = Symbol('BILLER_CATALOG_VALIDATOR');
export const PAYMENT_FINANCIAL_RECORDER = Symbol('PAYMENT_FINANCIAL_RECORDER');
export const PAYMENT_RUNTIME_RULES = Symbol('PAYMENT_RUNTIME_RULES');

export interface FraudValidationInput {
  readonly userId: string;
  readonly billAmount: number;
  readonly idempotencyKey: string;
  readonly dailyLimit?: string;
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
  readonly commissionAmount: number;
  readonly agentId?: string;
}

export interface ReverseCommissionInput {
  readonly walletId: string;
  readonly paymentId: string;
  readonly agentId: string;
  readonly amount: number;
  readonly reason: string;
  readonly idempotencyKey: string;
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
  reverseCommission(input: ReverseCommissionInput): Promise<void>;
}

export interface FeeCalculationInput {
  readonly billerCategory: string;
  readonly billAmount: number;
  readonly billerCode?: string;
  readonly promoCode?: string;
}

export interface FeeCalculationResult {
  readonly feeAmount: number;
  readonly totalAmount: number;
}

export interface IFeeCalculator {
  calculate(
    input: FeeCalculationInput,
  ): FeeCalculationResult | Promise<FeeCalculationResult>;
}

export interface IBillerCatalogValidator {
  assertServiceAvailable(code: string): Promise<void>;
}

export interface IPaymentRuntimeRules {
  getPaymentRules(
    code: string,
    verificationTier: 'basic' | 'verified' | 'agent',
  ): Promise<{ dailyLimit: string; minPayment: string; maxPayment: string }>;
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
  commissionAmount?: number;
}

export interface IPaymentFinancialRecorder {
  record(payment: PaymentEntity): Promise<void>;
}

export type CreatePaymentInput = Omit<PaymentEntity, 'id'>;

export interface IPaymentRepository {
  create(input: CreatePaymentInput): Promise<PaymentEntity>;
  findById(id: string): Promise<PaymentEntity | null>;
  update(payment: PaymentEntity): Promise<PaymentEntity>;
}