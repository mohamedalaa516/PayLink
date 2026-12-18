import { Global, Module } from '@nestjs/common';
import {
  FEE_CALCULATOR,
  type FeeCalculationInput,
  type IFeeCalculator,
} from '../payments/interfaces/payment-dependencies.interfaces';
import { AgentCommissionService } from './agent-commission.service';
import { FeeCalculatorService } from './fee-calc.service';
import { FeesCommissionsController } from './fees-commissions.controller';
import { FeeStrategyType } from './fees-commissions.types';

function resolveStrategyForCategory(category: string): FeeStrategyType {
  const normalized = category.trim().toLowerCase();
  if (normalized === 'mobile' || normalized === 'telecom') {
    return FeeStrategyType.PERCENTAGE;
  }
  if (normalized === 'internet') {
    return FeeStrategyType.TIERED;
  }
  return FeeStrategyType.FIXED;
}

@Global()
@Module({
  controllers: [FeesCommissionsController],
  providers: [
    {
      provide: FeeCalculatorService,
      useFactory: () => new FeeCalculatorService(FeeStrategyType.FIXED),
    },
    {
      provide: FEE_CALCULATOR,
      useFactory: (calc: FeeCalculatorService): IFeeCalculator => ({
        calculate: (input: FeeCalculationInput) =>
          calc.calculate({
            ...input,
            strategyType: resolveStrategyForCategory(input.billerCategory),
          }),
      }),
      inject: [FeeCalculatorService],
    },
    AgentCommissionService,
  ],
  exports: [FeeCalculatorService, FEE_CALCULATOR, AgentCommissionService],
})
export class FeesCommissionsModule {}
