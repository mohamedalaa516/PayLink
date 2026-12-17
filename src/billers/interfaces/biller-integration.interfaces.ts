import type { IBillerAdapter } from '../../payments/interfaces/payment-dependencies.interfaces';
import type { PaymentStatus } from '../../payments/state-machine';

export const BILLER_ADAPTERS = Symbol('BILLER_ADAPTERS');

export interface BillInquiryResult {
  readonly billerCode: string;
  readonly accountNumber: string;
  readonly customerName?: string;
  readonly billAmount: number;
  readonly currency: string;
  readonly dueDate?: string;
}

export interface IExtendedBillerAdapter extends IBillerAdapter {
  readonly billerCode: string;
  inquireBill(accountNumber: string): Promise<BillInquiryResult>;
}

export interface TopUpNetCallbackPayload {
  readonly paymentId: string;
  readonly transactionId: string;
  readonly status: 'success' | 'failed';
  readonly reason?: string;
  readonly timestamp?: string;
}

export interface TopUpNetCallbackResult {
  readonly acknowledged: boolean;
  readonly duplicate: boolean;
  readonly paymentId: string;
  readonly finalStatus: PaymentStatus;
}