import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  Unique,
} from 'typeorm';

import { Biller } from './biller.entity';

@Entity('biller_services')
@Unique('uq_biller_service_name', ['billerId', 'name'])
export class BillerService {
  @PrimaryGeneratedColumn('identity', { type: 'bigint' })
  id: string;

  @Column({
    type: 'bigint',
    name: 'biller_id',
  })
  billerId: string;

  @Column({
    type: 'varchar',
    length: 100,
  })
  name: string;

  @Column({
    type: 'varchar',
    length: 50,
  })
  category: string;

  @Column({
    type: 'decimal',
    precision: 19,
    scale: 4,
    name: 'min_amount',
  })
  minAmount: string;

  @Column({
    type: 'decimal',
    precision: 19,
    scale: 4,
    name: 'max_amount',
  })
  maxAmount: string;

  @Column({
    type: 'jsonb',
    name: 'required_fields',
    default: {},
  })
  requiredFields: Record<string, any>;

  @Column({
    type: 'boolean',
    name: 'is_active',
    default: true,
  })
  isActive: boolean;

  @ManyToOne(() => Biller)
  @JoinColumn({ name: 'biller_id' })
  biller: Biller;
}