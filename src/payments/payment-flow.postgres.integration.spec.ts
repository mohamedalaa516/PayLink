import 'reflect-metadata';
import { Test, type TestingModule } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { FeesCommissionsModule } from '../fees-commissions/fees-commissions.module';
import { FraudModule } from '../fraud/fraud.module';
import { NotificationReconciliationModule } from '../notification&reconciliation/notification-reconciliation.module';
import { Customer } from '../database/entities/customer.entity';
import { Account } from '../database/entities/account.entity';
import { Wallet } from '../database/entities/wallet.entity';
import { AddLedgerIntegrityAndSystemWallet1797520000000 } from '../database/migrations/1797520000000-AddLedgerIntegrityAndSystemWallet';
import { AddPaymentRuntimeColumns1797530000000 } from '../database/migrations/1797530000000-AddPaymentRuntimeColumns';
import { CreateAuditLogs1797519192246 } from '../database/migrations/1797519192246-CreateAuditLogs';
import { CreateBillersAndPayments1797517649083 } from '../database/migrations/1797517649083-CreateBillersAndPayments';
import { CreateCoreAccountsAndWalletTables1797096856644 } from '../database/migrations/1797096856644-CreateCoreAccountsAndWalletTables';
import { BillerIntegrationModule } from '../billers/biller-integration.module';
import { WalletModule } from '../wallet/wallet.module';
import { LedgerService } from '../wallet/ledger.service';
import { BILLER_ADAPTER_FACTORY, type BillerResponse, type IBillerAdapter } from './interfaces/payment-dependencies.interfaces';
import { PaymentPersistenceModule } from './persistence/payment-persistence.module';
import { PaymentsModule } from './payments.module';
import { PaymentProcessorService } from './processor';
import { PaymentStatus } from './state-machine';

/**
 * End-to-end wiring test. Set PAYMENT_TEST_DATABASE_URL to a disposable,
 * dedicated PostgreSQL database. It is skipped when the variable is absent.
 */
const describeWithPostgres = process.env.PAYMENT_TEST_DATABASE_URL
  ? describe
  : describe.skip;

