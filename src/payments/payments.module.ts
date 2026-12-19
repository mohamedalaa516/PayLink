import { Module } from '@nestjs/common';
import { BillerIntegrationModule } from '../billers/biller-integration.module';
import { FraudModule } from '../fraud/fraud.module';
import { WalletModule } from '../wallet/wallet.module';
import { IdempotencyService } from './idempotency';
import { PaymentPersistenceModule } from './persistence/payment-persistence.module';
import { PaymentsController } from './payments.controller';
import { PaymentProcessorService } from './processor';
import { UnknownRetryScheduler } from './retry';
import { PaymentStateMachine } from './state-machine';

@Module({
  imports: [
    BillerIntegrationModule,
    PaymentPersistenceModule,
    WalletModule,
    FraudModule,
  ],
  controllers: [PaymentsController],
  providers: [
    PaymentStateMachine,
    IdempotencyService,
    UnknownRetryScheduler,
    PaymentProcessorService,
  ],
  exports: [PaymentProcessorService],
})
export class PaymentsModule {}
