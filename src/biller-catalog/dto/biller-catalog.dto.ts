import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { FeeStrategyType } from '../biller-catalog.types';

export class CreateBillerRequestDto {
  @ApiProperty({ example: 'NETCO', description: 'Unique biller code' })
  code: string;

  @ApiProperty({ example: 'NetCo Internet', description: 'Display name' })
  name: string;

  @ApiProperty({ example: 'INTERNET', description: 'Utility category' })
  category: string;
}

export class UpdateBillerRequestDto {
  @ApiPropertyOptional({ example: 'NetCo Fiber' })
  name?: string;

  @ApiPropertyOptional({ example: 'INTERNET' })
  category?: string;

  @ApiPropertyOptional({ example: true })
  isActive?: boolean;
}

export class CreateBillerServiceRequestDto {
  @ApiProperty({ example: 'DSL_MONTHLY' })
  code: string;

  @ApiProperty({ example: 'Monthly Home Internet' })
  name: string;

  @ApiProperty({ example: 5 })
  minAmount: number;

  @ApiProperty({ example: 10000 })
  maxAmount: number;
}

export class UpdateBillerServiceRequestDto {
  @ApiPropertyOptional({ example: 'Monthly Fiber Internet' })
  name?: string;

  @ApiPropertyOptional({ example: 10 })
  minAmount?: number;

  @ApiPropertyOptional({ example: 10000 })
  maxAmount?: number;

  @ApiPropertyOptional({ example: true })
  isActive?: boolean;
}

export class UpdateRuntimePolicyRequestDto {
  @ApiPropertyOptional({ enum: FeeStrategyType, example: FeeStrategyType.FIXED })
  feeStrategy?: FeeStrategyType;

  @ApiPropertyOptional({ example: 2.5 })
  fixedFeeAmount?: number;

  @ApiPropertyOptional({ example: 0.015 })
  percentageRate?: number;

  @ApiPropertyOptional({ example: 1.0 })
  minPercentageFee?: number;

  @ApiPropertyOptional({ example: 10000 })
  perTxMaxAmount?: number;

  @ApiPropertyOptional({ example: 30000 })
  dailyLimitPerUser?: number;
}
