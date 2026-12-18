import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddLedgerIntegrityAndSystemWallet1797520000000
  implements MigrationInterface
{
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE UNIQUE INDEX uq_ledger_entries_wallet_type_ref
      ON ledger_entries(wallet_id, type, reference_type, reference_id)
      WHERE reference_id IS NOT NULL AND type <> 'ADJUSTMENT';
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION prevent_ledger_entry_mutation()
      RETURNS TRIGGER AS $$
      BEGIN
        RAISE EXCEPTION 'ledger_entries is append-only; % is not permitted', TG_OP;
      END;
      $$ LANGUAGE plpgsql;
    `);

    await queryRunner.query(`
      CREATE TRIGGER trg_ledger_entries_immutable
      BEFORE UPDATE OR DELETE ON ledger_entries
      FOR EACH ROW
      EXECUTE FUNCTION prevent_ledger_entry_mutation();
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX uq_wallets_single_system
      ON wallets(wallet_type)
      WHERE wallet_type = 'SYSTEM';
    `);

    await queryRunner.query(`
      INSERT INTO wallets (owner_account_id, wallet_type, currency)
      SELECT NULL, 'SYSTEM', 'EGP'
      WHERE NOT EXISTS (
        SELECT 1 FROM wallets WHERE wallet_type = 'SYSTEM'
      );
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX IF EXISTS uq_wallets_single_system;
    `);

    await queryRunner.query(`
      DROP TRIGGER IF EXISTS trg_ledger_entries_immutable ON ledger_entries;
    `);

    await queryRunner.query(`
      DROP FUNCTION IF EXISTS prevent_ledger_entry_mutation();
    `);

    await queryRunner.query(`
      DROP INDEX IF EXISTS uq_ledger_entries_wallet_type_ref;
    `);

    await queryRunner.query(`
      DELETE FROM wallets
      WHERE wallet_type = 'SYSTEM'
        AND owner_account_id IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM ledger_entries WHERE ledger_entries.wallet_id = wallets.id
        );
    `);
  }
}
