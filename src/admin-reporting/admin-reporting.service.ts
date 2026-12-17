import { Inject, Injectable } from '@nestjs/common';

import {
  PAYMENT_REPOSITORY,
  type IPaymentRepository,
  type PaymentEntity,
} from '../payments/interfaces/payment-dependencies.interfaces';
import { PaymentStatus } from '../payments/state-machine';
import {
  BillerDailySummary,
  DailyFinancialReport,
} from '../biller-catalog/biller-catalog.types';

export interface TimestampedPaymentEntity extends PaymentEntity {
  readonly createdAt?: Date;
}

export interface IPaymentReportRepository extends IPaymentRepository {
  findAllForReport?(): Promise<ReadonlyArray<TimestampedPaymentEntity>>;
}

const AGENT_COMMISSION_RATE = 0.4;

function roundHalfUp2(value: number): number {
  return Math.floor(value * 100 + 0.5) / 100;
}

@Injectable()
export class AdminReportingService {
  constructor(
    @Inject(PAYMENT_REPOSITORY)
    private readonly paymentRepository: IPaymentReportRepository,
  ) { }

  async getDailyTotals(
    dateUtc: string,
    paymentsInput?: ReadonlyArray<TimestampedPaymentEntity>,
  ): Promise<DailyFinancialReport> {
    const allPayments =
      paymentsInput ?? (await this.paymentRepository.findAllForReport?.()) ?? [];

    const dayPayments = allPayments.filter((p) => {
      if (!p.createdAt) return true;
      const dateObj = p.createdAt instanceof Date ? p.createdAt : new Date(p.createdAt);
      if (Number.isNaN(dateObj.getTime())) return false;
      return dateObj.toISOString().slice(0, 10) === dateUtc;
    });

    const grouped = new Map<
      string,
      {
        billerCode: string;
        category: string;
        completedCount: number;
        refundedCount: number;
        grossBillCents: number;
        feeCents: number;
        collectedCents: number;
        commissionCents: number;
      }
    >();

    for (const payment of dayPayments) {
      const entry = grouped.get(payment.billerCode) ?? {
        billerCode: payment.billerCode,
        category: payment.billerCategory,
        completedCount: 0,
        refundedCount: 0,
        grossBillCents: 0,
        feeCents: 0,
        collectedCents: 0,
        commissionCents: 0,
      };

      if (payment.status === PaymentStatus.COMPLETED) {
        entry.completedCount += 1;
        entry.grossBillCents += Math.round(payment.billAmount * 100);
        entry.feeCents += Math.round(payment.feeAmount * 100);
        entry.collectedCents += Math.round(payment.totalAmount * 100);

        if (payment.agentId) {
          const commissionEgp = roundHalfUp2(
            payment.feeAmount * AGENT_COMMISSION_RATE,
          );
          entry.commissionCents += Math.round(commissionEgp * 100);
        }
      } else if (payment.status === PaymentStatus.REFUNDED) {
        entry.refundedCount += 1;
      }

      grouped.set(payment.billerCode, entry);
    }

    const byBiller: BillerDailySummary[] = Array.from(grouped.values()).map(
      (g) => {
        const grossBillAmount = g.grossBillCents / 100;
        const totalFees = g.feeCents / 100;
        const totalCollected = g.collectedCents / 100;
        const agentCommissionTotal = g.commissionCents / 100;
        const netPlatformFee =
          Math.round((g.feeCents - g.commissionCents)) / 100;

        return {
          billerCode: g.billerCode,
          category: g.category,
          completedCount: g.completedCount,
          refundedCount: g.refundedCount,
          grossBillAmount,
          totalFees,
          totalCollected,
          agentCommissionTotal,
          netPlatformFee,
        };
      },
    );

    const totals = byBiller.reduce(
      (acc, b) => ({
        completedCount: acc.completedCount + b.completedCount,
        refundedCount: acc.refundedCount + b.refundedCount,
        grossBillCents: acc.grossBillCents + Math.round(b.grossBillAmount * 100),
        feeCents: acc.feeCents + Math.round(b.totalFees * 100),
        collectedCents: acc.collectedCents + Math.round(b.totalCollected * 100),
        commissionCents:
          acc.commissionCents + Math.round(b.agentCommissionTotal * 100),
      }),
      {
        completedCount: 0,
        refundedCount: 0,
        grossBillCents: 0,
        feeCents: 0,
        collectedCents: 0,
        commissionCents: 0,
      },
    );

    return {
      date: dateUtc,
      completedCount: totals.completedCount,
      refundedCount: totals.refundedCount,
      grossBillAmount: totals.grossBillCents / 100,
      totalFees: totals.feeCents / 100,
      totalCollected: totals.collectedCents / 100,
      agentCommissionTotal: totals.commissionCents / 100,
      netPlatformFee: (totals.feeCents - totals.commissionCents) / 100,
      byBiller,
    };
  }
}
