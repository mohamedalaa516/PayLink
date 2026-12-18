import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
} from 'typeorm';

import { Payment } from './payment.entity';
import { Agent } from './agent.entity';

@Entity('commissions')
export class Commission {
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
    name: 'agent_id',
  })
  agentId: string;

  @Column({
    type: 'decimal',
    precision: 19,
    scale: 4,
  })
  amount: string;

  @Column({
    type: 'decimal',
    precision: 5,
    scale: 2,
  })
  percentage: string;

  @Column({
    type: 'timestamptz',
    name: 'reversed_at',
    nullable: true,
  })
  reversedAt: Date | null;

  @Column({
    type: 'timestamptz',
    name: 'created_at',
    default: () => 'CURRENT_TIMESTAMP',
  })
  createdAt: Date;

  @ManyToOne(() => Payment)
  @JoinColumn({ name: 'payment_id' })
  payment: Payment;

  @ManyToOne(() => Agent)
  @JoinColumn({ name: 'agent_id' })
  agent: Agent;
}
