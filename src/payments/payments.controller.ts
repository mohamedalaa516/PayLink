import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  NotFoundException,
  Optional,
  Param,
  Post,
} from '@nestjs/common';
import {
  ApiBody,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { ProcessPaymentRequestDto } from './dto/process-payment.dto';
import {
  PAYMENT_REPOSITORY,
  type IPaymentRepository,
  type PaymentEntity,
} from './interfaces/payment-dependencies.interfaces';
import { PaymentProcessorService } from './processor';

type QueryablePaymentRepository = IPaymentRepository & {
  findAll?: () => Promise<ReadonlyArray<PaymentEntity>>;
};

@ApiTags('payments')
@Controller('payments')
export class PaymentsController {
  constructor(
    private readonly paymentProcessor: PaymentProcessorService,
    @Optional()
    @Inject(PAYMENT_REPOSITORY)
    private readonly paymentRepository?: QueryablePaymentRepository,
  ) {}

  @Post()
  @ApiOperation({
    summary: 'Execute a utility bill payment (FR-9 to FR-12)',
    description:
      'Runs idempotency check, fee calculation, fraud validation, two-phase wallet hold, biller adapter dispatch, state machine transition, and async notifications.',
  })
  @ApiBody({ type: ProcessPaymentRequestDto })
  @ApiCreatedResponse({ description: 'Payment processed and current state returned' })
  async createPayment(
    @Body() dto: ProcessPaymentRequestDto,
  ): Promise<PaymentEntity> {
    return this.paymentProcessor.processPayment(dto);
  }

  @Get()
  @ApiOperation({
    summary: 'List recorded payments',
    description: 'Returns all payments stored in the active payment repository.',
  })
  @ApiOkResponse({ description: 'List of payments returned' })
  async listPayments(): Promise<ReadonlyArray<PaymentEntity>> {
    if (!this.paymentRepository?.findAll) {
      return [];
    }
    return this.paymentRepository.findAll();
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Search a payment by reference ID (FR-20)',
    description: 'Returns the payment record, current lifecycle status, and biller reference.',
  })
  @ApiParam({ name: 'id', example: 'PAY-1', description: 'Payment reference ID' })
  @ApiOkResponse({ description: 'Payment record found' })
  @ApiNotFoundResponse({ description: 'Payment not found' })
  async getPaymentById(@Param('id') id: string): Promise<PaymentEntity> {
    const payment = await this.paymentRepository?.findById(id);
    if (!payment) {
      throw new NotFoundException(`Payment ${id} not found`);
    }
    return payment;
  }

  @Post(':id/retry')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Re-query an UNKNOWN payment against the biller (FR-13)',
    description:
      'Executes bounded status re-query (+1m, +5m, +15m, max 3 retries) and finalizes Completed or Failed -> Refunded.',
  })
  @ApiParam({ name: 'id', example: 'PAY-1', description: 'UNKNOWN payment ID' })
  @ApiOkResponse({ description: 'Updated payment state after retry' })
  async retryUnknownPayment(@Param('id') id: string): Promise<PaymentEntity> {
    return this.paymentProcessor.retryUnknownPayment(id);
  }
}
