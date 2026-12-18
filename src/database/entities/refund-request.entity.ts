import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  OneToOne,
} from 'typeorm';

import { Payment } from './payment.entity';
import { Account } from './account.entity';
import { LedgerEntry } from './ledger-entry.entity';

@Entity('refund_requests')
export class RefundRequest {
  @PrimaryGeneratedColumn('identity', { type: 'bigint' })
  id: string;

  @Column({
    type: 'bigint',
    name: 'payment_id',
    unique: true,
  })
  paymentId: string;

  @Column({
    type: 'bigint',
    name: 'requested_by_account_id',
  })
  requestedByAccountId: string;

  @Column({
    type: 'bigint',
    name: 'reviewed_by_account_id',
    nullable: true,
  })
  reviewedByAccountId: string | null;

  @Column({
    type: 'varchar',
    length: 20,
    default: 'PENDING',
  })
  status: 'PENDING' | 'APPROVED' | 'REJECTED';

  @Column({
    type: 'varchar',
    length: 255,
  })
  reason: string;

  @Column({
    type: 'bigint',
    name: 'compensating_ledger_entry_id',
    unique: true,
    nullable: true,
  })
  compensatingLedgerEntryId: string | null;

  @Column({
    type: 'timestamptz',
    name: 'created_at',
    default: () => 'CURRENT_TIMESTAMP',
  })
  createdAt: Date;

  @Column({
    type: 'timestamptz',
    name: 'reviewed_at',
    nullable: true,
  })
  reviewedAt: Date | null;

  @ManyToOne(() => Payment)
  @JoinColumn({ name: 'payment_id' })
  payment: Payment;

  @ManyToOne(() => Account)
  @JoinColumn({ name: 'requested_by_account_id' })
  requester: Account;

  @ManyToOne(() => Account)
  @JoinColumn({ name: 'reviewed_by_account_id' })
  reviewer: Account | null;

  @OneToOne(() => LedgerEntry)
  @JoinColumn({ name: 'compensating_ledger_entry_id' })
  compensatingLedgerEntry: LedgerEntry | null;
}