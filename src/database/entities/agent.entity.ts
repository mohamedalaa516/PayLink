import {
  Entity,
  PrimaryColumn,
  Column,
  OneToOne,
  JoinColumn,
} from 'typeorm';

import { Account } from './account.entity';

@Entity('agents')
export class Agent {
  @PrimaryColumn({ type: 'bigint' })
  id: string;

  @Column({
    type: 'decimal',
    precision: 19,
    scale: 4,
    name: 'agent_daily_limit',
    nullable: true,
  })
  agentDailyLimit: string | null;

  @Column({
    type: 'varchar',
    length: 50,
    name: 'terminal_id',
    unique: true,
  })
  terminalId: string;

  @OneToOne(() => Account)
  @JoinColumn({ name: 'id', referencedColumnName: 'id' })
  account: Account;
}