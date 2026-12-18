import 'reflect-metadata';
import { DataSource, type EntityManager } from 'typeorm';

import { compareMoney } from '../common/money/money.util';
import { Account } from '../database/entities/account.entity';
import { Biller } from '../database/entities/biller.entity';
import { BillerService } from '../database/entities/biller-service.entity';
import { Customer } from '../database/entities/customer.entity';
import { Hold } from '../database/entities/hold.entity';
import { IdempotencyKey } from '../database/entities/idempotency-key.entity';
import { LedgerEntry } from '../database/entities/ledger-entry.entity';
import { Payment } from '../database/entities/payment.entity';
import { Wallet } from '../database/entities/wallet.entity';
import { AddLedgerIntegrityAndSystemWallet1797520000000 } from '../database/migrations/1797520000000-AddLedgerIntegrityAndSystemWallet';
import { CreateBillersAndPayments1797517649083 } from '../database/migrations/1797517649083-CreateBillersAndPayments';
import { CreateCoreAccountsAndWalletTables1797096856644 } from '../database/migrations/1797096856644-CreateCoreAccountsAndWalletTables';
import { HoldService } from './hold.service';
import { LedgerService } from './ledger.service';
import { WalletService } from './wallet.service';

/**
 * Hard Case #4 - genuine PostgreSQL concurrency test.
 *
 * Unlike `hard-cases.integration.spec.ts`, this suite uses a real Postgres
 * database, the real HoldService/WalletService/LedgerService, and two distinct
 * transactions on two distinct backend connections. A barrier inside both
 * transactions guarantees the transactions overlap before either attempts the
 * wallet lock, so the second request actually has to wait for the first to
 * commit and then observe the reduced ledger-derived balance.
 */
const describeWithPostgres = process.env.WALLET_TEST_DATABASE_URL
  ? describe
  : describe.skip;

interface HoldAttempt {
  readonly success: boolean;
  readonly reason?: string;
}

interface SeededScenario {
  readonly walletId: string;
  readonly paymentIds: [string, string];
}

function createBarrier(parties: number): () => Promise<void> {
  let arrived = 0;
  let release!: () => void;
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });

  return async () => {
    arrived += 1;
    if (arrived === parties) {
      release();
    }
    await ready;
  };
}

