import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  Unique,
} from 'typeorm';

import { ReconciliationJob } from './reconciliation-job.entity';
import { Payment } from './payment.entity';

@Entity('settlement_records')
@Unique('uq_settlement_job_reference', ['jobId', 'billerReference'])
export class SettlementRecord {
  @PrimaryGeneratedColumn('identity', { type: 'bigint' })
  id: string;

  @Column({
    type: 'bigint',
    name: 'job_id',
  })
  jobId: string;

  @Column({
    type: 'bigint',
    name: 'payment_id',
    nullable: true,
  })
  paymentId: string | null;

  @Column({
    type: 'varchar',
    length: 100,
    name: 'biller_reference',
  })
  billerReference: string;

  @Column({
    type: 'decimal',
    precision: 19,
    scale: 4,
  })
  amount: string;

  @Column({
    type: 'varchar',
    length: 20,
    default: 'PENDING',
  })
  status: 'PENDING' | 'MATCHED' | 'MISMATCHED' | 'UNMATCHED';

  @Column({
    type: 'timestamptz',
    name: 'recorded_at',
    default: () => 'CURRENT_TIMESTAMP',
  })
  recordedAt: Date;

  @ManyToOne(() => ReconciliationJob, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'job_id' })
  job: ReconciliationJob;

  @ManyToOne(() => Payment)
  @JoinColumn({ name: 'payment_id' })
  payment: Payment | null;
}