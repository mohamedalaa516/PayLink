import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { BillerIntegrationModule } from './billers/biller-integration.module';

@Module({
  imports: [BillerIntegrationModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}