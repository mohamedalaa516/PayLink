import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  Post,
} from '@nestjs/common';
import type {
  TopUpNetCallbackPayload,
  TopUpNetCallbackResult,
} from '../interfaces/biller-integration.interfaces';
import { TopUpNetCallbackService } from './topupnet-callback.service';

@Controller('billers/topupnet')
export class TopUpNetCallbackController {
  constructor(private readonly callbackService: TopUpNetCallbackService) {}

  @Post('callback')
  @HttpCode(200)
  async receiveCallback(
    @Body() body: Partial<TopUpNetCallbackPayload>,
  ): Promise<TopUpNetCallbackResult> {
    if (
      !body.paymentId ||
      (body.status !== 'success' && body.status !== 'failed')
    ) {
      throw new BadRequestException(
        'TopUpNet callback requires paymentId and status ("success" or "failed")',
      );
    }

    return this.callbackService.handleCallback({
      paymentId: body.paymentId,
      transactionId: body.transactionId || '',
      status: body.status,
      reason: body.reason,
      timestamp: body.timestamp,
    });
  }
}