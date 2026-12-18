import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { BillerIntegrationModule } from './billers/biller-integration.module';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FraudModule } from './fraud/fraud.module';
import { AccountsModule } from './accounts/accounts.module';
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
    BillerIntegrationModule,
    FraudModule,
    AccountsModule,
    WalletModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
