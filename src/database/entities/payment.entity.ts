import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
} from 'typeorm';

import { Account } from './account.entity';
import { BillerService } from './biller-service.entity';
import { IdempotencyKey } from './idempotency-key.entity';

@Entity('payments')
export class Payment {
  @PrimaryGeneratedColumn('identity', { type: 'bigint' })
  id: string;

  @Column({
    type: 'varchar',
    length: 50,
    unique: true,
  })
  reference: string;

  @Column({
    type: 'bigint',
    name: 'payer_account_id',
  })
  payerAccountId: string;

  @Column({
    type: 'bigint',
    name: 'initiated_by_account_id',
  })
  initiatedByAccountId: string;

  @Column({
    type: 'bigint',
    name: 'service_id',
    nullable: true,
  })
  serviceId: string | null;

  @Column({
    type: 'varchar',
    length: 100,
    name: 'bill_reference',
  })
  billReference: string;

  @Column({
    type: 'varchar',
    length: 100,
    name: 'biller_reference',
    nullable: true,
  })
  billerReference: string | null;

  @Column({
    type: 'decimal',
    precision: 19,
    scale: 4,
    name: 'bill_amount',
  })
  billAmount: string;

  @Column({
    type: 'decimal',
    precision: 19,
    scale: 4,
    name: 'service_fee',
    default: 0,
  })
  serviceFee: string;

  @Column({
    type: 'decimal',
    precision: 19,
    scale: 4,
    name: 'total_amount',
  })
  totalAmount: string;

  @Column({
    type: 'varchar',
    length: 30,
  })
  status: string;

  @Column({
    type: 'text',
    name: 'failure_reason',
    nullable: true,
  })
  failureReason: string | null;

  @Column({
    type: 'integer',
    name: 'retry_count',
    default: 0,
  })
  retryCount: number;

  @Column({
    type: 'timestamptz',
    name: 'next_retry_at',
    nullable: true,
  })
  nextRetryAt: Date | null;

  @Column({
    type: 'bigint',
    name: 'idempotency_key_id',
    unique: true,
    nullable: true,
  })
  idempotencyKeyId: string | null;

  /** Processor-specific runtime columns (see AddPaymentRuntimeColumns migration). */
  @Column({
    type: 'bigint',
    name: 'wallet_id',
    nullable: true,
  })
  walletId: string | null;

  @Column({
    type: 'varchar',
    length: 50,
    name: 'biller_code',
    nullable: true,
  })
  billerCode: string | null;

  @Column({
    type: 'varchar',
    length: 50,
    name: 'biller_category',
    nullable: true,
  })
  billerCategory: string | null;

  @Column({
    type: 'varchar',
    length: 150,
    name: 'idempotency_key',
    nullable: true,
  })
  idempotencyKeyValue: string | null;

  @Column({
    type: 'bigint',
    name: 'agent_id',
    nullable: true,
  })
  agentId: string | null;

  @Column({
    type: 'timestamptz',
    name: 'created_at',
    default: () => 'CURRENT_TIMESTAMP',
  })
  createdAt: Date;

  @Column({
    type: 'timestamptz',
    name: 'updated_at',
    default: () => 'CURRENT_TIMESTAMP',
  })
  updatedAt: Date;

  @ManyToOne(() => Account)
  @JoinColumn({ name: 'payer_account_id' })
  payer: Account;

  @ManyToOne(() => Account)
  @JoinColumn({ name: 'initiated_by_account_id' })
  initiatedBy: Account;

  @ManyToOne(() => BillerService)
  @JoinColumn({ name: 'service_id' })
  service: BillerService;

  @ManyToOne(() => IdempotencyKey)
  @JoinColumn({ name: 'idempotency_key_id' })
  idempotencyKey: IdempotencyKey;
}