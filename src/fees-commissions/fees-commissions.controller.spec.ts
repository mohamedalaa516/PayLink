import { AgentCommissionService } from './agent-commission.service';
import { FeeCalculatorService } from './fee-calc.service';
import { FeesCommissionsController } from './fees-commissions.controller';
import { FeeStrategyType } from './fees-commissions.types';

describe('FeesCommissionsController', () => {
  let controller: FeesCommissionsController;

  beforeEach(() => {
    controller = new FeesCommissionsController(
      new FeeCalculatorService(FeeStrategyType.FIXED),
      new AgentCommissionService(),
    );
  });

  it('calculates fees and accrues/reverses agent commissions', () => {
    const fee = controller.calculateFee({
      billerCategory: 'electricity',
      billAmount: 350,
    });
    expect(fee).toEqual({ feeAmount: 2.5, totalAmount: 352.5 });

    const accrued = controller.accrueCommission({
      paymentId: 'PAY-1',
      agentId: 'agent-1',
      feeAmount: 2.5,
    });
    expect(accrued.amount).toBe(1);
    expect(controller.getAgentBalance('agent-1')).toEqual({
      agentId: 'agent-1',
      balance: 1,
      currency: 'EGP',
    });

    const reversed = controller.reverseCommission('PAY-1');
    expect(reversed.amount).toBe(-1);
    expect(controller.getAgentBalance('agent-1').balance).toBe(0);
  });
});
