import {
  BadRequestException,
  Controller,
  Get,
  Param,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import {
  BillInquiryService,
  type BillInquiryPreview,
} from './bill-inquiry.service';

@ApiTags('billers')
@Controller('billers')
export class BillInquiryController {
  constructor(private readonly inquiryService: BillInquiryService) {}

  @Get(':billerCode/inquiry')
  @ApiOperation({
    summary: 'Run a live bill inquiry with fee preview (FR-8)',
    description:
      'Queries ElectroCo (REST/JSON v2 HMAC), AquaCo (SOAP/XML), or TopUpNet (prepaid validation) and returns billAmount, feeAmount, and totalAmount.',
  })
  @ApiParam({
    name: 'billerCode',
    description: 'Biller code (ELECTROCO, AQUACO, TOPUPNET)',
    example: 'ELECTROCO',
  })
  @ApiQuery({
    name: 'accountNumber',
    required: true,
    description: 'Customer meter number, water subscriber code, or phone number',
    example: '123456',
  })
  @ApiQuery({
    name: 'amount',
    required: false,
    description: 'Optional prepaid top-up amount in EGP (for TopUpNet)',
    example: '100',
  })
  @ApiQuery({
    name: 'promoCode',
    required: false,
    description: 'Optional promotion code for fee preview',
  })
  @ApiOkResponse({ description: 'Bill inquiry and fee preview returned' })
  @ApiBadRequestResponse({ description: 'Missing or invalid query parameters' })
  async inquire(
    @Param('billerCode') billerCode: string,
    @Query('accountNumber') accountNumber?: string,
    @Query('amount') amountRaw?: string,
    @Query('promoCode') promoCode?: string,
  ): Promise<BillInquiryPreview> {
    if (!accountNumber || !accountNumber.trim()) {
      throw new BadRequestException(
        'Query parameter "accountNumber" is required',
      );
    }

    const parsedAmount = amountRaw !== undefined ? Number(amountRaw) : undefined;
    if (
      parsedAmount !== undefined &&
      (!Number.isFinite(parsedAmount) || parsedAmount <= 0)
    ) {
      throw new BadRequestException(
        'Query parameter "amount" must be a positive number',
      );
    }

    return this.inquiryService.inquire(billerCode, accountNumber.trim(), {
      amount: parsedAmount,
      promoCode,
    });
  }
}
