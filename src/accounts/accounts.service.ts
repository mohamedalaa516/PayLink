import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';

import { isUniqueViolation } from '../../common/database/postgres-error';
import { Account } from '../../database/entities/account.entity';
import { Customer } from '../../database/entities/customer.entity';
import { Wallet } from '../../database/entities/wallet.entity';
import { AuditService } from '../audit/audit.service';
import { WalletService } from '../wallet/wallet.service';
import { AccountResponseDto } from './dto/account-response.dto';
import { RegisterAccountDto } from './dto/register-account.dto';
import { hashPassword } from './password.util';

const BASIC_DAILY_LIMIT = '5000.0000';

@Injectable()
export class AccountsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly auditService: AuditService,
    private readonly walletService: WalletService,
  ) {}

  async register(dto: RegisterAccountDto): Promise<AccountResponseDto> {
    const email = dto.email.trim().toLowerCase();
    const phone = dto.phone.trim();
    const name = dto.name.trim();

    return this.dataSource.transaction(async (manager) => {
      const account = manager.create(Account, {
        name,
        email,
        phone,
        passwordHash: hashPassword(dto.password),
        status: 'ACTIVE',
        blockedUntil: null,
      });

      try {
        await manager.save(Account, account);
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new ConflictException(
            'An account with this email or phone already exists',
          );
        }
        throw error;
      }

      const customer = manager.create(Customer, {
        id: account.id,
        verificationLevel: 'BASIC',
        dailyLimit: BASIC_DAILY_LIMIT,
      });
      await manager.save(Customer, customer);

      const wallet = manager.create(Wallet, {
        ownerAccountId: account.id,
        walletType: 'CUSTOMER',
        currency: 'EGP',
      });
      await manager.save(Wallet, wallet);

      await this.auditService.record(
        {
          actorId: account.id,
          actorRole: 'CUSTOMER',
          action: 'ACCOUNT_REGISTERED',
          entityType: 'ACCOUNT',
          entityId: account.id,
          amount: null,
          reason: 'Customer registered a basic account and an empty wallet',
          metadata: {
            verificationLevel: 'BASIC',
            dailyLimit: BASIC_DAILY_LIMIT,
            walletId: wallet.id,
          },
        },
        manager,
      );

      const balances = await this.walletService.getBalances(wallet.id, manager);
      const persisted = await manager.findOneByOrFail(Account, { id: account.id });
      return toAccountResponse(persisted, customer, wallet, balances);
    });
  }

  async getById(accountId: string): Promise<AccountResponseDto> {
    assertAccountId(accountId);
    const account = await this.dataSource.getRepository(Account).findOne({
      where: { id: accountId },
    });
    if (!account) {
      throw new NotFoundException(`Account ${accountId} not found`);
    }

    const customer = await this.dataSource.getRepository(Customer).findOne({
      where: { id: account.id },
    });
    const wallet = await this.dataSource.getRepository(Wallet).findOne({
      where: { ownerAccountId: account.id },
    });

    const balances = wallet
      ? await this.walletService.getBalances(wallet.id)
      : null;

    return toAccountResponse(account, customer, wallet, balances);
  }
}

function assertAccountId(accountId: string): void {
  if (!/^\d+$/.test(accountId)) {
    throw new BadRequestException('Invalid account id');
  }
}

function toAccountResponse(
  account: Account,
  customer: Customer | null,
  wallet: Wallet | null,
  balances: {
    availableBalance: string;
    heldBalance: string;
    settledBalance: string;
  } | null,
): AccountResponseDto {
  return {
    id: account.id,
    name: account.name,
    email: account.email,
    phone: account.phone,
    status: account.status,
    blockedUntil: account.blockedUntil
      ? account.blockedUntil.toISOString()
      : null,
    createdAt: account.createdAt
      ? account.createdAt.toISOString()
      : new Date().toISOString(),
    customer: customer
      ? {
          verificationLevel: customer.verificationLevel,
          dailyLimit: customer.dailyLimit,
        }
      : null,
    wallet:
      wallet && balances
        ? {
            id: wallet.id,
            walletType: wallet.walletType,
            currency: wallet.currency.trim(),
            availableBalance: balances.availableBalance,
            heldBalance: balances.heldBalance,
            settledBalance: balances.settledBalance,
          }
        : null,
  };
}

export function isAccountBlocked(account: Account, now = new Date()): boolean {
  if (account.status === 'BLOCKED') {
    return true;
  }
  return (
    account.blockedUntil !== null && account.blockedUntil.getTime() > now.getTime()
  );
}

export async function lockAccount(
  manager: EntityManager,
  accountId: string,
): Promise<Account> {
  assertAccountId(accountId);
  const account = await manager
    .createQueryBuilder(Account, 'a')
    .setLock('pessimistic_write')
    .where('a.id = :accountId', { accountId })
    .getOne();
  if (!account) {
    throw new NotFoundException(`Account ${accountId} not found`);
  }
  return account;
}
