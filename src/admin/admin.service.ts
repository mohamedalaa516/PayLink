import {
    BadRequestException,
    ConflictException,
    Injectable,
    NotFoundException,
    OnModuleInit,
    ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import type {
    FeeCalculationInput,
    FeeCalculationResult,
    IFeeCalculator,
    IPaymentRuntimeRules,
    PaymentEntity,
} from '../payments/interfaces/payment-dependencies.interfaces';
import {
    AdminAuditEntity,
    BillerEntity,
    BillerServiceEntity,
    PaymentFinancialRecordEntity,
    RuntimeConfigurationEntity,
} from './admin.entities';
import {
    feeStrategies,
    moneyToCents,
    roundHalfUp,
    type FeeRule,
    type FeeStrategyType,
} from '../payments/fees/fee-strategies';

const CONFIG_KEYS = ['fees', 'limits', 'promotions'] as const;
type ConfigurationKey = (typeof CONFIG_KEYS)[number];

@Injectable()
export class AdminService implements OnModuleInit, IPaymentRuntimeRules {
    constructor(
        @InjectRepository(BillerEntity)
        private readonly billers: Repository<BillerEntity>,
        @InjectRepository(BillerServiceEntity)
        private readonly services: Repository<BillerServiceEntity>,
        @InjectRepository(RuntimeConfigurationEntity)
        private readonly configurations: Repository<RuntimeConfigurationEntity>,
        @InjectRepository(PaymentFinancialRecordEntity)
        private readonly financialRecords: Repository<PaymentFinancialRecordEntity>,
        private readonly dataSource: DataSource,
    ) { }

    async onModuleInit(): Promise<void> {
        await this.seedDefaultConfiguration();
    }

    listActiveCatalog(): Promise<BillerEntity[]> {
        return this.billers.find({
            where: { active: true, services: { active: true } },
            relations: { services: true },
            order: { name: 'ASC', services: { name: 'ASC' } },
        });
    }

    listAdminCatalog(): Promise<BillerEntity[]> {
        return this.billers.find({
            relations: { services: true },
            order: { name: 'ASC', services: { name: 'ASC' } },
        });
    }

    async createBiller(input: Record<string, unknown>, actorId: string) {
        const code = requiredString(input.code, 'code', 60).toUpperCase();
        const name = requiredString(input.name, 'name', 120);
        const reason = requiredString(input.reason, 'reason', 500);
        const biller = this.billers.create({ code, name, active: input.active !== false });

        try {
            return await this.dataSource.transaction(async (manager) => {
                const saved = await manager.save(biller);
                await manager.save(AdminAuditEntity, {
                    actorId,
                    action: 'BILLER_CREATED',
                    entityType: 'biller',
                    entityId: saved.id,
                    before: null,
                    after: { code: saved.code, name: saved.name, active: saved.active },
                    reason,
                });
                return saved;
            });
        } catch (error) {
            if (isUniqueViolation(error)) {
                throw new ConflictException(`Biller ${code} already exists`);
            }
            throw error;
        }
    }

    async updateBiller(id: string, input: Record<string, unknown>, actorId: string) {
        const biller = await this.billers.findOne({ where: { id } });
        if (!biller) throw new NotFoundException('Biller not found');
        const before = { code: biller.code, name: biller.name, active: biller.active };
        if (input.code !== undefined) biller.code = requiredString(input.code, 'code', 60).toUpperCase();
        if (input.name !== undefined) biller.name = requiredString(input.name, 'name', 120);
        if (input.active !== undefined) biller.active = requiredBoolean(input.active, 'active');
        const reason = requiredString(input.reason, 'reason', 500);
        return this.saveAudited(biller, actorId, 'BILLER_UPDATED', 'biller', before, reason);
    }

    async disableBiller(id: string, reasonValue: unknown, actorId: string) {
        const biller = await this.billers.findOne({ where: { id } });
        if (!biller) throw new NotFoundException('Biller not found');
        const before = { active: biller.active };
        biller.active = false;
        return this.saveAudited(
            biller,
            actorId,
            'BILLER_DISABLED',
            'biller',
            before,
            requiredString(reasonValue, 'reason', 500),
        );
    }

    async createService(billerId: string, input: Record<string, unknown>, actorId: string) {
        const biller = await this.billers.findOne({ where: { id: billerId } });
        if (!biller) throw new NotFoundException('Biller not found');
        const service = this.services.create({
            biller,
            code: requiredString(input.code, 'code', 60).toUpperCase(),
            name: requiredString(input.name, 'name', 120),
            serviceType: requiredString(input.serviceType, 'serviceType', 60),
            requiredInputs: requiredStringArray(input.requiredInputs, 'requiredInputs'),
            minAmount: amount(input.minAmount, 'minAmount'),
            maxAmount: amount(input.maxAmount, 'maxAmount'),
            active: input.active !== false,
        });
        validateBounds(service.minAmount, service.maxAmount);
        return this.saveAudited(
            service,
            actorId,
            'SERVICE_CREATED',
            'service',
            null,
            requiredString(input.reason, 'reason', 500),
        );
    }

    async updateService(id: string, input: Record<string, unknown>, actorId: string) {
        const service = await this.services.findOne({ where: { id }, relations: { biller: true } });
        if (!service) throw new NotFoundException('Service not found');
        const before = serviceSnapshot(service);
        if (input.code !== undefined) service.code = requiredString(input.code, 'code', 60).toUpperCase();
        if (input.name !== undefined) service.name = requiredString(input.name, 'name', 120);
        if (input.serviceType !== undefined) service.serviceType = requiredString(input.serviceType, 'serviceType', 60);
        if (input.requiredInputs !== undefined) service.requiredInputs = requiredStringArray(input.requiredInputs, 'requiredInputs');
        if (input.minAmount !== undefined) service.minAmount = amount(input.minAmount, 'minAmount');
        if (input.maxAmount !== undefined) service.maxAmount = amount(input.maxAmount, 'maxAmount');
        if (input.active !== undefined) service.active = requiredBoolean(input.active, 'active');
        validateBounds(service.minAmount, service.maxAmount);
        return this.saveAudited(
            service,
            actorId,
            'SERVICE_UPDATED',
            'service',
            before,
            requiredString(input.reason, 'reason', 500),
        );
    }

    async disableService(id: string, reasonValue: unknown, actorId: string) {
        const service = await this.services.findOne({ where: { id }, relations: { biller: true } });
        if (!service) throw new NotFoundException('Service not found');
        const before = { active: service.active };
        service.active = false;
        return this.saveAudited(
            service,
            actorId,
            'SERVICE_DISABLED',
            'service',
            before,
            requiredString(reasonValue, 'reason', 500),
        );
    }

    async getConfiguration(key: string) {
        const validKey = configurationKey(key);
        const record = await this.configurations.findOne({ where: { key: validKey } });
        return record?.value ?? {};
    }

    async updateConfiguration(
        key: string,
        value: unknown,
        actorId: string,
        reasonValue: unknown,
    ) {
        const validKey = configurationKey(key);
        const validated = validateConfiguration(validKey, value);
        const reason = requiredString(reasonValue, 'reason', 500);
        return this.dataSource.transaction(async (manager) => {
            const repository = manager.getRepository(RuntimeConfigurationEntity);
            const record = await repository.findOne({ where: { key: validKey } });
            const before = record?.value ?? null;
            if (record) {
                const update = await repository.update(record.id, {
                    value: validated as never,
                    updatedBy: actorId,
                });
                if (!update.affected) throw new NotFoundException('Configuration not found');
            } else {
                await repository.insert({
                    key: validKey,
                    value: validated as never,
                    updatedBy: actorId,
                });
            }
            await manager.save(AdminAuditEntity, {
                actorId,
                action: 'CONFIGURATION_UPDATED',
                entityType: 'configuration',
                entityId: validKey,
                before,
                after: validated,
                reason,
            });
            return validated;
        });
    }

    async assertServiceAvailable(code: string): Promise<void> {
        const service = await this.services.findOne({
            where: [
                { code, active: true, biller: { active: true } },
                { biller: { code, active: true }, active: true },
            ],
            relations: { biller: true },
        });
        if (!service) throw new ServiceUnavailableException('Biller service is unavailable');
    }

    async getPaymentRules(
        code: string,
        verificationTier: 'basic' | 'verified' | 'agent',
    ): Promise<{ dailyLimit: string; minPayment: string; maxPayment: string }> {
        const service = await this.services.findOne({
            where: [
                { code, active: true, biller: { active: true } },
                { biller: { code, active: true }, active: true },
            ],
            relations: { biller: true },
        });
        if (!service) throw new ServiceUnavailableException('Biller service is unavailable');

        const configuredLimits = await this.getConfiguration('limits') as Record<
            string,
            { dailyLimit: string; minPayment: string; maxPayment: string }
        >;
        const tierLimits = configuredLimits[verificationTier];
        if (!tierLimits) throw new BadRequestException('Payment limits are not configured for this account tier');
        const minimum = Math.max(Number(service.minAmount), Number(tierLimits.minPayment));
        const maximum = Math.min(Number(service.maxAmount), Number(tierLimits.maxPayment));
        if (minimum > maximum) throw new BadRequestException('Configured payment bounds do not overlap');
        return {
            dailyLimit: tierLimits.dailyLimit,
            minPayment: minimum.toFixed(2),
            maxPayment: maximum.toFixed(2),
        };
    }

    async getDailyTotals(date: string) {
        const { start, end } = cairoDayBounds(date);
        const rows = await this.financialRecords
            .createQueryBuilder('payment')
            .select('COUNT(*)', 'completedCount')
            .addSelect('COALESCE(SUM(payment.principal_amount), 0)', 'principalTotal')
            .addSelect('COALESCE(SUM(payment.fee_amount), 0)', 'feeTotal')
            .addSelect('COALESCE(SUM(payment.commission_amount), 0)', 'commissionTotal')
            .where("payment.status = 'COMPLETED'")
            .andWhere('payment.completed_at >= :start AND payment.completed_at < :end', { start, end })
            .getRawOne<Record<string, string | null>>();

        const failures = await this.financialRecords
            .createQueryBuilder('payment')
            .select('payment.biller_code', 'billerCode')
            .addSelect('COUNT(*)', 'failureCount')
            .where('payment.created_at >= :start AND payment.created_at < :end', { start, end })
            .andWhere("payment.status IN ('REJECTED', 'FAILED', 'REFUNDED')")
            .groupBy('payment.biller_code')
            .orderBy('payment.biller_code', 'ASC')
            .getRawMany<{ billerCode: string; failureCount: string }>();
        const billerCodes = await this.billers.find({ select: { code: true } });
        const failuresByBiller = Object.fromEntries(
            billerCodes.map((biller) => [biller.code, 0]),
        );
        for (const row of failures) failuresByBiller[row.billerCode] = Number(row.failureCount);

        return {
            date,
            timezone: 'Africa/Cairo',
            completedPayments: Number(rows?.completedCount ?? 0),
            principalTotal: formatMoney(rows?.principalTotal),
            feesEarned: formatMoney(rows?.feeTotal),
            commissionsPaid: formatMoney(rows?.commissionTotal),
            failuresByBiller,
        };
    }

    private async saveAudited<T extends BillerEntity | BillerServiceEntity>(
        entity: T,
        actorId: string,
        action: string,
        entityType: string,
        before: Record<string, unknown> | null,
        reason: string,
    ): Promise<T> {
        try {
            return await this.dataSource.transaction(async (manager) => {
                const saved = await manager.save(entity);
                const entityId = saved.id;
                await manager.save(AdminAuditEntity, {
                    actorId,
                    action,
                    entityType,
                    entityId,
                    before,
                    after: entityType === 'service' ? serviceSnapshot(saved as BillerServiceEntity) : billerSnapshot(saved as BillerEntity),
                    reason,
                });
                return saved;
            });
        } catch (error) {
            if (isUniqueViolation(error)) {
                throw new ConflictException(`A ${entityType} with this code already exists`);
            }
            throw error;
        }
    }

    private async seedDefaultConfiguration(): Promise<void> {
        const defaults: Record<ConfigurationKey, Record<string, unknown>> = {
            fees: {
                ELECTRICITY: { type: 'FIXED', value: '2.50' },
                WATER: { type: 'FIXED', value: '2.50' },
                MOBILE: { type: 'PERCENTAGE', value: '1.50', minimum: '1.00' },
                INTERNET: {
                    type: 'TIERED',
                    threshold: '200.00',
                    lowerFee: '2.00',
                    aboveFee: '4.00',
                },
            },
            limits: {
                basic: { dailyLimit: '5000.00', minPayment: '5.00', maxPayment: '10000.00' },
                verified: { dailyLimit: '30000.00', minPayment: '5.00', maxPayment: '10000.00' },
                agent: { dailyLimit: '30000.00', minPayment: '5.00', maxPayment: '10000.00' },
            },
            promotions: {},
        };
        for (const key of CONFIG_KEYS) {
            await this.configurations
                .createQueryBuilder()
                .insert()
                .values({
                    key,
                    value: () => `'${JSON.stringify(defaults[key])}'::jsonb`,
                    updatedBy: 'system',
                })
                .orIgnore()
                .execute();
        }
    }
}

@Injectable()
export class RuntimeFeeCalculator implements IFeeCalculator {
    constructor(private readonly adminService: AdminService) { }

    async calculate(input: FeeCalculationInput): Promise<FeeCalculationResult> {
        const fees = await this.adminService.getConfiguration('fees') as Record<string, FeeRule>;
        const promotions = await this.adminService.getConfiguration('promotions') as Record<
            string,
            FeeRule & {
                startAt?: string;
                endAt?: string;
                billerCode?: string;
                discountType?: string;
            }
        >;
        const principalCents = moneyToCents(input.billAmount);
        const zeroFeePromotion = input.billerCode
            ? Object.values(promotions).find((promotion) =>
                promotion.type === 'ZERO_FEE' &&
                promotion.billerCode === input.billerCode &&
                isWithinWindow(promotion, Date.now()),
            )
            : undefined;
        const rule = fees[input.billerCategory];
        const strategyType: FeeStrategyType | undefined = zeroFeePromotion
            ? 'ZERO_FEE'
            : rule?.type;
        const strategy = strategyType ? feeStrategies[strategyType] : feeStrategies.ZERO_FEE;
        let feeCents = strategy.calculate(principalCents, rule ?? {});

        if (!zeroFeePromotion && input.promoCode) {
            const promotion = promotions[input.promoCode];
            if (promotion && isWithinWindow(promotion, Date.now())) {
                const discountCents = promotion.discountType === 'PERCENTAGE'
                    ? roundHalfUp(
                        feeCents * moneyToCents(promotion.value),
                        10_000n,
                    )
                    : moneyToCents(promotion.value);
                feeCents = feeCents > discountCents ? feeCents - discountCents : 0n;
            }
        }

        return {
            feeAmount: Number(feeCents) / 100,
            totalAmount: Number(principalCents + feeCents) / 100,
        };
    }
}

@Injectable()
export class PaymentFinancialRecorder {
    constructor(
        @InjectRepository(PaymentFinancialRecordEntity)
        private readonly records: Repository<PaymentFinancialRecordEntity>,
    ) { }

    async record(payment: PaymentEntity): Promise<void> {
        await this.records.upsert({
            paymentId: payment.id,
            billerCode: payment.billerCode,
            status: payment.status,
            principalAmount: payment.billAmount.toFixed(2),
            feeAmount: payment.feeAmount.toFixed(2),
            commissionAmount: (payment.commissionAmount ?? 0).toFixed(2),
            completedAt: payment.status === 'COMPLETED' ? new Date() : null,
        }, ['paymentId']);
    }
}

function requiredString(value: unknown, field: string, maxLength: number): string {
    if (typeof value !== 'string' || value.trim().length === 0 || value.length > maxLength) {
        throw new BadRequestException(`${field} must be a non-empty string of at most ${maxLength} characters`);
    }
    return value.trim();
}

function formatMoney(value: string | null | undefined): string {
    const [whole = '0', fraction = ''] = (value ?? '0').split('.');
    return `${BigInt(whole).toString()}.${fraction.slice(0, 2).padEnd(2, '0')}`;
}

function requiredBoolean(value: unknown, field: string): boolean {
    if (typeof value !== 'boolean') throw new BadRequestException(`${field} must be a boolean`);
    return value;
}

function requiredStringArray(value: unknown, field: string): string[] {
    if (!Array.isArray(value) || value.some((entry) => typeof entry !== 'string' || entry.trim() === '')) {
        throw new BadRequestException(`${field} must be an array of non-empty strings`);
    }
    return value.map((entry: string) => entry.trim());
}

function amount(value: unknown, field: string): string {
    if (typeof value !== 'string' && typeof value !== 'number') {
        throw new BadRequestException(`${field} must be a non-negative decimal amount`);
    }
    const parsed = String(value);
    if (!/^\d{1,10}(\.\d{1,2})?$/.test(parsed)) {
        throw new BadRequestException(`${field} must be a non-negative amount with at most 2 decimal places`);
    }
    return Number(parsed).toFixed(2);
}

function validateBounds(minimum: string, maximum: string): void {
    if (Number(minimum) > Number(maximum)) {
        throw new BadRequestException('minAmount must not exceed maxAmount');
    }
}

function configurationKey(value: string): ConfigurationKey {
    if (!CONFIG_KEYS.includes(value as ConfigurationKey)) {
        throw new BadRequestException(`Configuration key must be one of: ${CONFIG_KEYS.join(', ')}`);
    }
    return value as ConfigurationKey;
}

function validateConfiguration(key: ConfigurationKey, value: unknown): Record<string, unknown> {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        throw new BadRequestException('Configuration value must be an object');
    }
    const config = value as Record<string, unknown>;
    if (key === 'fees') {
        for (const [serviceCode, ruleValue] of Object.entries(config)) {
            if (!/^[A-Z0-9_-]{1,60}$/.test(serviceCode) || typeof ruleValue !== 'object' || ruleValue === null) {
                throw new BadRequestException('Each fee must be an object keyed by service code');
            }
            const rule = ruleValue as Record<string, unknown>;
            if (rule.type === 'FIXED') {
                rule.value = amount(rule.value, `${serviceCode}.value`);
            } else if (rule.type === 'PERCENTAGE') {
                rule.value = amount(rule.value, `${serviceCode}.value`);
                if (rule.minimum !== undefined) {
                    rule.minimum = amount(rule.minimum, `${serviceCode}.minimum`);
                }
            } else if (rule.type === 'TIERED') {
                rule.threshold = amount(rule.threshold, `${serviceCode}.threshold`);
                rule.lowerFee = amount(rule.lowerFee, `${serviceCode}.lowerFee`);
                rule.aboveFee = amount(rule.aboveFee, `${serviceCode}.aboveFee`);
            } else {
                throw new BadRequestException(`Fee ${serviceCode} type must be FIXED, PERCENTAGE, or TIERED`);
            }
        }
    }
    if (key === 'limits') {
        for (const [tier, limitValue] of Object.entries(config)) {
            if (typeof limitValue !== 'object' || limitValue === null) {
                throw new BadRequestException(`Limit ${tier} must be an object`);
            }
            const limits = limitValue as Record<string, unknown>;
            for (const field of ['dailyLimit', 'minPayment', 'maxPayment']) {
                limits[field] = amount(limits[field], `${tier}.${field}`);
            }
            if (Number(limits.minPayment) > Number(limits.maxPayment)) {
                throw new BadRequestException(`${tier}.minPayment must not exceed maxPayment`);
            }
        }
    }
    if (key === 'promotions') {
        for (const [code, promotionValue] of Object.entries(config)) {
            if (typeof promotionValue !== 'object' || promotionValue === null) {
                throw new BadRequestException(`Promotion ${code} must be an object`);
            }
            const promotion = promotionValue as Record<string, unknown>;
            if (typeof promotion.startAt !== 'string' || typeof promotion.endAt !== 'string') {
                throw new BadRequestException(`Promotion ${code} requires startAt and endAt timestamps`);
            }
            validatePromotionWindow(code, promotion.startAt, promotion.endAt);
            if (promotion.type !== undefined && promotion.type !== 'ZERO_FEE') {
                throw new BadRequestException(`Promotion ${code} type must be ZERO_FEE`);
            }
            if (promotion.type === 'ZERO_FEE') {
                if (typeof promotion.billerCode !== 'string' || !/^[A-Z0-9_-]{1,60}$/.test(promotion.billerCode)) {
                    throw new BadRequestException(`Promotion ${code} requires an uppercase billerCode`);
                }
                continue;
            }
            if (promotion.discountType !== undefined && promotion.discountType !== 'FIXED' && promotion.discountType !== 'PERCENTAGE') {
                throw new BadRequestException(`Promotion ${code} discountType must be FIXED or PERCENTAGE`);
            }
            promotion.value = amount(promotion.value, `${code}.value`);
        }
    }
    return config;
}

