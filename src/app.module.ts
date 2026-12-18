import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AccountsModule } from './accounts/accounts.module';
import { AdminReportingModule } from './admin-reporting/admin-reporting.module';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { BillerCatalogModule } from './biller-catalog/biller-catalog.module';
import { BillerIntegrationModule } from './billers/biller-integration.module';
import { FeesCommissionsModule } from './fees-commissions/fees-commissions.module';
import { FraudModule } from './fraud/fraud.module';
import { HealthModule } from './health/health.module';
import { NotificationReconciliationModule } from './notification&reconciliation/notification-reconciliation.module';
import { PaymentRuntimeModule } from './payments/payment-runtime.module';
import { PaymentsModule } from './payments/payments.module';
import { WalletModule } from './wallet/wallet.module';

@Module({
  imports: [
    TypeOrmModule.forRoot(
      process.env.DATABASE_URL
        ? {
            type: 'postgres',
            url: process.env.DATABASE_URL,
            entities: [__dirname + '/database/entities/*{.ts,.js}'],
            migrations: [__dirname + '/database/migrations/*{.ts,.js}'],
            migrationsTableName: 'migrations',
            synchronize: false,
            migrationsRun: false,
          }
        : {
            type: 'postgres',
            host: process.env.DB_HOST ?? 'localhost',
            port: Number(process.env.DB_PORT ?? 5432),
            username: process.env.DB_USERNAME ?? 'paylink',
            password: process.env.DB_PASSWORD ?? 'password',
            database: process.env.DB_DATABASE ?? 'paylink',
            entities: [__dirname + '/database/entities/*{.ts,.js}'],
            migrations: [__dirname + '/database/migrations/*{.ts,.js}'],
            migrationsTableName: 'migrations',
            synchronize: false,
            migrationsRun: false,
          },
    ),
    PaymentRuntimeModule,
    FeesCommissionsModule,
    NotificationReconciliationModule,
    BillerCatalogModule,
    BillerIntegrationModule,
    HealthModule,
    FraudModule,
    AccountsModule,
    WalletModule,
    PaymentsModule,
    AdminReportingModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
