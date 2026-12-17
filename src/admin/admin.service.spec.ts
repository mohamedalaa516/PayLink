import { BadRequestException, ConflictException } from '@nestjs/common';
import type { DataSource, Repository } from 'typeorm';
import {
    AdminService,
    RuntimeFeeCalculator,
} from './admin.service';
import {
    AdminAuditEntity,
    BillerEntity,
    BillerServiceEntity,
    PaymentFinancialRecordEntity,
    RuntimeConfigurationEntity,
} from './admin.entities';

describe('AdminService runtime configuration', () => {
    let service: AdminService;

    beforeEach(() => {
        service = new AdminService(
            {} as Repository<BillerEntity>,
            {} as Repository<BillerServiceEntity>,
            {} as Repository<RuntimeConfigurationEntity>,
            {} as Repository<PaymentFinancialRecordEntity>,
            {} as DataSource,
        );
    });

    it('rejects a negative fee without touching persistence', async () => {
        await expect(
            service.updateConfiguration(
                'fees',
                { ELECTRICITY: { type: 'FIXED', value: '-1.00' } },
                'admin-1',
                'negative fee test',
            ),
        ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects inverted single-payment bounds', async () => {
        await expect(
            service.updateConfiguration(
                'limits',
                { basic: { dailyLimit: '5000', minPayment: '500', maxPayment: '100' } },
                'admin-1',
                'invalid bounds test',
            ),
        ).rejects.toThrow('basic.minPayment must not exceed maxPayment');
    });

    it('rejects a promotion window that ends before it starts', async () => {
        await expect(
            service.updateConfiguration(
                'promotions',
                {
                    SUMMER: {
                        startAt: '2026-08-02T00:00:00Z',
                        endAt: '2026-08-01T00:00:00Z',
                        value: '1.00',
                    },
                },
                'admin-1',
                'invalid promotion test',
            ),
        ).rejects.toThrow('must have a valid window');
    });

    it('uses the latest persisted fee rule for each calculation', async () => {
        let activeFee = '2.50';
        const configReader = {
            getConfiguration: jest.fn(async () => ({
                ELECTRICITY: { type: 'FIXED', value: activeFee },
            })),
        } as unknown as AdminService;
        const calculator = new RuntimeFeeCalculator(configReader);

        expect(
            await calculator.calculate({ billerCategory: 'ELECTRICITY', billAmount: 350 }),
        ).toEqual({ feeAmount: 2.5, totalAmount: 352.5 });

        activeFee = '3.00';
        expect(
            await calculator.calculate({ billerCategory: 'ELECTRICITY', billAmount: 350 }),
        ).toEqual({ feeAmount: 3, totalAmount: 353 });
    });
});

describe('AdminService catalog administration', () => {
    it('lists inactive billers and services for admin management', async () => {
        const catalog = [
            {
                id: 'biller-1',
                code: 'AQUACO',
                name: 'AquaCo',
                active: false,
                services: [{ id: 'service-1', code: 'WATER', active: false }],
            },
        ];
        const billers = {
            find: jest.fn().mockResolvedValue(catalog),
        } as unknown as Repository<BillerEntity>;
        const service = new AdminService(
            billers,
            {} as Repository<BillerServiceEntity>,
            {} as Repository<RuntimeConfigurationEntity>,
            {} as Repository<PaymentFinancialRecordEntity>,
            {} as DataSource,
        );

        await expect(service.listAdminCatalog()).resolves.toBe(catalog);
        expect(billers.find).toHaveBeenCalledWith({
            relations: { services: true },
            order: { name: 'ASC', services: { name: 'ASC' } },
        });
    });

    it('maps duplicate catalog codes to a conflict response', async () => {
        const duplicateCodeError = Object.assign(new Error('duplicate'), { code: '23505' });
        const billers = {
            findOne: jest.fn().mockResolvedValue({
                id: 'biller-1',
                code: 'AQUACO',
                name: 'AquaCo',
                active: true,
            }),
        } as unknown as Repository<BillerEntity>;
        const manager = { save: jest.fn().mockRejectedValue(duplicateCodeError) };
        const dataSource = {
            transaction: jest.fn((work: (manager: typeof manager) => unknown) => work(manager)),
        } as unknown as DataSource;
        const service = new AdminService(
            billers,
            {} as Repository<BillerServiceEntity>,
            {} as Repository<RuntimeConfigurationEntity>,
            {} as Repository<PaymentFinancialRecordEntity>,
            dataSource,
        );

        await expect(
            service.updateBiller('biller-1', { code: 'ELECTROCO', reason: 'duplicate test' }, 'admin-1'),
        ).rejects.toBeInstanceOf(ConflictException);
    });
});

describe('AdminService daily report', () => {
    it('returns financial totals and failures grouped by biller for a Cairo day', async () => {
        const totalsQuery = {
            select: jest.fn().mockReturnThis(),
            addSelect: jest.fn().mockReturnThis(),
            where: jest.fn().mockReturnThis(),
            andWhere: jest.fn().mockReturnThis(),
            getRawOne: jest.fn().mockResolvedValue({
                completedCount: '120',
                principalTotal: '42000.00',
                feeTotal: '310.50',
                commissionTotal: '48.00',
            }),
        };
        const failuresQuery = {
            select: jest.fn().mockReturnThis(),
            addSelect: jest.fn().mockReturnThis(),
            where: jest.fn().mockReturnThis(),
            andWhere: jest.fn().mockReturnThis(),
            groupBy: jest.fn().mockReturnThis(),
            orderBy: jest.fn().mockReturnThis(),
            getRawMany: jest.fn().mockResolvedValue([
                { billerCode: 'AQUACO', failureCount: '7' },
                { billerCode: 'ELECTROCO', failureCount: '3' },
            ]),
        };
        const financialRecords = {
            createQueryBuilder: jest.fn()
                .mockReturnValueOnce(totalsQuery)
                .mockReturnValueOnce(failuresQuery),
        } as unknown as Repository<PaymentFinancialRecordEntity>;
        const billers = {
            find: jest.fn().mockResolvedValue([{ code: 'ELECTROCO' }, { code: 'AQUACO' }]),
        } as unknown as Repository<BillerEntity>;
        const service = new AdminService(
            billers,
            {} as Repository<BillerServiceEntity>,
            {} as Repository<RuntimeConfigurationEntity>,
            financialRecords,
            {} as DataSource,
        );

        await expect(service.getDailyTotals('2026-11-23')).resolves.toEqual({
            date: '2026-11-23',
            timezone: 'Africa/Cairo',
            completedPayments: 120,
            principalTotal: '42000.00',
            feesEarned: '310.50',
            commissionsPaid: '48.00',
            failuresByBiller: { ELECTROCO: 3, AQUACO: 7 },
        });
        expect(totalsQuery.andWhere).toHaveBeenCalledWith(
            'payment.completed_at >= :start AND payment.completed_at < :end',
            expect.objectContaining({ start: expect.any(Date), end: expect.any(Date) }),
        );
    });
});

describe('AdminService configuration audit', () => {
    it('writes the config and audit entry in the same transaction', async () => {
        const savedConfig = { key: 'fees', value: { ELECTRICITY: { type: 'FIXED', value: '3.00' } } };
        const repository = {
            findOne: jest.fn().mockResolvedValue(null),
            create: jest.fn((value) => value),
            insert: jest.fn().mockResolvedValue(savedConfig),
        };
        const manager = {
            getRepository: jest.fn().mockReturnValue(repository),
            save: jest.fn().mockResolvedValue(undefined),
        };
        const dataSource = {
            transaction: jest.fn((work: (manager: typeof manager) => unknown) => work(manager)),
        } as unknown as DataSource;
        const service = new AdminService(
            {} as Repository<BillerEntity>,
            {} as Repository<BillerServiceEntity>,
            {} as Repository<RuntimeConfigurationEntity>,
            {} as Repository<PaymentFinancialRecordEntity>,
            dataSource,
        );

        const result = await service.updateConfiguration(
            'fees',
            { ELECTRICITY: { type: 'FIXED', value: '3.00' } },
            'admin-1',
            'approved fee update',
        );

        expect(result).toEqual(savedConfig.value);
        expect(dataSource.transaction).toHaveBeenCalledTimes(1);
        expect(manager.save).toHaveBeenCalledWith(
            AdminAuditEntity,
            expect.objectContaining({
                actorId: 'admin-1',
                action: 'CONFIGURATION_UPDATED',
                reason: 'approved fee update',
            }),
        );
    });
});