function cairoDayBounds(dateValue: string): { start: Date; end: Date } {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateValue)) throw new BadRequestException('date must use YYYY-MM-DD format');
    const [year, month, day] = dateValue.split('-').map(Number);
    const nextDate = new Date(Date.UTC(year, month - 1, day + 1));
    const start = cairoLocalMidnight(year, month - 1, day);
    const end = cairoLocalMidnight(
        nextDate.getUTCFullYear(),
        nextDate.getUTCMonth(),
        nextDate.getUTCDate(),
    );
    if (cairoDateKey(start) !== dateValue) throw new BadRequestException('date is invalid');
    return { start, end };
}

function isWithinWindow(
    promotion: { startAt?: string; endAt?: string },
    now: number,
): boolean {
    const start = Date.parse(promotion.startAt ?? '');
    const end = Date.parse(promotion.endAt ?? '');
    return Number.isFinite(start) && Number.isFinite(end) && now >= start && now <= end;
}

function validatePromotionWindow(code: string, startAt: string, endAt: string): void {
    const start = Date.parse(startAt);
    const end = Date.parse(endAt);
    if (
        !isCairoTimestamp(startAt, start) ||
        !isCairoTimestamp(endAt, end) ||
        !Number.isFinite(start) ||
        !Number.isFinite(end) ||
        end < start
    ) {
        throw new BadRequestException(`Promotion ${code} must have a valid window using Africa/Cairo timezone offsets`);
    }
}

