import type { MigrationInterface, QueryRunner } from 'typeorm';

export class UpdateDefaultFeeRules1770000001000 implements MigrationInterface {
    name = 'UpdateDefaultFeeRules1770000001000';

    async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            UPDATE runtime_configurations
            SET value = jsonb_set(value, '{WATER}', '{"type":"FIXED","value":"2.50"}'::jsonb)
            WHERE key = 'fees' AND value->'WATER' = '{"type":"FIXED","value":"2.00"}'::jsonb
        `);
        await queryRunner.query(`
            UPDATE runtime_configurations
            SET value = jsonb_set(value, '{MOBILE}', '{"type":"PERCENTAGE","value":"1.50","minimum":"1.00"}'::jsonb)
            WHERE key = 'fees' AND value->'MOBILE' = '{"type":"PERCENTAGE","value":"1.50"}'::jsonb
        `);
        await queryRunner.query(`
            UPDATE runtime_configurations
            SET value = jsonb_set(value, '{INTERNET}', '{"type":"TIERED","threshold":"200.00","lowerFee":"2.00","aboveFee":"4.00"}'::jsonb)
            WHERE key = 'fees' AND value->'INTERNET' = '{"type":"FIXED","value":"2.50"}'::jsonb
        `);
    }

    async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            UPDATE runtime_configurations
            SET value = jsonb_set(value, '{WATER}', '{"type":"FIXED","value":"2.00"}'::jsonb)
            WHERE key = 'fees' AND value->'WATER' = '{"type":"FIXED","value":"2.50"}'::jsonb
        `);
        await queryRunner.query(`
            UPDATE runtime_configurations
            SET value = jsonb_set(value, '{MOBILE}', '{"type":"PERCENTAGE","value":"1.50"}'::jsonb)
            WHERE key = 'fees' AND value->'MOBILE' = '{"type":"PERCENTAGE","value":"1.50","minimum":"1.00"}'::jsonb
        `);
        await queryRunner.query(`
            UPDATE runtime_configurations
            SET value = jsonb_set(value, '{INTERNET}', '{"type":"FIXED","value":"2.50"}'::jsonb)
            WHERE key = 'fees' AND value->'INTERNET' = '{"type":"TIERED","threshold":"200.00","lowerFee":"2.00","aboveFee":"4.00"}'::jsonb
        `);
    }
}