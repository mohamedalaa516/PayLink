import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  OneToOne,
} from 'typeorm';

import { Wallet } from './wallet.entity';
import { Account } from './account.entity';
import { IdempotencyKey } from './idempotency-key.entity';

@Entity('top_ups')
export class TopUp {
  @PrimaryGeneratedColumn('identity', { type: 'bigint' })
  id: string;

  @Column({
    type: 'bigint',
    name: 'wallet_id',
  })
  walletId: string;

  @Column({
    type: 'bigint',
    name: 'account_id',
  })
  accountId: string;

  @Column({
    type: 'decimal',
    precision: 19,
    scale: 4,
  })
  amount: string;

  @Column({
    type: 'varchar',
    length: 30,
  })
  source: 'SIMULATED_CARD' | 'AGENT_CASH';

  @Column({
    type: 'bigint',
    name: 'idempotency_key_id',
    unique: true,
  })
  idempotencyKeyId: string;

  @Column({
    type: 'timestamptz',
    name: 'created_at',
    default: () => 'CURRENT_TIMESTAMP',
  })
  createdAt: Date;

  @ManyToOne(() => Wallet)
  @JoinColumn({ name: 'wallet_id' })
  wallet: Wallet;

  @ManyToOne(() => Account)
  @JoinColumn({ name: 'account_id' })
  account: Account;

  @OneToOne(() => IdempotencyKey)
  @JoinColumn({ name: 'idempotency_key_id' })
  idempotencyKey: IdempotencyKey;
}