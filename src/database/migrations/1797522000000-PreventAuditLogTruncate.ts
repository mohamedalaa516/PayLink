import { MigrationInterface, QueryRunner } from 'typeorm';

export class PreventAuditLogTruncate1797522000000
  implements MigrationInterface
{
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION prevent_audit_log_truncate()
      RETURNS TRIGGER
      LANGUAGE plpgsql
      AS $$
      BEGIN
        RAISE EXCEPTION 'audit_logs are append-only';
      END;
      $$;
    `);

    await queryRunner.query(`
      CREATE TRIGGER trg_audit_logs_no_truncate
      BEFORE TRUNCATE ON audit_logs
      FOR EACH STATEMENT
      EXECUTE FUNCTION prevent_audit_log_truncate();
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TRIGGER IF EXISTS trg_audit_logs_no_truncate ON audit_logs;
      DROP FUNCTION IF EXISTS prevent_audit_log_truncate();
    `);
  }
}
