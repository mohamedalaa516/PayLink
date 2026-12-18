import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  Unique,
} from 'typeorm';

import { Account } from './account.entity';

@Entity('idempotency_keys')
@Unique('uq_idempotency_account_key', ['key', 'accountId'])
export class IdempotencyKey {
  @PrimaryGeneratedColumn('identity', { type: 'bigint' })
  id: string;

  @Column({
    type: 'varchar',
    length: 150,
  })
  key: string;

  @Column({
    type: 'bigint',
    name: 'account_id',
  })
  accountId: string;

  @Column({
    type: 'varchar',
    length: 64,
    name: 'payload_hash',
  })
  payloadHash: string;

  @Column({
    type: 'varchar',
    length: 20,
  })
  status: 'IN_PROGRESS' | 'COMPLETED';

  @Column({
    type: 'jsonb',
    name: 'response_payload',
    nullable: true,
  })
  responsePayload: Record<string, any> | null;

  @Column({
    type: 'timestamptz',
    name: 'expires_at',
  })
  expiresAt: Date;

  @Column({
    type: 'timestamptz',
    name: 'created_at',
    default: () => 'CURRENT_TIMESTAMP',
  })
  createdAt: Date;

  @ManyToOne(() => Account)
  @JoinColumn({ name: 'account_id' })
  account: Account;
}