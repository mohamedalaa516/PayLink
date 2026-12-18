import { ApiProperty } from '@nestjs/swagger';

export class WalletBalanceDto {
  @ApiProperty({ example: '1' })
  accountId: string;

  @ApiProperty({ example: '1' })
  walletId: string;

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
