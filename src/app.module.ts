import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { BillerIntegrationModule } from './billers/biller-integration.module';
import { HealthModule } from './health/health.module';

@Module({
  imports: [BillerIntegrationModule, HealthModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}