function isCairoTimestamp(value: string, instant: number): boolean {
    const match = /(Z|([+-])(\d{2}):(\d{2}))$/i.exec(value);
    if (!match || !Number.isFinite(instant)) return false;
    const providedOffset = match[1].toUpperCase() === 'Z'
        ? 'GMT+00:00'
        : `GMT${match[2]}${match[3]}:${match[4]}`;
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Africa/Cairo',
        timeZoneName: 'longOffset',
    }).formatToParts(new Date(instant));
    return parts.find((part) => part.type === 'timeZoneName')?.value === providedOffset;
}

function cairoLocalMidnight(year: number, month: number, day: number): Date {
    const targetDate = `${year.toString().padStart(4, '0')}-${(month + 1).toString().padStart(2, '0')}-${day.toString().padStart(2, '0')}`;
    const targetUtc = Date.UTC(year, month, day);
    const offsetSamples = [-86_400_000, 0, 86_400_000].map((delta) =>
        cairoOffsetMs(new Date(targetUtc + delta)),
    );
    const candidates = [...new Set(offsetSamples)]
        .map((offset) => new Date(targetUtc - offset))
        .filter((candidate) => cairoDateKey(candidate) === targetDate)
        .sort((left, right) => left.getTime() - right.getTime());
    if (candidates.length > 0) return candidates[0];

    let timestamp = targetUtc;
    for (let attempt = 0; attempt < 4; attempt += 1) {
        timestamp = targetUtc - cairoOffsetMs(new Date(timestamp));
    }
    return new Date(timestamp);
}

