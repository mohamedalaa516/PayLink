import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
} from 'typeorm';

import { BillerService } from './biller-service.entity';

@Entity('fee_rules')
export class FeeRule {
  @PrimaryGeneratedColumn('identity', { type: 'bigint' })
  id: string;

  @Column({
    type: 'bigint',
    name: 'service_id',
  })
  serviceId: string;

  @Column({
    type: 'varchar',
    length: 30,
    name: 'fee_type',
  })
  feeType: string;

  @Column({
    type: 'decimal',
    precision: 19,
    scale: 4,
    name: 'fee_value',
    nullable: true,
  })
  feeValue: string | null;

  @Column({
    type: 'decimal',
    precision: 19,
    scale: 4,
    name: 'min_fee',
    nullable: true,
  })
  minFee: string | null;

  @Column({
    type: 'boolean',
    name: 'is_active',
    default: true,
  })
  isActive: boolean;

  @ManyToOne(() => BillerService)
  @JoinColumn({ name: 'service_id' })
  service: BillerService;
}