import { Module } from '@nestjs/common';
import { PaymentPersistenceModule } from '../payments/persistence/payment-persistence.module';
import { AdminReportingController } from './admin-reporting.controller';
import { AdminReportingService } from './admin-reporting.service';

@Module({
  imports: [PaymentPersistenceModule],
  controllers: [AdminReportingController],
  providers: [AdminReportingService],
  exports: [AdminReportingService],
})
export class AdminReportingModule {}
