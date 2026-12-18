import { Inject, Injectable } from '@nestjs/common';
import { PAYMENT_REPOSITORY } from '../payments/interfaces/payment-dependencies.interfaces';
import { PaymentStatus } from '../payments/state-machine';
import type {
  IReconciliationRepository,
  IReconciliationService,
} from './notification&reconciliation.interfaces';
import {
  ReconciliationDiscrepancy,
  ReconciliationReport,
  ReconciliationRequestEvent,
  SettlementItem,
} from './notification&reconciliation.types';

@Injectable()
export class ReconciliationService implements IReconciliationService {
  private readonly reportsByDate = new Map<string, ReconciliationReport>();

  constructor(
    @Inject(PAYMENT_REPOSITORY)
    private readonly paymentRepository: IReconciliationRepository,
  ) { }

  async reconcileSettlement(
    event: ReconciliationRequestEvent,
  ): Promise<ReconciliationReport> {
    const discrepancies: ReconciliationDiscrepancy[] = [];
    let matchedCount = 0;
    const seenPaymentIds = new Set<string>();

    for (const item of event.items) {
      seenPaymentIds.add(item.paymentId);
      const localPayment = await this.paymentRepository.findById(item.paymentId);

      if (!localPayment) {
        discrepancies.push({
          paymentId: item.paymentId,
          type: 'MISSING_LOCAL',
          settlementOutcome: item.outcome,
          settledAmount: item.settledAmount,
          details: `Settlement item for payment ${item.paymentId} not found in local payments`,
        });
        continue;
      }

      const itemDiscrepancies = this.compareItem(localPayment, item);
      if (itemDiscrepancies.length === 0) {
        matchedCount += 1;
      } else {
        discrepancies.push(...itemDiscrepancies);
      }
    }

    const allLocalPayments = (await this.paymentRepository.findAll?.()) ?? [];
    for (const local of allLocalPayments) {
      if (
        local.status === PaymentStatus.COMPLETED &&
        !seenPaymentIds.has(local.id)
      ) {
        discrepancies.push({
          paymentId: local.id,
          type: 'MISSING_IN_SETTLEMENT',
          localStatus: local.status,
          localAmount: local.billAmount,
          details: `Local COMPLETED payment ${local.id} missing from ${event.settlementDate} settlement file`,
        });
      }
    }

    const report: ReconciliationReport = {
      settlementDate: event.settlementDate,
      generatedAt: new Date(),
      totalSettlementItems: event.items.length,
      matchedCount,
      discrepancyCount: discrepancies.length,
      discrepancies,
    };

    this.reportsByDate.set(event.settlementDate, report);
    return report;
  }

  getReport(settlementDate: string): ReconciliationReport | undefined {
    return this.reportsByDate.get(settlementDate);
  }

  private compareItem(
    local: {
      id: string;
      status: PaymentStatus;
      billAmount: number;
      totalAmount: number;
    },
    item: SettlementItem,
  ): ReconciliationDiscrepancy[] {
    const found: ReconciliationDiscrepancy[] = [];

    const expectedOutcome =
      local.status === PaymentStatus.COMPLETED
        ? 'CONFIRMED'
        : local.status === PaymentStatus.REFUNDED ||
          local.status === PaymentStatus.FAILED ||
          local.status === PaymentStatus.REJECTED
          ? 'REFUSED'
          : null;

    if (expectedOutcome !== null && expectedOutcome !== item.outcome) {
      found.push({
        paymentId: local.id,
        type: 'STATUS_MISMATCH',
        localStatus: local.status,
        settlementOutcome: item.outcome,
        localAmount: local.billAmount,
        settledAmount: item.settledAmount,
        details: `Local status ${local.status} conflicts with settlement outcome ${item.outcome}`,
      });
    } else if (local.status === PaymentStatus.UNKNOWN && item.outcome === 'CONFIRMED') {
      found.push({
        paymentId: local.id,
        type: 'STATUS_MISMATCH',
        localStatus: local.status,
        settlementOutcome: item.outcome,
        localAmount: local.billAmount,
        settledAmount: item.settledAmount,
        details: `Payment stuck in UNKNOWN but confirmed in settlement`,
      });
    }

    const settledCents = Math.round(item.settledAmount * 100);
    const billCents = Math.round(local.billAmount * 100);
    const totalCents = Math.round(local.totalAmount * 100);

    if (settledCents !== billCents && settledCents !== totalCents) {
      found.push({
        paymentId: local.id,
        type: 'AMOUNT_MISMATCH',
        localStatus: local.status,
        settlementOutcome: item.outcome,
        localAmount: local.billAmount,
        settledAmount: item.settledAmount,
        details: `Settled amount ${item.settledAmount} does not match local billAmount ${local.billAmount} or totalAmount ${local.totalAmount}`,
      });
    }

    return found;
  }
}
