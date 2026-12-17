import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAdminCatalog1770000000000 implements MigrationInterface {
  name = 'CreateAdminCatalog1770000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE billers (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        code varchar(60) NOT NULL UNIQUE,
        name varchar(120) NOT NULL,
        active boolean NOT NULL DEFAULT true,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      CREATE TABLE biller_services (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        biller_id uuid NOT NULL REFERENCES billers(id) ON DELETE CASCADE,
        code varchar(60) NOT NULL,
        name varchar(120) NOT NULL,
        service_type varchar(60) NOT NULL,
        required_inputs jsonb NOT NULL DEFAULT '[]'::jsonb,
        min_amount numeric(12, 2) NOT NULL,
        max_amount numeric(12, 2) NOT NULL,
        active boolean NOT NULL DEFAULT true,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (biller_id, code),
        CHECK (min_amount >= 0 AND max_amount >= min_amount)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE runtime_configurations (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        key varchar(40) NOT NULL UNIQUE,
        value jsonb NOT NULL,
        updated_by varchar(120) NOT NULL,
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      CREATE TABLE admin_audit_logs (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        actor_id varchar(120) NOT NULL,
        action varchar(80) NOT NULL,
        entity_type varchar(80) NOT NULL,
        entity_id varchar(120) NOT NULL,
        before jsonb,
        after jsonb,
        reason varchar(500) NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      CREATE TABLE payment_financial_records (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        payment_id varchar(120) NOT NULL UNIQUE,
        biller_code varchar(60) NOT NULL,
        status varchar(30) NOT NULL,
        principal_amount numeric(12, 2) NOT NULL,
        fee_amount numeric(12, 2) NOT NULL,
        commission_amount numeric(12, 2) NOT NULL DEFAULT 0,
        completed_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      'CREATE INDEX ix_payment_financial_day_biller ON payment_financial_records (completed_at, biller_code)',
    );
    await queryRunner.query(`
      INSERT INTO runtime_configurations (key, value, updated_by) VALUES
        ('fees', '{"ELECTRICITY":{"type":"FIXED","value":"2.50"},"WATER":{"type":"FIXED","value":"2.50"},"MOBILE":{"type":"PERCENTAGE","value":"1.50","minimum":"1.00"},"INTERNET":{"type":"TIERED","threshold":"200.00","lowerFee":"2.00","aboveFee":"4.00"}}'::jsonb, 'system'),
        ('limits', '{"basic":{"dailyLimit":"5000.00","minPayment":"5.00","maxPayment":"10000.00"},"verified":{"dailyLimit":"30000.00","minPayment":"5.00","maxPayment":"10000.00"},"agent":{"dailyLimit":"30000.00","minPayment":"5.00","maxPayment":"10000.00"}}'::jsonb, 'system'),
        ('promotions', '{}'::jsonb, 'system')
      ON CONFLICT (key) DO NOTHING
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE payment_financial_records');
    await queryRunner.query('DROP TABLE admin_audit_logs');
    await queryRunner.query('DROP TABLE runtime_configurations');
    await queryRunner.query('DROP TABLE biller_services');
    await queryRunner.query('DROP TABLE billers');
  }
}