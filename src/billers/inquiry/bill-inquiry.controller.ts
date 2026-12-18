import {
  BadRequestException,
  Controller,
  Get,
  Param,
  Query,
} from '@nestjs/common';
import {
  BillInquiryService,
  type BillInquiryPreview,
} from './bill-inquiry.service';

@Controller('billers')
export class BillInquiryController {
  constructor(private readonly inquiryService: BillInquiryService) {}

  @Get(':billerCode/inquiry')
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