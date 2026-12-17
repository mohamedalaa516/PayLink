import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AgentCommissionRecord } from './fees-commissions.types';
import { roundHalfUp2 } from './rounding.util';

export const AGENT_COMMISSION_RATE = 0.4; // 40%

@Injectable()
export class AgentCommissionService {
  private readonly records: AgentCommissionRecord[] = [];

  calculateCommission(feeAmount: number): number {
    return roundHalfUp2(roundHalfUp2(feeAmount) * AGENT_COMMISSION_RATE);
  }

  accrueCommission(
    paymentId: string,
    agentId: string,
    feeAmount: number,
    now: Date = new Date(),
  ): AgentCommissionRecord {
    const existingAccrual = this.records.find(
      (r) => r.paymentId === paymentId && r.type === 'COMMISSION_ACCRUED',
    );
    if (existingAccrual) {
      throw new ConflictException(
        `Commission already accrued for payment ${paymentId}`,
      );
    }

    const commissionAmount = this.calculateCommission(feeAmount);
    const record: AgentCommissionRecord = {
      id: randomUUID(),
      paymentId,
      agentId,
      type: 'COMMISSION_ACCRUED',
      baseFeeAmount: roundHalfUp2(feeAmount),
      rate: AGENT_COMMISSION_RATE,
      amount: commissionAmount,
      createdAt: now,
    };

    this.records.push(record);
    return { ...record };
  }

  reverseCommission(
    paymentId: string,
    now: Date = new Date(),
  ): AgentCommissionRecord {
    const accrual = this.records.find(
      (r) => r.paymentId === paymentId && r.type === 'COMMISSION_ACCRUED',
    );
    if (!accrual) {
      throw new NotFoundException(
        `No accrued commission found for payment ${paymentId}`,
      );
    }

    const alreadyReversed = this.records.some(
      (r) => r.paymentId === paymentId && r.type === 'COMMISSION_REVERSED',
    );
    if (alreadyReversed) {
      throw new ConflictException(
        `Commission already reversed for payment ${paymentId}`,
      );
    }

    const reversal: AgentCommissionRecord = {
      id: randomUUID(),
      paymentId,
      agentId: accrual.agentId,
      type: 'COMMISSION_REVERSED',
      baseFeeAmount: accrual.baseFeeAmount,
      rate: accrual.rate,
      amount: -accrual.amount,
      createdAt: now,
    };

    this.records.push(reversal);
    return { ...reversal };
  }

  getAgentBalance(agentId: string): number {
    const totalCents = this.records
      .filter((r) => r.agentId === agentId)
      .reduce((sum, r) => sum + Math.round(r.amount * 100), 0);
    return totalCents / 100;
  }

  getRecordsForPayment(paymentId: string): AgentCommissionRecord[] {
    return this.records
      .filter((r) => r.paymentId === paymentId)
      .map((r) => ({ ...r }));
  }
}
