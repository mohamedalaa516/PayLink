import {
    Column,
    CreateDateColumn,
    Entity,
    Index,
    JoinColumn,
    ManyToOne,
    OneToMany,
    PrimaryGeneratedColumn,
    UpdateDateColumn,
} from 'typeorm';

@Entity('billers')
export class BillerEntity {
    @PrimaryGeneratedColumn('uuid')
    id!: string;

    @Index({ unique: true })
    @Column({ length: 60 })
    code!: string;

    @Column({ length: 120 })
    name!: string;

    @Column({ default: true })
    active!: boolean;

    @OneToMany(() => BillerServiceEntity, (service) => service.biller)
    services!: BillerServiceEntity[];

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt!: Date;

    @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
    updatedAt!: Date;
}

@Entity('biller_services')
@Index(['biller', 'code'], { unique: true })
export class BillerServiceEntity {
    @PrimaryGeneratedColumn('uuid')
    id!: string;

    @ManyToOne(() => BillerEntity, (biller) => biller.services, {
        onDelete: 'CASCADE',
    })
    @JoinColumn({ name: 'biller_id' })
    biller!: BillerEntity;

    @Column({ length: 60 })
    code!: string;

    @Column({ length: 120 })
    name!: string;

    @Column({ name: 'service_type', length: 60 })
    serviceType!: string;

    @Column({ name: 'required_inputs', type: 'jsonb', default: () => "'[]'::jsonb" })
    requiredInputs!: string[];

    @Column({ name: 'min_amount', type: 'numeric', precision: 12, scale: 2 })
    minAmount!: string;

    @Column({ name: 'max_amount', type: 'numeric', precision: 12, scale: 2 })
    maxAmount!: string;

    @Column({ default: true })
    active!: boolean;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt!: Date;

    @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
    updatedAt!: Date;
}

@Entity('runtime_configurations')
export class RuntimeConfigurationEntity {
    @PrimaryGeneratedColumn('uuid')
    id!: string;

    @Index({ unique: true })
    @Column({ length: 40 })
    key!: string;

    @Column({ type: 'jsonb' })
    value!: Record<string, unknown>;

    @Column({ name: 'updated_by', length: 120 })
    updatedBy!: string;

    @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
    updatedAt!: Date;
}

@Entity('admin_audit_logs')
export class AdminAuditEntity {
    @PrimaryGeneratedColumn('uuid')
    id!: string;

    @Column({ name: 'actor_id', length: 120 })
    actorId!: string;

    @Column({ length: 80 })
    action!: string;

    @Column({ name: 'entity_type', length: 80 })
    entityType!: string;

    @Column({ name: 'entity_id', length: 120 })
    entityId!: string;

    @Column({ type: 'jsonb', nullable: true })
    before!: Record<string, unknown> | null;

    @Column({ type: 'jsonb', nullable: true })
    after!: Record<string, unknown> | null;

    @Column({ length: 500 })
    reason!: string;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt!: Date;
}

@Entity('payment_financial_records')
@Index(['completedAt', 'billerCode'])
export class PaymentFinancialRecordEntity {
    @PrimaryGeneratedColumn('uuid')
    id!: string;

    @Index({ unique: true })
    @Column({ name: 'payment_id', length: 120 })
    paymentId!: string;

    @Column({ name: 'biller_code', length: 60 })
    billerCode!: string;

    @Column({ length: 30 })
    status!: string;

    @Column({ name: 'principal_amount', type: 'numeric', precision: 12, scale: 2 })
    principalAmount!: string;

    @Column({ name: 'fee_amount', type: 'numeric', precision: 12, scale: 2 })
    feeAmount!: string;

    @Column({ name: 'commission_amount', type: 'numeric', precision: 12, scale: 2 })
    commissionAmount!: string;

    @Column({ name: 'completed_at', type: 'timestamptz', nullable: true })
    completedAt!: Date | null;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt!: Date;
}