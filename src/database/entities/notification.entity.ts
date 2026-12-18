import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
} from 'typeorm';

import { Account } from './account.entity';
import { Payment } from './payment.entity';

@Entity('notifications')
export class Notification {
  @PrimaryGeneratedColumn('identity', { type: 'bigint' })
  id: string;

  @Column({
    type: 'bigint',
    name: 'account_id',
  })
  accountId: string;

  @Column({
    type: 'bigint',
    name: 'payment_id',
    nullable: true,
  })
  paymentId: string | null;

  @Column({
    type: 'varchar',
    length: 20,
  })
  channel: 'SMS' | 'EMAIL' | 'PUSH';

  @Column({
    type: 'varchar',
    length: 100,
  })
  template: string;

  @Column({
    type: 'varchar',
    length: 20,
    default: 'PENDING',
  })
  status: 'PENDING' | 'SENT' | 'FAILED' | 'UNDELIVERED';

  @Column({
    type: 'integer',
    name: 'retry_count',
    default: 0,
  })
  retryCount: number;

  @Column({
    type: 'timestamptz',
    name: 'created_at',
    default: () => 'CURRENT_TIMESTAMP',
  })
  createdAt: Date;

  @ManyToOne(() => Account)
  @JoinColumn({ name: 'account_id' })
  account: Account;

  @ManyToOne(() => Payment)
  @JoinColumn({ name: 'payment_id' })
  payment: Payment | null;
}