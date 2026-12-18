import {
  Entity,
  PrimaryColumn,
  Column,
  OneToOne,
  JoinColumn,
} from 'typeorm';

import { Account } from './account.entity';

@Entity('support_employees')
export class SupportEmployee {
  @PrimaryColumn({ type: 'bigint' })
  id: string;

  @Column({
    type: 'varchar',
    length: 100,
  })
  department: string;

  @OneToOne(() => Account)
  @JoinColumn({ name: 'id', referencedColumnName: 'id' })
  account: Account;
}