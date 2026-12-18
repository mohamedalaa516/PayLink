import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';

import { AccountsService } from './accounts.service';
import { AccountResponseDto } from './dto/account-response.dto';
import { RegisterAccountDto } from './dto/register-account.dto';

@ApiTags('accounts')
@ApiBearerAuth('JWT')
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
  @ApiOperation({
    summary: 'Retrieve an account without sensitive fields',
    description: 'Account-scoped read; supply the customer JWT as a bearer token.',
  })
  @ApiParam({ name: 'accountId', description: 'Numeric account id', example: '42' })
  @ApiOkResponse({ type: AccountResponseDto })
  @ApiBadRequestResponse({ description: 'Account id is invalid' })
  @ApiNotFoundResponse({ description: 'Account was not found' })
  getById(@Param('accountId') accountId: string): Promise<AccountResponseDto> {
    return this.accountsService.getById(accountId);
  }
}
