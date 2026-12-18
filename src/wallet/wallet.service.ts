import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';

import {
  assertPositiveMoney,
  compareMoney,
} from '../../common/money/money.util';
import { Wallet } from '../../database/entities/wallet.entity';
import { LedgerService } from './ledger.service';

export interface WalletBalanceSummary {
  walletId: string;
  currency: string;
  availableBalance: string;
  heldBalance: string;
  settledBalance: string;
}

@Injectable()
export class WalletService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly ledgerService: LedgerService,
  ) {}

  async getWalletById(walletId: string, tx?: EntityManager): Promise<Wallet> {
    return this.runWithManager(tx, async (manager) => {
      const wallet = await manager.findOne(Wallet, { where: { id: walletId } });
      if (!wallet) {
        throw new NotFoundException(`Wallet ${walletId} not found`);
      }
      return wallet;
    });
  }

  async getWalletForOwner(
    ownerAccountId: string,
    tx?: EntityManager,
  ): Promise<Wallet> {
    return this.runWithManager(tx, async (manager) => {
      const wallet = await manager.findOne(Wallet, {
        where: { ownerAccountId },
      });
      if (!wallet) {
        throw new NotFoundException(
          `Wallet for account ${ownerAccountId} not found`,
        );
      }
      return wallet;
    });
  }

  async getSystemWallet(tx?: EntityManager): Promise<Wallet> {
    return this.runWithManager(tx, async (manager) => {
      const wallet = await manager.findOne(Wallet, {
        where: { walletType: 'SYSTEM' },
      });
      if (!wallet) {
        throw new NotFoundException('System wallet not found');
      }
      return wallet;
    });
  }

  async validateWalletOwnership(
    walletId: string,
    ownerAccountId: string,
    tx?: EntityManager,
  ): Promise<Wallet> {
    const wallet = await this.getWalletById(walletId, tx);
    if (
      wallet.walletType === 'SYSTEM' ||
      wallet.ownerAccountId !== ownerAccountId
    ) {
      throw new ForbiddenException(
        `Account ${ownerAccountId} does not own wallet ${walletId}`,
      );
    }
    return wallet;
  }

  async getBalances(
    walletId: string,
    tx?: EntityManager,
  ): Promise<WalletBalanceSummary> {
    return this.runWithManager(tx, async (manager) => {
      const wallet = await this.getWalletById(walletId, manager);
      const balances = await this.ledgerService.calculateBalances(
        walletId,
        manager,
      );
      return {
        walletId: wallet.id,
        currency: wallet.currency,
        availableBalance: balances.availableBalance,
        heldBalance: balances.heldBalance,
        settledBalance: balances.settledBalance,
      };
    });
  }

  /**
   * Acquires SELECT ... FOR UPDATE row locks in deterministic ascending ID order
   * to prevent deadlocks when multiple wallets are updated in one transaction.
   */
  async lockWalletsInOrder(
    walletIds: string[],
    tx: EntityManager,
  ): Promise<Map<string, Wallet>> {
    const uniqueSortedIds = Array.from(new Set(walletIds)).sort((a, b) => {
      const diff = BigInt(a) - BigInt(b);
      return diff < 0n ? -1 : diff > 0n ? 1 : 0;
    });

    const lockedMap = new Map<string, Wallet>();
    for (const id of uniqueSortedIds) {
      const wallet = await tx
        .createQueryBuilder(Wallet, 'w')
        .setLock('pessimistic_write')
        .where('w.id = :id', { id })
        .getOne();

      if (!wallet) {
        throw new NotFoundException(`Wallet ${id} not found`);
      }
      lockedMap.set(wallet.id, wallet);
    }
    return lockedMap;
  }

  async assertSufficientAvailableBalance(
    walletId: string,
    requiredAmount: string,
    tx: EntityManager,
  ): Promise<void> {
    const normalized = assertPositiveMoney(requiredAmount, 'requiredAmount');
    await this.lockWalletsInOrder([walletId], tx);
    const { availableBalance } = await this.ledgerService.calculateBalances(
      walletId,
      tx,
    );
    if (compareMoney(availableBalance, normalized) < 0) {
      throw new BadRequestException('Insufficient available wallet balance');
    }
  }

  async creditTopUp(
    params: {
      walletId: string;
      topUpId: string;
      amount: string;
      tx?: EntityManager;
    },
  ): Promise<void> {
    await this.runWithManager(params.tx, async (manager) => {
      const normalized = assertPositiveMoney(params.amount, 'amount');
      await this.lockWalletsInOrder([params.walletId], manager);
      await this.ledgerService.appendEntry(
        {
          walletId: params.walletId,
          type: 'TOPUP',
          direction: 'CREDIT',
          amount: normalized,
          referenceType: 'TOPUP',
          referenceId: params.topUpId,
        },
        manager,
      );
    });
  }

  async creditPostCaptureRefund(
    params: {
      walletId: string;
      refundRequestId: string;
      amount: string;
      tx?: EntityManager;
    },
  ): Promise<void> {
    await this.runWithManager(params.tx, async (manager) => {
      const normalized = assertPositiveMoney(params.amount, 'amount');
      await this.lockWalletsInOrder([params.walletId], manager);
      await this.ledgerService.appendEntry(
        {
          walletId: params.walletId,
          type: 'REFUND',
          direction: 'CREDIT',
          amount: normalized,
          referenceType: 'REFUND_REQUEST',
          referenceId: params.refundRequestId,
        },
        manager,
      );
    });
  }

  private async runWithManager<T>(
    tx: EntityManager | undefined,
    fn: (manager: EntityManager) => Promise<T>,
  ): Promise<T> {
    if (tx) {
      return fn(tx);
    }
    return this.dataSource.transaction(fn);
  }
}
