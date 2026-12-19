import { Injectable } from '@nestjs/common';
import Decimal from 'decimal.js';

import { subtractMoney, toStorageDecimal } from '../common/money/money.util';
import type {
  CaptureHoldInput,
  HoldFundsInput,
  HoldFundsResult,
  IWalletLedgerService,
  ReleaseHoldInput,
} from '../payments/interfaces/payment-dependencies.interfaces';
import { HoldService } from './hold.service';

/**
 * Adapts the processor's numeric IWalletLedgerService contract to the
 * transactional, decimal-string based HoldService. No ledger logic lives here:
 * holds, captures and releases are delegated to the real database-backed
 * service, which owns locking and append-only ledger entries.
 */
@Injectable()
export class PaymentWalletLedgerService implements IWalletLedgerService {
  constructor(private readonly holdService: HoldService) {}

  async holdFunds(input: HoldFundsInput): Promise<HoldFundsResult> {
    return this.holdService.holdFunds({
      walletId: input.walletId,
      paymentId: input.paymentId,
      totalAmount: toStorageDecimal(new Decimal(input.amount)),
    });
  }

  async captureHold(input: CaptureHoldInput): Promise<void> {
    const total = new Decimal(input.amount);
    const fee = new Decimal(input.feeAmount);

    await this.holdService.captureHold({
      walletId: input.walletId,
      paymentId: input.paymentId,
      billAmount: subtractMoney(total, fee),
      feeAmount: toStorageDecimal(fee),
      agentId: input.agentId,
    });
  }

  async releaseHold(input: ReleaseHoldInput): Promise<void> {
    await this.holdService.releaseHold({
      walletId: input.walletId,
      paymentId: input.paymentId,
      totalAmount: toStorageDecimal(new Decimal(input.amount)),
    });
  }
}
