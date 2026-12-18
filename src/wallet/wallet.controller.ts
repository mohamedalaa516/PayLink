import {
  BadRequestException,
  Controller,
  Get,
  NotFoundException,
  Param,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { DataSource } from 'typeorm';

import { Account } from '../database/entities/account.entity';
import { WalletBalanceDto } from './dto/wallet-balance.dto';
import { WalletService } from './wallet.service';

@ApiTags('wallets')
@ApiBearerAuth('JWT')
@Controller('accounts/:accountId/wallet')
export class WalletController {
  constructor(
    private readonly dataSource: DataSource,
    private readonly walletService: WalletService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'View the ledger-derived balance of an account wallet',
    description:
      'Returns settled, held, and available balances derived from immutable ledger entries. Requires the customer JWT as a bearer token.',
  })
  @ApiParam({ name: 'accountId', description: 'Numeric account id', example: '42' })
  @ApiOkResponse({ type: WalletBalanceDto })
  @ApiBadRequestResponse({ description: 'Account id is invalid' })
  @ApiNotFoundResponse({ description: 'Account or wallet was not found' })
  async getWallet(
    @Param('accountId') accountId: string,
  ): Promise<WalletBalanceDto> {
    if (!/^\d+$/.test(accountId)) {
      throw new BadRequestException('Invalid account id');
    }

    const account = await this.dataSource.getRepository(Account).findOne({
      where: { id: accountId },
    });
    if (!account) {
      throw new NotFoundException(`Account ${accountId} not found`);
    }

    const wallet = await this.walletService.getWalletForOwner(accountId);
    const balances = await this.walletService.getBalances(wallet.id);

    return {
      accountId,
      walletId: wallet.id,
      walletType: wallet.walletType,
      currency: wallet.currency.trim(),
      availableBalance: balances.availableBalance,
      heldBalance: balances.heldBalance,
      settledBalance: balances.settledBalance,
    };
  }
}
