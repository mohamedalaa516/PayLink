import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
    BILLER_CATALOG_VALIDATOR,
    FEE_CALCULATOR,
    PAYMENT_FINANCIAL_RECORDER,
    PAYMENT_RUNTIME_RULES,
} from '../payments/interfaces/payment-dependencies.interfaces';
import { AdminApiKeyGuard } from './admin-api-key.guard';
import {
    AdminAuditEntity,
    BillerEntity,
    BillerServiceEntity,
    PaymentFinancialRecordEntity,
    RuntimeConfigurationEntity,
} from './admin.entities';
import { AdminController, BillerCatalogController } from './admin.controller';
import { AdminService, PaymentFinancialRecorder, RuntimeFeeCalculator } from './admin.service';

@Module({
    imports: [
        TypeOrmModule.forFeature([
            BillerEntity,
            BillerServiceEntity,
            RuntimeConfigurationEntity,
            AdminAuditEntity,
            PaymentFinancialRecordEntity,
        ]),
    ],
    controllers: [AdminController, BillerCatalogController],
    providers: [
        AdminService,
        AdminApiKeyGuard,
        RuntimeFeeCalculator,
        PaymentFinancialRecorder,
        { provide: FEE_CALCULATOR, useExisting: RuntimeFeeCalculator },
        { provide: BILLER_CATALOG_VALIDATOR, useExisting: AdminService },
        { provide: PAYMENT_FINANCIAL_RECORDER, useExisting: PaymentFinancialRecorder },
        { provide: PAYMENT_RUNTIME_RULES, useExisting: AdminService },
    ],
    exports: [
        AdminService,
        FEE_CALCULATOR,
        BILLER_CATALOG_VALIDATOR,
        PAYMENT_FINANCIAL_RECORDER,
        PAYMENT_RUNTIME_RULES,
    ],
})
export class AdminModule { }