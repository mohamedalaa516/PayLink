import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
} from 'typeorm';

import { Payment } from './payment.entity';
import { Account } from './account.entity';

@Entity('payment_transitions')
export class PaymentTransition {
  @PrimaryGeneratedColumn('identity', { type: 'bigint' })
  id: string;

  @Column({
    type: 'bigint',
    name: 'payment_id',
  })
  paymentId: string;

  @Column({
  type: 'varchar',
  length: 30,
  name: 'from_status',
  nullable: true,
})
fromStatus: string | null;

@Column({
  type: 'varchar',
  length: 30,
  name: 'to_status',
})
toStatus: string;

  @Column({
    type: 'varchar',
    length: 50,
  })
  event: string;

  @Column({
    type: 'bigint',
    name: 'actor_id',
    nullable: true,
  })
  actorId: string | null;

  @Column({
    type: 'timestamptz',
    name: 'occurred_at',
    default: () => 'CURRENT_TIMESTAMP',
  })
  occurredAt: Date;

  @ManyToOne(() => Payment)
  @JoinColumn({ name: 'payment_id' })
  payment: Payment;

  @ManyToOne(() => Account)
  @JoinColumn({ name: 'actor_id' })
  actor: Account | null;
}