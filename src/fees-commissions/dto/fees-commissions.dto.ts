import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { FeeStrategyType } from '../fees-commissions.types';

export class CalculateFeeRequestDto {
  @ApiProperty({ example: 'electricity' })
  billerCategory: string;

  @ApiProperty({ example: 350 })
  billAmount: number;

  @ApiPropertyOptional({ example: 'ELECTROCO' })
  billerCode?: string;

  @ApiPropertyOptional({ enum: FeeStrategyType, example: FeeStrategyType.FIXED })
  strategyType?: FeeStrategyType;

  @ApiPropertyOptional({ example: 'ZERO26' })
  promoCode?: string;
}

export class AccrueCommissionRequestDto {
  @ApiProperty({ example: 'PAY-1' })
  paymentId: string;

  @ApiProperty({ example: 'agent-1' })
  agentId: string;

  @ApiProperty({ example: 2.5, description: 'Service fee amount in EGP' })
  feeAmount: number;
}
