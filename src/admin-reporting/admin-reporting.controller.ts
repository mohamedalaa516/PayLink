import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import type { DailyFinancialReport } from '../biller-catalog/biller-catalog.types';
import { AdminReportingService } from './admin-reporting.service';

@ApiTags('admin-reporting')
@ApiBearerAuth('JWT')
@Controller('admin/reports')
export class AdminReportingController {
  constructor(private readonly reportingService: AdminReportingService) {}

  @Get('daily')
  @ApiOperation({
    summary: 'View daily financial and operational totals (Admin, FR-28)',
    description:
      'Returns completed/refunded counts, gross bill volume, service fees earned, agent commissions paid, net platform fee, and per-biller breakdown.',
  })
  @ApiQuery({
    name: 'date',
    required: false,
    description: 'UTC date in YYYY-MM-DD format (defaults to today UTC)',
    example: '2026-12-18',
  })
  @ApiOkResponse({ description: 'Daily financial summary returned' })
  async getDailyTotals(
    @Query('date') date?: string,
  ): Promise<DailyFinancialReport> {
    const resolvedDate =
      date && date.trim() ? date.trim() : new Date().toISOString().slice(0, 10);
    return this.reportingService.getDailyTotals(resolvedDate);
  }
}
