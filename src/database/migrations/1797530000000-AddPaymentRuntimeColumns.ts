import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Makes the existing `payments` table usable by the payment processor's
 * database-backed repository. No data is removed and no business rule changes:
 * the new columns hold values the processor already carries in memory, and the
 * two legacy NOT NULL foreign keys are relaxed because runtime payments are
 * addressed by idempotency key + biller code instead of a seeded biller service.
 */
export class AddPaymentRuntimeColumns1797530000000
  implements MigrationInterface
{
  name = 'AddPaymentRuntimeColumns1797530000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE payments
        ADD COLUMN wallet_id BIGINT,
        ADD COLUMN biller_code VARCHAR(50),
        ADD COLUMN biller_category VARCHAR(50),
        ADD COLUMN idempotency_key VARCHAR(150),
        ADD COLUMN agent_id BIGINT
    `);

    await queryRunner.query(`
      ALTER TABLE payments
        ALTER COLUMN service_id DROP NOT NULL,
        ALTER COLUMN idempotency_key_id DROP NOT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE payments
        DROP COLUMN agent_id,
        DROP COLUMN idempotency_key,
        DROP COLUMN biller_category,
        DROP COLUMN biller_code,
        DROP COLUMN wallet_id
    `);

    // These succeed only when no runtime-created payment rows remain.
    await queryRunner.query(`
      ALTER TABLE payments
        ALTER COLUMN service_id SET NOT NULL,
        ALTER COLUMN idempotency_key_id SET NOT NULL
    `);
  }
}