describeWithPostgres('Wallet hold concurrency (Hard Case #4, PostgreSQL)', () => {
  let dataSource: DataSource;
  let schema: string;
  let ledgerService: LedgerService;
  let walletService: WalletService;
  let holdService: HoldService;

  beforeAll(async () => {
    schema = `wallet_hc4_${process.pid}_${Date.now()}`;
    dataSource = new DataSource({
      type: 'postgres',
      url: process.env.WALLET_TEST_DATABASE_URL,
      entities: [
        Account,
        Customer,
        Wallet,
        Biller,
        BillerService,
        IdempotencyKey,
        Payment,
        Hold,
        LedgerEntry,
      ],
      synchronize: false,
    });
    await dataSource.initialize();

    const queryRunner = dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.query(`CREATE SCHEMA "${schema}"`);
    await queryRunner.query(`SET search_path TO "${schema}"`);
    await new CreateCoreAccountsAndWalletTables1797096856644().up(queryRunner);
    await new CreateBillersAndPayments1797517649083().up(queryRunner);
    await new AddLedgerIntegrityAndSystemWallet1797520000000().up(queryRunner);
    await queryRunner.release();

    ledgerService = new LedgerService(dataSource);
    walletService = new WalletService(dataSource, ledgerService);
    holdService = new HoldService(dataSource, walletService, ledgerService);
  });

  afterAll(async () => {
    if (dataSource?.isInitialized) {
      const queryRunner = dataSource.createQueryRunner();
      await queryRunner.connect();
      await queryRunner.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      await queryRunner.release();
      await dataSource.destroy();
    }
  });

  async function applySearchPath(manager: EntityManager): Promise<void> {
    // Every pooled connection used by this suite must resolve unqualified
    // table names to this test's isolated schema.
    await manager.query(`SET LOCAL search_path TO "${schema}"`);
  }

  async function seedScenario(run: number): Promise<SeededScenario> {
    return dataSource.transaction(async (manager) => {
      await applySearchPath(manager);
      const suffix = `${run}-${Date.now()}`;

      const account = await manager.save(
        Account,
        manager.create(Account, {
          name: 'Hard Case 4 Payer',
          email: `hc4-${suffix}@example.test`,
          phone: `+100${suffix}`.slice(0, 20),
          passwordHash: 'not-used-by-this-test',
          status: 'ACTIVE',
          blockedUntil: null,
        }),
      );
      await manager.save(
        Customer,
        manager.create(Customer, {
          id: account.id,
          verificationLevel: 'BASIC',
          dailyLimit: '5000.0000',
        }),
      );
      const wallet = await manager.save(
        Wallet,
        manager.create(Wallet, {
          ownerAccountId: account.id,
          walletType: 'CUSTOMER',
          currency: 'EGP',
        }),
      );

      const biller = await manager.save(
        Biller,
        manager.create(Biller, {
          name: `HC4 Biller ${suffix}`,
          protocol: 'REST',
          isActive: true,
          timeoutSeconds: 10,
        }),
      );
      const billerService = await manager.save(
        BillerService,
        manager.create(BillerService, {
          billerId: biller.id,
          name: `hc4-service-${suffix}`,
          category: 'electricity',
          minAmount: '1.0000',
          maxAmount: '10000.0000',
          requiredFields: {},
          isActive: true,
        }),
      );

      const makePayment = async (index: number): Promise<string> => {
        const idempotencyKey = await manager.save(
          IdempotencyKey,
          manager.create(IdempotencyKey, {
            key: `hc4-idem-${suffix}-${index}`,
            accountId: account.id,
            payloadHash: '0'.repeat(64),
            status: 'IN_PROGRESS',
            responsePayload: null,
            expiresAt: new Date(Date.now() + 3_600_000),
          }),
        );
        const payment = await manager.save(
          Payment,
          manager.create(Payment, {
            reference: `hc4-payment-${suffix}-${index}`,
            payerAccountId: account.id,
            initiatedByAccountId: account.id,
            serviceId: billerService.id,
            billReference: `hc4-bill-${suffix}-${index}`,
            billAmount: '80.0000',
            serviceFee: '0.0000',
            totalAmount: '80.0000',
            status: 'Initiated',
            failureReason: null,
            retryCount: 0,
            nextRetryAt: null,
            idempotencyKeyId: idempotencyKey.id,
          }),
        );
        return payment.id;
      };

      const paymentIds: [string, string] = [
        await makePayment(1),
        await makePayment(2),
      ];

      await ledgerService.appendEntry(
        {
          walletId: wallet.id,
          type: 'TOPUP',
          direction: 'CREDIT',
          amount: '100.0000',
          referenceType: 'TOPUP',
          referenceId: '1',
        },
        manager,
      );

      return { walletId: wallet.id, paymentIds };
    });
  }

  it.each([1, 2])(
    'run %i: two overlapping 80 EGP holds on a 100 EGP wallet settle exactly once',
    async (run) => {
      const { walletId, paymentIds } = await seedScenario(run);
      const barrier = createBarrier(2);
      const backendPids: string[] = [];

      const attemptHold = (paymentId: string): Promise<HoldAttempt> =>
        dataSource.transaction(async (manager) => {
          await applySearchPath(manager);
          const rows = (await manager.query(
            'SELECT pg_backend_pid()::text AS pid',
          )) as Array<{ pid: string }>;
          backendPids.push(rows[0].pid);

          // Both transactions stay open until the other has started. Only
          // then do they race for the wallet row lock inside HoldService.
          await barrier();

          return holdService.holdFunds({
            walletId,
            paymentId,
            totalAmount: '80.0000',
            tx: manager,
          });
        });

      const results = await Promise.all([
        attemptHold(paymentIds[0]),
        attemptHold(paymentIds[1]),
      ]);

      expect(new Set(backendPids).size).toBe(2);
      expect(results.filter((result) => result.success)).toHaveLength(1);
      const rejected = results.filter((result) => !result.success);
      expect(rejected).toHaveLength(1);
      expect(rejected[0]?.reason).toContain('Insufficient available balance');

      const finalState = await dataSource.transaction(async (manager) => {
        await applySearchPath(manager);
        const balances = await walletService.getBalances(walletId, manager);
        const activeHolds = (await manager.query(
          `SELECT COUNT(*)::int AS count FROM holds
            WHERE wallet_id = $1 AND status = 'ACTIVE'`,
          [walletId],
        )) as Array<{ count: number }>;
        const holdEntries = (await manager.query(
          `SELECT COUNT(*)::int AS count FROM ledger_entries
            WHERE wallet_id = $1 AND type = 'HOLD' AND direction = 'DEBIT'`,
          [walletId],
        )) as Array<{ count: number }>;
        return {
          balances,
          activeHolds: activeHolds[0].count,
          holdEntries: holdEntries[0].count,
        };
      });

      expect(finalState.activeHolds).toBe(1);
      expect(finalState.holdEntries).toBe(1);
      expect(finalState.balances.availableBalance).toBe('20.0000');
      expect(finalState.balances.heldBalance).toBe('80.0000');
      expect(finalState.balances.settledBalance).toBe('100.0000');
      expect(
        compareMoney(finalState.balances.availableBalance, '0'),
      ).toBeGreaterThanOrEqual(0);
      expect(compareMoney(finalState.balances.heldBalance, '0')).toBeGreaterThanOrEqual(0);
    },
    30_000,
  );
});
