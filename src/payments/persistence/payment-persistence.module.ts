import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { IdempotencyKey } from '../../database/entities/idempotency-key.entity';
import { Payment } from '../../database/entities/payment.entity';
import { IDEMPOTENCY_STORE } from '../idempotency/idempotency-store.interface';
import { PAYMENT_REPOSITORY } from '../interfaces/payment-dependencies.interfaces';
import { DatabasePaymentRepository } from './database-payment-repository';
import { PostgresIdempotencyStore } from './postgres-idempotency.store';

/**
 * Single home for the persistent payment runtime dependencies. Consumers
 * import this module explicitly instead of relying on a global stub provider.
 */
@Module({
  imports: [TypeOrmModule.forFeature([Payment, IdempotencyKey])],
  providers: [
    DatabasePaymentRepository,
    {
      provide: PAYMENT_REPOSITORY,
      useExisting: DatabasePaymentRepository,
    },
    PostgresIdempotencyStore,
    {
      provide: IDEMPOTENCY_STORE,
      useExisting: PostgresIdempotencyStore,
    },
  ],
  exports: [
    PAYMENT_REPOSITORY,
    IDEMPOTENCY_STORE,
    DatabasePaymentRepository,
    PostgresIdempotencyStore,
  ],
})
export class PaymentPersistenceModule {}