function cairoDateKey(instant: Date): string {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Africa/Cairo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).formatToParts(instant);
    const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
    return `${part('year')}-${part('month')}-${part('day')}`;
}

function cairoOffsetMs(instant: Date): number {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Africa/Cairo',
        timeZoneName: 'longOffset',
    }).formatToParts(instant);
    const offset = parts.find((part) => part.type === 'timeZoneName')?.value ?? 'GMT+00:00';
    const match = /GMT([+-])(\d{2}):(\d{2})/.exec(offset);
    if (!match) return 0;
    const milliseconds = (Number(match[2]) * 60 + Number(match[3])) * 60_000;
    return match[1] === '+' ? milliseconds : -milliseconds;
}

function serviceSnapshot(service: BillerServiceEntity): Record<string, unknown> {
    return {
        billerId: service.biller?.id,
        code: service.code,
        name: service.name,
        serviceType: service.serviceType,
        requiredInputs: service.requiredInputs,
        minAmount: service.minAmount,
        maxAmount: service.maxAmount,
        active: service.active,
    };
}

function billerSnapshot(biller: BillerEntity): Record<string, unknown> {
    return { code: biller.code, name: biller.name, active: biller.active };
}

function isUniqueViolation(error: unknown): boolean {
    return typeof error === 'object' && error !== null && 'code' in error && error.code === '23505';
}