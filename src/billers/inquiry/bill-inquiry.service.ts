import { Inject, Injectable, Optional } from '@nestjs/common';
import {
  FEE_CALCULATOR,
  type IFeeCalculator,
} from '../../payments/interfaces/payment-dependencies.interfaces';
import { BillerAdapterFactory } from '../factory/biller-adapter.factory';
import type { BillInquiryResult } from '../interfaces/biller-integration.interfaces';

export interface BillInquiryPreview extends BillInquiryResult {
  readonly feeAmount: number;
  readonly totalAmount: number;
}

export interface BillInquiryOptions {
  readonly amount?: number;
  readonly promoCode?: string;
}

const BILLER_CATEGORY_MAP: Record<string, string> = {
  ELECTROCO: 'electricity',
  AQUACO: 'water',
  TOPUPNET: 'mobile',
  NETCO: 'internet',
};

@Injectable()
export class BillInquiryService {
  constructor(
    private readonly adapterFactory: BillerAdapterFactory,
    @Optional()
    @Inject(FEE_CALCULATOR)
    private readonly feeCalculator?: IFeeCalculator,
  ) {}

  async inquire(
    billerCode: string,
    accountNumber: string,
    options: BillInquiryOptions = {},
  ): Promise<BillInquiryPreview> {
    const adapter = this.adapterFactory.getAdapter(billerCode);
    const inquiry = await adapter.inquireBill(accountNumber);

    const effectiveBillAmount =
      inquiry.billAmount > 0
        ? inquiry.billAmount
        : options.amount && options.amount > 0
          ? Math.round(options.amount * 100) / 100
          : 0;

    const billerCategory =
      BILLER_CATEGORY_MAP[adapter.billerCode] ?? 'utility';

    const { feeAmount, totalAmount } =
      effectiveBillAmount > 0
        ? this.calculateFeePreview(
            billerCategory,
            effectiveBillAmount,
            options.promoCode,
          )
        : { feeAmount: 0, totalAmount: 0 };

    return {
      ...inquiry,
      billAmount: effectiveBillAmount,
      feeAmount,
      totalAmount,
    };
  }

  private calculateFeePreview(
    billerCategory: string,
    billAmount: number,
    promoCode?: string,
  ): { feeAmount: number; totalAmount: number } {
    if (this.feeCalculator) {
      return this.feeCalculator.calculate({
        billerCategory,
        billAmount,
        promoCode,
      });
    }

    // Exact integer-piaster fallback matching Section 2.6 & D10 (ROUND_HALF_UP)
    const billPiasters = Math.round(billAmount * 100);
    let feePiasters: number;

    switch (billerCategory) {
      case 'electricity':
      case 'water':
        feePiasters = 250; // Fixed 2.50 EGP
        break;
      case 'mobile': {
        // 1.5% = 3 / 200 with exact integer ROUND_HALF_UP, minimum 1.00 EGP (100 piasters)
        const computed = Math.floor((billPiasters * 3 + 100) / 200);
        feePiasters = Math.max(100, computed);
        break;
      }
      case 'internet':
        feePiasters = billPiasters <= 20000 ? 200 : 400; // 2.00 EGP up to 200 EGP, 4.00 EGP above
        break;
      default:
        feePiasters = 0;
    }

    return {
      feeAmount: feePiasters / 100,
      totalAmount: (billPiasters + feePiasters) / 100,
    };
  }
}