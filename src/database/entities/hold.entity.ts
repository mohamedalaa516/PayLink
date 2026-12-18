import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
} from 'typeorm';

import { Wallet } from './wallet.entity';
import { Payment } from './payment.entity';

@Entity('holds')
export class Hold {
  @PrimaryGeneratedColumn('identity', { type: 'bigint' })
  id: string;

  @Column({
    type: 'bigint',
    name: 'wallet_id',
  })
  walletId: string;

  @Column({
    type: 'bigint',
    name: 'payment_id',
    unique: true,
  })
  paymentId: string;

  @Column({
    type: 'decimal',
    precision: 19,
    scale: 4,
  })
  amount: string;

  @Column({
    type: 'varchar',
    length: 20,
    default: 'ACTIVE',
  })
  status: 'ACTIVE' | 'RELEASED' | 'CAPTURED';

  @Column({
    type: 'timestamptz',
    name: 'created_at',
    default: () => 'CURRENT_TIMESTAMP',
  })
  createdAt: Date;

  @Column({
    type: 'timestamptz',
    name: 'released_at',
    nullable: true,
  })
  releasedAt: Date | null;

  @ManyToOne(() => Wallet)
  @JoinColumn({ name: 'wallet_id' })
  wallet: Wallet;

  @ManyToOne(() => Payment)
  @JoinColumn({ name: 'payment_id' })
  payment: Payment;
}