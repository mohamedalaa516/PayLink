import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  Post,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { TopUpNetCallbackResult } from '../interfaces/biller-integration.interfaces';
import { TopUpNetCallbackDto } from './topupnet-callback.dto';
import { TopUpNetCallbackService } from './topupnet-callback.service';

@ApiTags('billers')
@Controller('billers/topupnet')
export class TopUpNetCallbackController {
  constructor(private readonly callbackService: TopUpNetCallbackService) {}

  @Post('callback')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Receive asynchronous TopUpNet payment callback (FR-14, Hard Case #6)',
    description:
      'Finalizes an UNKNOWN TopUpNet payment on success/failed callback and deduplicates repeated callbacks safely.',
  })
  @ApiBody({ type: TopUpNetCallbackDto })
  @ApiOkResponse({ description: 'Callback acknowledged (including deduplicated retries)' })
  @ApiBadRequestResponse({ description: 'Invalid callback payload' })
  async receiveCallback(
    @Body() body: Partial<TopUpNetCallbackDto>,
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
