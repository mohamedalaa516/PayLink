import { EntityManager } from 'typeorm';

export const WALLET_LEDGER_SERVICE = 'WALLET_LEDGER_SERVICE';

export interface HoldFundsParams {
  walletId: string;
  paymentId: string;
  totalAmount: string;
  tx?: EntityManager;
}

export interface HoldFundsResult {
  success: boolean;
  reason?: string;
}

export interface CaptureHoldParams {
  walletId: string;
  paymentId: string;
  billAmount: string;
  feeAmount: string;
  agentId?: string;
  tx?: EntityManager;
}

export interface ReleaseHoldParams {
  walletId: string;
  paymentId: string;
  totalAmount: string;
  tx?: EntityManager;
}

export interface IFWalletLedgerService {
  holdFunds(params: HoldFundsParams): Promise<HoldFundsResult>;
  captureHold(params: CaptureHoldParams): Promise<void>;
  releaseHold(params: ReleaseHoldParams): Promise<void>;
}
