import {
  Entity,
  PrimaryColumn,
  Column,
  OneToOne,
  JoinColumn,
} from 'typeorm';

import { Account } from './account.entity';

@Entity('admins')
export class Admin {
  @PrimaryColumn({ type: 'bigint' })
  id: string;

  @Column({
    type: 'varchar',
    length: 30,
    name: 'admin_level',
  })
  adminLevel: string;

  @OneToOne(() => Account)
  @JoinColumn({ name: 'id', referencedColumnName: 'id' })
  account: Account;
}