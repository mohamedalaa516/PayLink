import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
} from 'typeorm';

import { Wallet } from './wallet.entity';

@Entity('ledger_entries')
export class LedgerEntry {
  @PrimaryGeneratedColumn('identity', { type: 'bigint' })
  id: string;

  @Column({
    type: 'bigint',
    name: 'wallet_id',
  })
  walletId: string;

  @Column({
    type: 'varchar',
    length: 30,
  })
  type:
    | 'TOPUP'
    | 'HOLD'
    | 'RELEASE_HOLD'
    | 'CHARGE'
    | 'REFUND'
    | 'FEE_INCOME'
    | 'COMMISSION'
    | 'COMMISSION_REVERSAL'
    | 'ADJUSTMENT';

  @Column({
    type: 'decimal',
    precision: 19,
    scale: 4,
  })
  amount: string;

  @Column({
    type: 'varchar',
    length: 10,
  })
  direction: 'DEBIT' | 'CREDIT';

  @Column({
    type: 'varchar',
    length: 30,
    name: 'reference_type',
  })
  referenceType: string;

  @Column({
    type: 'bigint',
    name: 'reference_id',
    nullable: true,
  })
  referenceId: string | null;

  @Column({
    type: 'timestamptz',
    name: 'created_at',
    default: () => 'CURRENT_TIMESTAMP',
  })
  createdAt: Date;

  @ManyToOne(() => Wallet)
  @JoinColumn({ name: 'wallet_id' })
  wallet: Wallet;
}