import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import type { FeeCalculationResult } from '../payments/interfaces/payment-dependencies.interfaces';
import { AgentCommissionService } from './agent-commission.service';
import {
  AccrueCommissionRequestDto,
  CalculateFeeRequestDto,
} from './dto/fees-commissions.dto';
import { FeeCalculatorService } from './fee-calc.service';
import type { AgentCommissionRecord } from './fees-commissions.types';

@ApiTags('fees-commissions')
@ApiBearerAuth('JWT')
@Controller()
export class FeesCommissionsController {
  constructor(
    private readonly feeCalculator: FeeCalculatorService,
    private readonly commissionService: AgentCommissionService,
  ) {}

  @Post('fees/calculate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Calculate service fee using Strategy Pattern (FR-16)',
    description:
      'Evaluates Fixed (2.50 EGP), Percentage (1.5%, min 1.00 EGP ROUND_HALF_UP), Tiered (2/4 EGP), or Zero-Fee Promotion strategies.',
  })
  @ApiBody({ type: CalculateFeeRequestDto })
  @ApiOkResponse({ description: 'Calculated feeAmount and totalAmount returned' })
  calculateFee(@Body() dto: CalculateFeeRequestDto): FeeCalculationResult {
    return this.feeCalculator.calculate(dto);
  }

  @Post('commissions/accrue')
  @ApiOperation({
    summary: 'Accrue 40% agent commission on a completed payment (FR-17)',
  })
  @ApiBody({ type: AccrueCommissionRequestDto })
  @ApiCreatedResponse({ description: 'Agent commission accrued' })
  accrueCommission(
    @Body() dto: AccrueCommissionRequestDto,
  ): AgentCommissionRecord {
    return this.commissionService.accrueCommission(
      dto.paymentId,
      dto.agentId,
      dto.feeAmount,
    );
  }

  @Post('commissions/:paymentId/reverse')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Reverse accrued agent commission for a refunded payment (FR-17, FR-27)',
  })
  @ApiParam({ name: 'paymentId', example: 'PAY-1' })
  @ApiOkResponse({ description: 'Agent commission reversed' })
  reverseCommission(
    @Param('paymentId') paymentId: string,
  ): AgentCommissionRecord {
    return this.commissionService.reverseCommission(paymentId);
  }

  @Get('commissions/agents/:agentId/balance')
  @ApiOperation({ summary: 'View net commission balance for an agent (FR-17)' })
  @ApiParam({ name: 'agentId', example: 'agent-1' })
  @ApiOkResponse({ description: 'Agent commission balance returned' })
  getAgentBalance(@Param('agentId') agentId: string): {
    agentId: string;
    balance: number;
    currency: 'EGP';
  } {
    return {
      agentId,
      balance: this.commissionService.getAgentBalance(agentId),
      currency: 'EGP',
    };
  }
}
