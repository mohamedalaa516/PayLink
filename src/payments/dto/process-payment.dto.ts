import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { ProcessPaymentDto } from '../processor';

export class ProcessPaymentRequestDto implements ProcessPaymentDto {
  @ApiProperty({ example: 'user-1', description: 'Payer account ID' })
  userId: string;

  @ApiProperty({ example: 'wallet-1', description: 'Payer wallet ID' })
  walletId: string;

  @ApiProperty({
    example: 'idem-2026-0001',
    description: 'Unique idempotency key per user (24h TTL)',
  })
  idempotencyKey: string;

  @ApiProperty({
    example: 'ELECTROCO',
    description: 'Biller code (ELECTROCO, AQUACO, TOPUPNET)',
  })
  billerCode: string;

  @ApiProperty({
    example: 'electricity',
    description: 'Biller category (electricity, water, mobile, internet)',
  })
  billerCategory: string;

  @ApiProperty({
    example: '123456',
    description: 'Meter number, subscriber code, or mobile number',
  })
  accountNumber: string;

  @ApiProperty({
    example: 350,
    description: 'Bill principal amount in EGP (excluding service fee)',
  })
  billAmount: number;

  @ApiPropertyOptional({
    example: 'ZERO26',
    description: 'Optional promotional code',
  })
  promoCode?: string;

  @ApiPropertyOptional({
    example: 'agent-1',
    description: 'Optional agent ID when paid via an agent terminal',
  })
  agentId?: string;
}
