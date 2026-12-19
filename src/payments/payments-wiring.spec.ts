import { Global, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';

import { FeesCommissionsModule } from '../fees-commissions/fees-commissions.module';
import { FraudCheckService } from '../fraud/fraud-check.service';
import { FraudModule } from '../fraud/fraud.module';
import { NotificationReconciliationModule } from '../notification&reconciliation/notification-reconciliation.module';
import { PaymentWalletLedgerService } from '../wallet/payment-wallet-ledger.service';
import { WalletModule } from '../wallet/wallet.module';
import { IDEMPOTENCY_STORE } from './idempotency/idempotency-store.interface';
import {
  FRAUD_CHECK_SERVICE,
  PAYMENT_REPOSITORY,
  WALLET_LEDGER_SERVICE,
} from './interfaces/payment-dependencies.interfaces';
import { DatabasePaymentRepository } from './persistence/database-payment-repository';
import { PaymentPersistenceModule } from './persistence/payment-persistence.module';
import { PostgresIdempotencyStore } from './persistence/postgres-idempotency.store';
import { PaymentsModule } from './payments.module';
import { PaymentProcessorService } from './processor';

const repositoryMock = {
  find: jest.fn(),
  findOne: jest.fn(),
  save: jest.fn(),
  create: jest.fn((row) => row),
  insert: jest.fn(),
  delete: jest.fn(),
  update: jest.fn(),
};
const dataSourceMock = {
  options: { type: 'postgres' },
  entityMetadatas: [],
  getRepository: jest.fn().mockReturnValue(repositoryMock),
  manager: { getRepository: jest.fn().mockReturnValue(repositoryMock) },
  transaction: jest.fn(async (fn: (manager: unknown) => unknown) =>
    fn({ getRepository: () => repositoryMock }),
  ),
};

@Global()
@Module({
  providers: [{ provide: DataSource, useValue: dataSourceMock }],
  exports: [DataSource],
})
class MockDataSourceModule {}

/**
 * Wiring check: the processor must receive the real database-backed providers,
 * not an in-memory or amount-only stub. The DataSource is mocked because this
 * spec verifies provider identity, not SQL execution.
 */
describe('PaymentsModule dependency injection', () => {
  it('binds payment runtime tokens to their database-backed implementations', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        MockDataSourceModule,
        FeesCommissionsModule,
        NotificationReconciliationModule,
        PaymentsModule,
        PaymentPersistenceModule,
        WalletModule,
        FraudModule,
      ],
    }).compile();

    expect(moduleRef.get(PAYMENT_REPOSITORY)).toBeInstanceOf(
      DatabasePaymentRepository,
    );
    expect(moduleRef.get(IDEMPOTENCY_STORE)).toBeInstanceOf(
      PostgresIdempotencyStore,
    );
    expect(moduleRef.get(WALLET_LEDGER_SERVICE)).toBeInstanceOf(
      PaymentWalletLedgerService,
    );
    expect(moduleRef.get(FRAUD_CHECK_SERVICE)).toBeInstanceOf(
      FraudCheckService,
    );
    expect(moduleRef.get(PaymentProcessorService)).toBeInstanceOf(
      PaymentProcessorService,
    );

    await moduleRef.close();
  });
});
