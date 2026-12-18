import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';
import type { PaymentEntity } from './interfaces/payment-dependencies.interfaces';
import {
  PaymentProcessorService,
  type ProcessPaymentDto,
} from './processor';

@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentProcessor: PaymentProcessorService) {}

  @Post()
  async createPayment(@Body() dto: ProcessPaymentDto): Promise<PaymentEntity> {
    return this.paymentProcessor.processPayment(dto);
  }

  @Post(':id/retry')
  @HttpCode(HttpStatus.OK)
  async retryUnknownPayment(@Param('id') id: string): Promise<PaymentEntity> {
    return this.paymentProcessor.retryUnknownPayment(id);
  }
}