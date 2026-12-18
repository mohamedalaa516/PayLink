import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  OneToOne,
  JoinColumn,
} from 'typeorm';

import { ReconciliationJob } from './reconciliation-job.entity';

@Entity('reconciliation_reports')
export class ReconciliationReport {
  @PrimaryGeneratedColumn('identity', { type: 'bigint' })
  id: string;

  @Column({
    type: 'bigint',
    name: 'job_id',
    unique: true,
  })
  jobId: string;

  @Column({
    type: 'jsonb',
    name: 'discrepancies_json',
    default: [],
  })
  discrepanciesJson: Record<string, any>[];

  @Column({
    type: 'timestamptz',
    name: 'created_at',
    default: () => 'CURRENT_TIMESTAMP',
  })
  createdAt: Date;

  @OneToOne(() => ReconciliationJob, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'job_id' })
  job: ReconciliationJob;
}