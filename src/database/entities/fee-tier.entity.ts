import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  Unique,
} from 'typeorm';

import { FeeRule } from './fee-rule.entity';

@Entity('fee_tiers')
@Unique('uq_fee_tiers_rule_min', ['feeRuleId', 'minAmount'])
export class FeeTier {
  @PrimaryGeneratedColumn('identity', { type: 'bigint' })
  id: string;

  @Column({
    type: 'bigint',
    name: 'fee_rule_id',
  })
  feeRuleId: string;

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
    nullable: true,
  })
  maxAmount: string | null;

  @Column({
    type: 'decimal',
    precision: 19,
    scale: 4,
    name: 'fee_amount',
  })
  feeAmount: string;

  @ManyToOne(() => FeeRule)
  @JoinColumn({ name: 'fee_rule_id' })
  feeRule: FeeRule;
}