import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
} from 'typeorm';

import { Account } from './account.entity';

@Entity('audit_logs')
export class AuditLog {
  @PrimaryGeneratedColumn('identity', { type: 'bigint' })
  id: string;

  @Column({
    type: 'bigint',
    name: 'actor_id',
    nullable: true,
  })
  actorId: string | null;

  @Column({
    type: 'varchar',
    length: 30,
    name: 'actor_role',
  })
  actorRole: string;

  @Column({
    type: 'varchar',
    length: 100,
  })
  action: string;

  @Column({
    type: 'varchar',
    length: 50,
    name: 'entity_type',
  })
  entityType: string;

  @Column({
    type: 'bigint',
    name: 'entity_id',
    nullable: true,
  })
  entityId: string | null;

  @Column({
    type: 'decimal',
    precision: 19,
    scale: 4,
    nullable: true,
  })
  amount: string | null;

  @Column({
    type: 'text',
  })
  reason: string;

  @Column({
    type: 'timestamptz',
    name: 'created_at',
    default: () => 'CURRENT_TIMESTAMP',
  })
  createdAt: Date;

  @ManyToOne(() => Account)
  @JoinColumn({ name: 'actor_id' })
  actor: Account | null;
}