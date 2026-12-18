import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';

import {
  addMoney,
  assertPositiveMoney,
  parseMoney,
  subtractMoney,
  toStorageDecimal,
} from '../../common/money/money.util';
import { LedgerEntry } from '../../database/entities/ledger-entry.entity';

export type LedgerEntryType = LedgerEntry['type'];
export type LedgerDirection = LedgerEntry['direction'];

export interface AppendLedgerEntryParams {
  walletId: string;
  type: LedgerEntryType;
  amount: string;
  direction: LedgerDirection;
  referenceType: string;
  referenceId: string | null;
}

export interface WalletBalances {
  availableBalance: string;
  heldBalance: string;
  settledBalance: string;
}

const EXPECTED_DIRECTION_BY_TYPE: Record<
  Exclude<LedgerEntryType, 'ADJUSTMENT'>,
  LedgerDirection
> = {
  TOPUP: 'CREDIT',
  HOLD: 'DEBIT',
  RELEASE_HOLD: 'CREDIT',
  CHARGE: 'DEBIT',
  REFUND: 'CREDIT',
  FEE_INCOME: 'CREDIT',
  COMMISSION: 'CREDIT',
  COMMISSION_REVERSAL: 'DEBIT',
};

interface GroupedLedgerRow {
  type: LedgerEntryType;
  direction: LedgerDirection;
  total: string;
}

/**
 * Append-only ledger service deriving wallet balances with exact decimal arithmetic.
 *
 * Accounting Model:
 * - Settled balance = TOPUP + REFUND + COMMISSION + FEE_INCOME + ADJUSTMENT(CREDIT)
 *                     - CHARGE - COMMISSION_REVERSAL - ADJUSTMENT(DEBIT)
 * - Held balance    = HOLD(DEBIT) - RELEASE_HOLD(CREDIT) - CHARGE(DEBIT)
 * - Available balance = Settled balance - Held balance
 */
@Injectable()
export class LedgerService {
  constructor(private readonly dataSource: DataSource) {}

  async appendEntry(
    params: AppendLedgerEntryParams,
    tx?: EntityManager,
  ): Promise<LedgerEntry> {
    return this.runWithManager(tx, async (manager) => {
      const normalizedAmount = assertPositiveMoney(params.amount, 'amount');

      if (!params.referenceType || params.referenceType.trim().length === 0) {
        throw new BadRequestException('referenceType is required');
      }

      if (params.type !== 'ADJUSTMENT') {
        const expectedDirection = EXPECTED_DIRECTION_BY_TYPE[params.type];
        if (params.direction !== expectedDirection) {
          throw new BadRequestException(
            `Ledger entry type ${params.type} requires direction ${expectedDirection}`,
          );
        }
        if (params.referenceId === null || params.referenceId === undefined) {
          throw new BadRequestException(
            `referenceId is required for ledger entry type ${params.type}`,
          );
        }
      }

      const entry = manager.create(LedgerEntry, {
        walletId: params.walletId,
        type: params.type,
        amount: normalizedAmount,
        direction: params.direction,
        referenceType: params.referenceType.trim(),
        referenceId: params.referenceId,
      });

      return manager.save(LedgerEntry, entry);
    });
  }

  async calculateBalances(
    walletId: string,
    tx?: EntityManager,
  ): Promise<WalletBalances> {
    return this.runWithManager(tx, async (manager) => {
      const rows = await manager
        .createQueryBuilder(LedgerEntry, 'le')
        .select('le.type', 'type')
        .addSelect('le.direction', 'direction')
        .addSelect('COALESCE(SUM(le.amount), 0)', 'total')
        .where('le.wallet_id = :walletId', { walletId })
        .groupBy('le.type')
        .addGroupBy('le.direction')
        .getRawMany<GroupedLedgerRow>();

      let settledCredits = toStorageDecimal('0');
      let settledDebits = toStorageDecimal('0');
      let holdDebits = toStorageDecimal('0');
      let holdReleases = toStorageDecimal('0');
      let holdCharges = toStorageDecimal('0');

      for (const row of rows) {
        const total = toStorageDecimal(parseMoney(String(row.total)));
        switch (row.type) {
          case 'TOPUP':
          case 'REFUND':
          case 'COMMISSION':
          case 'FEE_INCOME':
            settledCredits = addMoney(settledCredits, total);
            break;
          case 'CHARGE':
            settledDebits = addMoney(settledDebits, total);
            holdCharges = addMoney(holdCharges, total);
            break;
          case 'COMMISSION_REVERSAL':
            settledDebits = addMoney(settledDebits, total);
            break;
          case 'ADJUSTMENT':
            if (row.direction === 'CREDIT') {
              settledCredits = addMoney(settledCredits, total);
            } else {
              settledDebits = addMoney(settledDebits, total);
            }
            break;
          case 'HOLD':
            holdDebits = addMoney(holdDebits, total);
            break;
          case 'RELEASE_HOLD':
            holdReleases = addMoney(holdReleases, total);
            break;
        }
      }

      const settledBalance = subtractMoney(settledCredits, settledDebits);
      const heldBalance = subtractMoney(
        subtractMoney(holdDebits, holdReleases),
        holdCharges,
      );
      const availableBalance = subtractMoney(settledBalance, heldBalance);

      return {
        availableBalance,
        heldBalance,
        settledBalance,
      };
    });
  }

  async getWalletHistory(
    walletId: string,
    tx?: EntityManager,
  ): Promise<LedgerEntry[]> {
    return this.runWithManager(tx, async (manager) => {
      return manager
        .createQueryBuilder(LedgerEntry, 'le')
        .where('le.wallet_id = :walletId', { walletId })
        .orderBy('le.created_at', 'ASC')
        .addOrderBy('le.id', 'ASC')
        .getMany();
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
