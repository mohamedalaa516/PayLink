import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminModule } from './admin/admin.module';
import { CreateAdminCatalog1770000000000 } from './admin/migrations/1770000000000-create-admin-catalog';
import { AppController } from './app.controller';
import { AppService } from './app.service';

const databaseModules =
    process.env.NODE_ENV === 'test' && !process.env.DATABASE_URL
        ? []
        : [
            TypeOrmModule.forRoot({
                type: 'postgres',
                url:
                    process.env.DATABASE_URL ??
                    'postgres://paylink:password@localhost:5432/paylink',
                autoLoadEntities: true,
                synchronize: false,
                migrations: [CreateAdminCatalog1770000000000],
                migrationsRun: true,
            }),
            AdminModule,
        ];

@Module({
    imports: databaseModules,
    controllers: [AppController],
    providers: [AppService],
})
export class AppModule { }
