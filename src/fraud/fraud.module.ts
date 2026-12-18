import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { FraudCheckService } from './fraud-check.service';

import { BlockedAccountHandler } from './handler/blocked-account.handler';
import { PaymentLimitsHandler } from './handler/payment-limits.handler';
import { VelocityHandler } from './handler/velocity.handler';
import { AuditModule } from '../audit/audit.module';
import { Account } from '../database/entities/account.entity';
import { Customer } from '../database/entities/customer.entity';
import { Payment } from '../database/entities/payment.entity';
import { IdempotencyKey } from '../database/entities/idempotency-key.entity';
import { VelocityCounter } from '../database/entities/velocity-counter.entity';
import { FRAUD_DATA_PROVIDER } from './interfaces/fraud.types';
import { PostgresFraudDataProvider } from './providers/postgres-fraud-data.provider';
import { FRAUD_CHECK_SERVICE } from '../payments/interfaces/payment-dependencies.interfaces';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Account,
      Customer,
      Payment,
      IdempotencyKey,
      VelocityCounter,
    ]),
    AuditModule,
  ],
  providers: [
    FraudCheckService,
    {
      provide: FRAUD_CHECK_SERVICE,
      useExisting: FraudCheckService,
    },
    PostgresFraudDataProvider,
    {
      provide: FRAUD_DATA_PROVIDER,
      useExisting: PostgresFraudDataProvider,
    },
    BlockedAccountHandler,
    PaymentLimitsHandler,
    VelocityHandler,
  ],
  exports: [FraudCheckService, FRAUD_CHECK_SERVICE],
})
export class FraudModule {}
