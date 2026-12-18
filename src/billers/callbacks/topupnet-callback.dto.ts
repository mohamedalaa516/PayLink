import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class TopUpNetCallbackDto {
  @ApiProperty({ example: 'PAY-1', description: 'PayLink payment ID' })
  paymentId: string;

  @ApiPropertyOptional({
    example: 'TOP-PAY-1',
    description: 'TopUpNet external transaction reference',
  })
  transactionId?: string;

  @ApiProperty({
    enum: ['success', 'failed'],
    example: 'success',
    description: 'Final asynchronous top-up outcome',
  })
  status: 'success' | 'failed';

  @ApiPropertyOptional({
    example: 'Subscriber line barred',
    description: 'Failure reason when status is failed',
  })
  reason?: string;

  @ApiPropertyOptional({ example: '2026-12-18T22:00:00.000Z' })
  timestamp?: string;
}
