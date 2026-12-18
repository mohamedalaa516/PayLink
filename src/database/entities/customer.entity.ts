import {
  Entity,
  PrimaryColumn,
  Column,
  OneToOne,
  JoinColumn,
} from 'typeorm';

import { Account } from './account.entity';

@Entity('customers')
export class Customer {

  @PrimaryColumn({ type: 'bigint' })
  id: string;

  @Column({
    type: 'varchar',
    length: 20,
    name: 'verification_level',
    default: 'BASIC',
  })
  verificationLevel: 'BASIC' | 'VERIFIED';

  @Column({
    type: 'decimal',
    precision: 19,
    scale: 4,
    name: 'daily_limit',
    nullable: true,
  })
  dailyLimit: string | null;

  @OneToOne(() => Account)
  @JoinColumn({ name: 'id', referencedColumnName: 'id' })
  account: Account;
}