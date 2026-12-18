import { Module } from '@nestjs/common';
import { BillerIntegrationModule } from '../billers/biller-integration.module';
import {
  IDEMPOTENCY_STORE,
  IdempotencyService,
  InMemoryIdempotencyStore,
} from './idempotency';
import { PaymentsController } from './payments.controller';
import { PaymentProcessorService } from './processor';
import { UnknownRetryScheduler } from './retry';
import { PaymentStateMachine } from './state-machine';

@Module({
  imports: [BillerIntegrationModule],
  controllers: [PaymentsController],
  providers: [
    PaymentStateMachine,
    IdempotencyService,
    UnknownRetryScheduler,
    PaymentProcessorService,
    { provide: IDEMPOTENCY_STORE, useClass: InMemoryIdempotencyStore },
  ],
  exports: [PaymentProcessorService],
})
export class PaymentsModule {}