describeWithPostgres('Payment flow with database-backed runtime (PostgreSQL)', () => {
  const entities = [__dirname + '/../database/entities/*{.ts,.js}'];

  let seedDataSource: DataSource;
  let moduleRef: TestingModule;
  let processor: PaymentProcessorService;
  let accountId: string;
  let walletId: string;
  let adapter: jest.Mocked<IBillerAdapter>;
  let billerOutcome: BillerResponse['outcome'];

  beforeAll(async () => {
    seedDataSource = new DataSource({
      type: 'postgres',
      url: process.env.PAYMENT_TEST_DATABASE_URL,
      entities,
      synchronize: false,
    });
    await seedDataSource.initialize();

    const queryRunner = seedDataSource.createQueryRunner();
    await queryRunner.connect();
    await new CreateCoreAccountsAndWalletTables1797096856644().up(queryRunner);
    await new CreateBillersAndPayments1797517649083().up(queryRunner);
    await new AddLedgerIntegrityAndSystemWallet1797520000000().up(queryRunner);
    await new CreateAuditLogs1797519192246().up(queryRunner);
    await new AddPaymentRuntimeColumns1797530000000().up(queryRunner);
    await queryRunner.release();

    const ledgerService = new LedgerService(seedDataSource);
    const suffix = `${process.pid}-${Date.now()}`;
    const account = await seedDataSource.getRepository(Account).save(
      seedDataSource.getRepository(Account).create({
        name: 'Runtime Payer',
        email: `pay-flow-${suffix}@example.test`,
        phone: `+200${suffix}`.slice(0, 20),
        passwordHash: 'not-used',
        status: 'ACTIVE',
        blockedUntil: null,
      }),
    );
    accountId = account.id;
    await seedDataSource.getRepository(Customer).save(
      seedDataSource.getRepository(Customer).create({
        id: account.id,
        verificationLevel: 'BASIC',
        dailyLimit: '5000.0000',
      }),
    );
    const wallet = await seedDataSource.getRepository(Wallet).save(
      seedDataSource.getRepository(Wallet).create({
        ownerAccountId: account.id,
        walletType: 'CUSTOMER',
        currency: 'EGP',
      }),
    );
    walletId = wallet.id;
    await ledgerService.appendEntry({
      walletId: wallet.id,
      type: 'TOPUP',
      direction: 'CREDIT',
      amount: '5000.0000',
      referenceType: 'TOPUP',
      referenceId: 'seed',
    });

    billerOutcome = 'CONFIRMED';
    adapter = {
      sendPayment: jest.fn(async () => ({
        outcome: billerOutcome,
        billerReference: 'BILL-REF-1',
      })),
      queryPaymentStatus: jest.fn(async () => ({
        outcome: billerOutcome,
        billerReference: 'BILL-REF-2',
      })),
    };

    moduleRef = await Test.createTestingModule({
      imports: [
        TypeOrmModule.forRoot({
          type: 'postgres',
          url: process.env.PAYMENT_TEST_DATABASE_URL,
          entities,
          synchronize: false,
          migrationsRun: false,
        }),
        FeesCommissionsModule,
        NotificationReconciliationModule,
        BillerIntegrationModule,
        PaymentPersistenceModule,
        WalletModule,
        FraudModule,
        PaymentsModule,
      ],
    })
      .overrideProvider(BILLER_ADAPTER_FACTORY)
      .useValue({ getAdapter: () => adapter })
      .compile();

    processor = moduleRef.get(PaymentProcessorService);
  });

  afterAll(async () => {
    if (moduleRef) {
      await moduleRef.close();
    }
    if (seedDataSource?.isInitialized) {
      const queryRunner = seedDataSource.createQueryRunner();
      await queryRunner.connect();
      await queryRunner.query(
        `DROP TABLE IF EXISTS audit_logs, holds, ledger_entries, payments,
          idempotency_keys, biller_services, billers, wallets, customers, accounts CASCADE`,
      );
      await queryRunner.release();
      await seedDataSource.destroy();
    }
  });

  const dto = (idempotencyKey: string, billAmount = 350) => ({
    userId: accountId,
    walletId,
    idempotencyKey,
    billerCode: 'ELECTROCO',
    billerCategory: 'electricity',
    accountNumber: '123456',
    billAmount,
  });

  it('persists a completed payment, real ledger entries and a completed idempotency key', async () => {
    const key = `pg-complete-${Date.now()}`;
    const result = await processor.processPayment(dto(key));

    expect(result.status).toBe(PaymentStatus.COMPLETED);

    const rows = await seedDataSource.query(
      'SELECT status, biller_code, wallet_id FROM payments WHERE id = $1',
      [result.id],
    );
    expect(rows[0]).toEqual(
      expect.objectContaining({
        status: 'Completed',
        biller_code: 'ELECTROCO',
        wallet_id: walletId,
      }),
    );

    const ledgerTypes = (
      await seedDataSource.query(
        'SELECT type FROM ledger_entries WHERE reference_id = $1 ORDER BY type',
        [result.id],
      )
    ).map((row: { type: string }) => row.type);
    expect(ledgerTypes).toEqual(expect.arrayContaining(['HOLD', 'CHARGE', 'FEE_INCOME']));

    const idemRows = await seedDataSource.query(
      'SELECT status FROM idempotency_keys WHERE key = $1 AND account_id = $2',
      [key, accountId],
    );
    expect(idemRows[0].status).toBe('COMPLETED');

    const cached = await processor.processPayment(dto(key));
    expect(cached.id).toBe(result.id);
    const count = await seedDataSource.query(
      'SELECT COUNT(*)::int AS count FROM payments WHERE idempotency_key = $1',
      [key],
    );
    expect(count[0].count).toBe(1);
  });

  it('persists a fraud rejection and writes its audit entry', async () => {
    const key = `pg-fraud-${Date.now()}`;
    const result = await processor.processPayment(dto(key, 4));

    expect(result.status).toBe(PaymentStatus.REJECTED);
    const audits = await seedDataSource.query(
      `SELECT action FROM audit_logs WHERE entity_id = $1 AND action = $2`,
      [result.id, 'PAYMENT_REJECTED_SINGLE_LIMIT'],
    );
    expect(audits).toHaveLength(1);
  });

  it('keeps a timed-out payment in UNKNOWN without refunding, then captures on retry', async () => {
    const key = `pg-unknown-${Date.now()}`;
    billerOutcome = 'TIMEOUT';
    const unknown = await processor.processPayment(dto(key));

    expect(unknown.status).toBe(PaymentStatus.UNKNOWN);
    expect(unknown.nextRetryAt).not.toBeNull();
    const unreleased = await seedDataSource.query(
      `SELECT COUNT(*)::int AS count FROM ledger_entries
        WHERE reference_id = $1 AND type IN ('RELEASE_HOLD', 'REFUND')`,
      [unknown.id],
    );
    expect(unreleased[0].count).toBe(0);

    billerOutcome = 'CONFIRMED';
    const retried = await processor.retryUnknownPayment(unknown.id);
    expect(retried.status).toBe(PaymentStatus.COMPLETED);
    const captured = await seedDataSource.query(
      `SELECT COUNT(*)::int AS count FROM ledger_entries
        WHERE reference_id = $1 AND type = 'CHARGE'`,
      [unknown.id],
    );
    expect(captured[0].count).toBe(1);
  });
});
