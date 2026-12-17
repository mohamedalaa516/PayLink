import type { MigrationInterface, QueryRunner } from 'typeorm';

const DEFAULT_AGENT_LIMIT = {
    dailyLimit: '30000.00',
    minPayment: '5.00',
    maxPayment: '10000.00',
};

export class AddAgentPaymentLimits1770000002000 implements MigrationInterface {
    name = 'AddAgentPaymentLimits1770000002000';

    async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            UPDATE runtime_configurations
            SET value = value || '{"agent":{"dailyLimit":"30000.00","minPayment":"5.00","maxPayment":"10000.00"}}'::jsonb
            WHERE key = 'limits' AND NOT (value ? 'agent')
        `);
    }

    async down(queryRunner: QueryRunner): Promise<void> {
        const serializedDefault = JSON.stringify(DEFAULT_AGENT_LIMIT);
        await queryRunner.query(`
            UPDATE runtime_configurations
            SET value = value - 'agent'
            WHERE key = 'limits' AND value->'agent' = '${serializedDefault}'::jsonb
        `);
    }
}