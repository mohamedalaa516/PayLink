import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
} from 'typeorm';

import { Biller } from './biller.entity';
import { Account } from './account.entity';

@Entity('promotions')
export class Promotion {
  @PrimaryGeneratedColumn('identity', { type: 'bigint' })
  id: string;

  @Column({
    type: 'bigint',
    name: 'biller_id',
  })
  billerId: string;

  @Column({
    type: 'timestamptz',
    name: 'start_at',
  })
  startAt: Date;

  @Column({
    type: 'timestamptz',
    name: 'end_at',
  })
  endAt: Date;

  @Column({
    type: 'boolean',
    name: 'zero_fee',
    default: true,
  })
  zeroFee: boolean;

  @Column({
    type: 'bigint',
    name: 'created_by',
    nullable: true,
  })
  createdBy: string | null;

  @Column({
    type: 'timestamptz',
    name: 'created_at',
    default: () => 'CURRENT_TIMESTAMP',
  })
  createdAt: Date;

  @ManyToOne(() => Biller)
  @JoinColumn({ name: 'biller_id' })
  biller: Biller;

  @ManyToOne(() => Account)
  @JoinColumn({ name: 'created_by' })
  creator: Account | null;
}