import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { RunReconciliationRequestDto } from './dto/notification-reconciliation.dto';
import { NotificationDispatcherService } from './notification-dispatcher.service';
import type {
  NotificationDeliveryRecord,
  ReconciliationReport,
} from './notification&reconciliation.types';
import { ReconciliationService } from './reconciliation.service';

@ApiTags('notifications-reconciliation')
@ApiBearerAuth('JWT')
@Controller()
export class NotificationReconciliationController {
  constructor(
    private readonly notificationDispatcher: NotificationDispatcherService,
    private readonly reconciliationService: ReconciliationService,
  ) {}

  @Get('notifications/payments/:paymentId')
  @ApiOperation({
    summary: 'Get notification delivery logs for a payment (FR-22, FR-23)',
  })
  @ApiParam({ name: 'paymentId', example: 'PAY-1' })
  @ApiOkResponse({ description: 'Channel delivery records returned' })
  getDeliveriesForPayment(
    @Param('paymentId') paymentId: string,
  ): NotificationDeliveryRecord[] {
    return this.notificationDispatcher.getDeliveriesForPayment(paymentId);
  }

  @Get('notifications/status/:status')
  @ApiOperation({
    summary: 'Filter notification deliveries by status (FR-23)',
  })
  @ApiParam({ name: 'status', enum: ['delivered', 'undelivered'], example: 'undelivered' })
  @ApiOkResponse({ description: 'Matching notification records returned' })
  getDeliveriesByStatus(
    @Param('status') status: string,
  ): NotificationDeliveryRecord[] {
    if (status !== 'delivered' && status !== 'undelivered') {
      throw new BadRequestException(
        'Status must be either "delivered" or "undelivered"',
      );
    }
    return this.notificationDispatcher.getUndeliveredByStatus(status);
  }

  @Post('reconciliation/run')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Run settlement reconciliation against local payments (FR-26, Hard Case #7)',
    description:
      'Compares biller settlement items with local Payment records and flags STATUS_MISMATCH, AMOUNT_MISMATCH, MISSING_LOCAL, and MISSING_IN_SETTLEMENT without mutating local final states.',
  })
  @ApiBody({ type: RunReconciliationRequestDto })
  @ApiOkResponse({ description: 'Reconciliation discrepancy report generated' })
  async runReconciliation(
    @Body() dto: RunReconciliationRequestDto,
  ): Promise<ReconciliationReport> {
    return this.reconciliationService.reconcileSettlement({
      settlementDate: dto.settlementDate,
      items: dto.items ?? [],
      requestedAt: new Date(),
    });
  }

  @Get('reconciliation/reports/:settlementDate')
  @ApiOperation({
    summary: 'Retrieve a generated daily reconciliation report (FR-26)',
  })
  @ApiParam({ name: 'settlementDate', example: '2026-12-18' })
  @ApiOkResponse({ description: 'Reconciliation report returned' })
  @ApiNotFoundResponse({ description: 'No report found for settlementDate' })
  getReport(@Param('settlementDate') settlementDate: string): ReconciliationReport {
    const report = this.reconciliationService.getReport(settlementDate);
    if (!report) {
      throw new NotFoundException(
        `No reconciliation report found for ${settlementDate}`,
      );
    }
    return report;
  }
}
