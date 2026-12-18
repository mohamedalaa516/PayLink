import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import { AccountsService } from './accounts.service';
import { AccountResponseDto } from './dto/account-response.dto';
import { RegisterAccountDto } from './dto/register-account.dto';

@ApiTags('accounts')
@Controller('accounts')
export class AccountsController {
  constructor(private readonly accountsService: AccountsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Register a customer account',
    description:
      'Creates an account, a basic customer profile with a 5000.00 EGP daily limit, and an empty EGP wallet in one transaction.',
  })
  @ApiCreatedResponse({ type: AccountResponseDto })
  @ApiBadRequestResponse({ description: 'Registration details are invalid' })
  @ApiConflictResponse({
    description: 'An account with this email or phone already exists',
  })
  register(@Body() dto: RegisterAccountDto): Promise<AccountResponseDto> {
    return this.accountsService.register(dto);
  }

  @Get(':accountId')
  @ApiOperation({ summary: 'Retrieve an account without sensitive fields' })
  @ApiOkResponse({ type: AccountResponseDto })
  @ApiBadRequestResponse({ description: 'Account id is invalid' })
  @ApiNotFoundResponse({ description: 'Account was not found' })
  getById(@Param('accountId') accountId: string): Promise<AccountResponseDto> {
    return this.accountsService.getById(accountId);
  }
}
