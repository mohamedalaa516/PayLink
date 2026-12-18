import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
} from 'typeorm';

@Entity('fraud_rules')
export class FraudRule {
  @PrimaryGeneratedColumn('identity', { type: 'bigint' })
  id: string;

  @Column({
    type: 'varchar',
    length: 100,
    unique: true,
  })
  name: string;

  @Column({
    type: 'varchar',
    length: 50,
    name: 'rule_type',
  })
  ruleType: string;

  @Column({
    type: 'integer',
  })
  threshold: number;

  @Column({
    type: 'integer',
    name: 'window_seconds',
    nullable: true,
  })
  windowSeconds: number | null;

  @Column({
    type: 'boolean',
    name: 'is_active',
    default: true,
  })
  isActive: boolean;

  @Column({
    type: 'timestamptz',
    name: 'created_at',
    default: () => 'CURRENT_TIMESTAMP',
  })
  createdAt: Date;
}