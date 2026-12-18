import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CustomerProfileDto {
  @ApiProperty({ enum: ['BASIC', 'VERIFIED'] })
  verificationLevel: 'BASIC' | 'VERIFIED';

  @ApiProperty({ example: '5000.0000', nullable: true })
  dailyLimit: string | null;
}

export class WalletSummaryDto {
  @ApiProperty({ example: '1' })
  id: string;

  @ApiProperty({ enum: ['CUSTOMER', 'AGENT', 'SYSTEM'] })
  walletType: 'CUSTOMER' | 'AGENT' | 'SYSTEM';

  @ApiProperty({ example: 'EGP' })
  currency: string;

  @ApiProperty({ example: '0.0000' })
  availableBalance: string;

  @ApiProperty({ example: '0.0000' })
  heldBalance: string;

  @ApiProperty({ example: '0.0000' })
  settledBalance: string;
}

export class AccountResponseDto {
  @ApiProperty({ example: '1' })
  id: string;

  @ApiProperty({ example: 'Mona Hassan' })
  name: string;

  @ApiProperty({ example: 'mona@example.com' })
  email: string;

  @ApiProperty({ example: '01012345678' })
  phone: string;

  @ApiProperty({ enum: ['ACTIVE', 'BLOCKED'] })
  status: 'ACTIVE' | 'BLOCKED';

  @ApiPropertyOptional({ nullable: true })
  blockedUntil: string | null;

  @ApiProperty()
  createdAt: string;

  @ApiPropertyOptional({ type: CustomerProfileDto, nullable: true })
  customer: CustomerProfileDto | null;

  @ApiPropertyOptional({ type: WalletSummaryDto, nullable: true })
  wallet: WalletSummaryDto | null;
}
