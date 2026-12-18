import { Module } from '@nestjs/common';
import { AdminReportingController } from './admin-reporting.controller';
import { AdminReportingService } from './admin-reporting.service';

@Module({
  controllers: [AdminReportingController],
  providers: [AdminReportingService],
  exports: [AdminReportingService],
})
export class AdminReportingModule {}
