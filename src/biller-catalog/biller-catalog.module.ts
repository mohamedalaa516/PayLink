import { Module } from '@nestjs/common';
import { BillerCatalogController } from './biller-catalog.controller';
import { BillerCatalogService } from './biller-catalog.service';
import { FeeStrategyType } from './biller-catalog.types';

@Module({
  controllers: [BillerCatalogController],
  providers: [
    {
      provide: BillerCatalogService,
      useFactory: () => {
        const catalog = new BillerCatalogService();
        catalog.createBiller({
          code: 'ELECTROCO',
          name: 'ElectroCo Electricity',
          category: 'ELECTRICITY',
          policy: {
            feeStrategy: FeeStrategyType.FIXED,
            fixedFeeAmount: 2.5,
            perTxMaxAmount: 10_000,
            dailyLimitPerUser: 30_000,
          },
        });
        catalog.addService('ELECTROCO', {
          code: 'ELECTRICITY_BILL',
          name: 'Monthly Electricity Bill',
          minAmount: 5,
          maxAmount: 10_000,
        });

        catalog.createBiller({
          code: 'AQUACO',
          name: 'AquaCo Water',
          category: 'WATER',
          policy: {
            feeStrategy: FeeStrategyType.FIXED,
            fixedFeeAmount: 2.5,
            perTxMaxAmount: 10_000,
            dailyLimitPerUser: 30_000,
          },
        });
        catalog.addService('AQUACO', {
          code: 'WATER_BILL',
          name: 'Monthly Water Bill',
          minAmount: 5,
          maxAmount: 10_000,
        });

        catalog.createBiller({
          code: 'TOPUPNET',
          name: 'TopUpNet Mobile',
          category: 'MOBILE',
          policy: {
            feeStrategy: FeeStrategyType.PERCENTAGE,
            percentageRate: 0.015,
            minPercentageFee: 1.0,
            perTxMaxAmount: 10_000,
            dailyLimitPerUser: 30_000,
          },
        });
        catalog.addService('TOPUPNET', {
          code: 'MOBILE_TOPUP',
          name: 'Prepaid Mobile Top-Up',
          minAmount: 5,
          maxAmount: 10_000,
        });

        return catalog;
      },
    },
  ],
  exports: [BillerCatalogService],
})
export class BillerCatalogModule {}
