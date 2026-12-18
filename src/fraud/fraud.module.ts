import { Module } from '@nestjs/common';

import { FraudCheckService } from './fraud-check.service';

import { BlockedAccountHandler } from './handlers/blocked-account.handler';
import { PaymentLimitsHandler } from './handlers/payment-limits.handler';
import { VelocityHandler } from './handlers/velocity.handler';

@Module({
  providers: [
    FraudCheckService,
    BlockedAccountHandler,
    PaymentLimitsHandler,
    VelocityHandler,
  ],
  exports: [FraudCheckService],
})
export class FraudModule {}