import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
} from 'typeorm';

import { Biller } from './biller.entity';

@Entity('reconciliation_jobs')
export class ReconciliationJob {
  @PrimaryGeneratedColumn('identity', { type: 'bigint' })
  id: string;

  @Column({
    type: 'bigint',
    name: 'biller_id',
  })
  billerId: string;

  @Column({
    type: 'date',
    name: 'run_date',
  })
  runDate: string;

  @Column({
    type: 'varchar',
    length: 20,
    default: 'PENDING',
  })
  status: 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED';

  @Column({
    type: 'timestamptz',
    name: 'created_at',
    default: () => 'CURRENT_TIMESTAMP',
  })
  createdAt: Date;

  @ManyToOne(() => Biller)
  @JoinColumn({ name: 'biller_id' })
  biller: Biller;
}