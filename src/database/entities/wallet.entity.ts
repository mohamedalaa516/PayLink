import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  OneToOne,
  JoinColumn,
} from 'typeorm';

import { Account } from './account.entity';

@Entity('wallets')
export class Wallet {
  @PrimaryGeneratedColumn('identity', { type: 'bigint' })
  id: string;

  @Column({
    type: 'bigint',
    name: 'owner_account_id',
    nullable: true,
    unique: true,
  })
  ownerAccountId: string | null;

  @Column({
    type: 'varchar',
    length: 20,
    name: 'wallet_type',
  })
  walletType: 'CUSTOMER' | 'AGENT' | 'SYSTEM';

  @Column({
    type: 'char',
    length: 3,
  })
  currency: string;

  @Column({
    type: 'timestamptz',
    name: 'created_at',
    default: () => 'CURRENT_TIMESTAMP',
  })
  createdAt: Date;

  @OneToOne(() => Account)
  @JoinColumn({
    name: 'owner_account_id',
    referencedColumnName: 'id',
  })
  ownerAccount: Account | null;
}