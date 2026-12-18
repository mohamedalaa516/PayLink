import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { BillerOutcome } from '../../payments/interfaces/payment-dependencies.interfaces';

export class SettlementItemDto {
  @ApiProperty({ example: 'PAY-1' })
  paymentId: string;

  @ApiPropertyOptional({ example: 'ELEC2-PAY-1' })
  billerReference?: string;

  @ApiProperty({ example: 350 })
  settledAmount: number;

  @ApiProperty({ enum: ['CONFIRMED', 'REFUSED', 'TIMEOUT'], example: 'CONFIRMED' })
  outcome: BillerOutcome;
}

export class RunReconciliationRequestDto {
  @ApiProperty({ example: '2026-12-18', description: 'Settlement date (YYYY-MM-DD)' })
  settlementDate: string;

  @ApiProperty({ type: [SettlementItemDto] })
  items: SettlementItemDto[];
}
