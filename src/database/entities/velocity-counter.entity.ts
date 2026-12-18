import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  Unique,
} from 'typeorm';

import { Account } from './account.entity';

@Entity('velocity_counters')
@Unique('uq_velocity_account_window', ['accountId', 'windowStart'])
export class VelocityCounter {
  @PrimaryGeneratedColumn('identity', { type: 'bigint' })
  id: string;

  @Column({
    type: 'bigint',
    name: 'account_id',
  })
  accountId: string;

  @Column({
    type: 'timestamptz',
    name: 'window_start',
  })
  windowStart: Date;

  @Column({
    type: 'integer',
    name: 'attempt_count',
    default: 0,
  })
  attemptCount: number;

  @ManyToOne(() => Account)
  @JoinColumn({ name: 'account_id' })
  account: Account;
}