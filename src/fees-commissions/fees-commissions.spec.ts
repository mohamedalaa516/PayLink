import { ConflictException, NotFoundException } from '@nestjs/common';
import { AgentCommissionService } from './agent-commission.service';
import { FeeCalculatorService } from './fee-calc.service';
import { FeeStrategyType } from './fees-commissions.types';

describe('Fees & Commissions Module (FR-16, FR-17)', () => {
  describe('FeeCalculatorService strategies', () => {
    it('calculates fixed fee of 2.50 EGP', () => {
      const calc = new FeeCalculatorService(FeeStrategyType.FIXED);
      expect(
        calc.calculate({ billerCategory: 'ELECTRICITY', billAmount: 350 }),
      ).toEqual({
        feeAmount: 2.5,
        totalAmount: 352.5,
      });
    });

    it('calculates 1.5% with 1.00 EGP minimum and ROUND_HALF_UP', () => {
      const calc = new FeeCalculatorService(FeeStrategyType.PERCENTAGE);

      // Small bill: 20 * 0.015 = 0.30 -> clamped to 1.00 EGP min
      expect(
        calc.calculate({ billerCategory: 'TELECOM', billAmount: 20 }),
      ).toEqual({
        feeAmount: 1.0,
        totalAmount: 21.0,
      });

      // Half-up check: 100.3333... -> 1.5% of 100 = 1.50; 1.5% of 23.67 = 0.35505 -> 0.36 -> min 1.00
      // Use 237 * 0.015 = 3.555 -> ROUND_HALF_UP to 3.56
      expect(
        calc.calculate({ billerCategory: 'TELECOM', billAmount: 237 }),
      ).toEqual({
        feeAmount: 3.56,
        totalAmount: 240.56,
      });
    });

    it('calculates tiered fee (2 EGP / 4 EGP)', () => {
      const calc = new FeeCalculatorService(FeeStrategyType.TIERED);

      expect(
        calc.calculate({ billerCategory: 'WATER', billAmount: 150 }),
      ).toEqual({
        feeAmount: 2.0,
        totalAmount: 152.0,
      });

      expect(
        calc.calculate({ billerCategory: 'WATER', billAmount: 200 }),
      ).toEqual({
        feeAmount: 4.0,
        totalAmount: 204.0,
      });
    });

    it('applies 0.00 EGP zero-fee inside an active promotion window', () => {
      const calc = new FeeCalculatorService(FeeStrategyType.FIXED);
      const promo = {
        code: 'ZERO26',
        startsAt: new Date('2026-12-01T00:00:00.000Z'),
        endsAt: new Date('2026-12-31T23:59:59.999Z'),
      };

      const duringPromo = calc.calculate({
        billerCategory: 'ELECTRICITY',
        billAmount: 500,
        promoCode: 'ZERO26',
        activePromotion: promo,
        now: new Date('2026-12-17T20:00:00.000Z'),
      });
      expect(duringPromo).toEqual({ feeAmount: 0, totalAmount: 500 });

      const afterPromo = calc.calculate({
        billerCategory: 'ELECTRICITY',
        billAmount: 500,
        promoCode: 'ZERO26',
        activePromotion: promo,
        now: new Date('2027-01-02T00:00:00.000Z'),
      });
      expect(afterPromo).toEqual({ feeAmount: 2.5, totalAmount: 502.5 });
    });
  });

  describe('AgentCommissionService (40% accrual and reversal)', () => {
    it('accrues 40% commission on completion and reverses it cleanly on refund', () => {
      const commissions = new AgentCommissionService();

      const accrued = commissions.accrueCommission('pay-100', 'agent-9', 10);
      expect(accrued.amount).toBe(4);
      expect(accrued.type).toBe('COMMISSION_ACCRUED');
      expect(commissions.getAgentBalance('agent-9')).toBe(4);

      const reversed = commissions.reverseCommission('pay-100');
      expect(reversed.amount).toBe(-4);
      expect(reversed.type).toBe('COMMISSION_REVERSED');
      expect(commissions.getAgentBalance('agent-9')).toBe(0);
    });

    it('prevents duplicate reversal and throws NotFoundException if never accrued', () => {
      const commissions = new AgentCommissionService();
      expect(() => commissions.reverseCommission('unknown-pay')).toThrow(
        NotFoundException,
      );

      commissions.accrueCommission('pay-101', 'agent-9', 5);
      commissions.reverseCommission('pay-101');
      expect(() => commissions.reverseCommission('pay-101')).toThrow(
        ConflictException,
      );
    });
  });
});
