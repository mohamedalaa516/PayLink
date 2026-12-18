import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';

import {
  addMoney,
  assertNonNegativeMoney,
  assertPositiveMoney,
  compareMoney,
  percentageOf,
  toStorageDecimal,
} from '../../common/money/money.util';
import { Commission } from '../../database/entities/commission.entity';
import { Hold } from '../../database/entities/hold.entity';
import { Payment } from '../../database/entities/payment.entity';
import { Wallet } from '../../database/entities/wallet.entity';
import {
  CaptureHoldParams,
  HoldFundsParams,
  HoldFundsResult,
  IFWalletLedgerService,
  ReleaseHoldParams,
} from './interfaces/wallet-ledger.interface';
import { LedgerService } from './ledger.service';
import { WalletService } from './wallet.service';

const AGENT_COMMISSION_PERCENT = '40';

/**
 * Transactional Hold & Ledger settlement service.
 *
 * Lock acquisition order (strictly enforced across all methods to prevent deadlocks):
 * 1. wallets (sorted ascending by BigInt id, SELECT ... FOR UPDATE)
 * 2. payments (SELECT ... FOR UPDATE)
 * 3. holds (SELECT ... FOR UPDATE)
 */
@Injectable()
export class HoldService implements IFWalletLedgerService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly walletService: WalletService,
    private readonly ledgerService: LedgerService,
  ) {}

  async holdFunds(params: HoldFundsParams): Promise<HoldFundsResult> {
    const normalizedTotal = assertPositiveMoney(
      params.totalAmount,
      'totalAmount',
    );

    return this.runInTransaction(params.tx, async (manager) => {
      const lockedWallets = await this.walletService.lockWalletsInOrder(
        [params.walletId],
        manager,
      );
      const wallet = lockedWallets.get(params.walletId)!;

      if (wallet.walletType === 'SYSTEM') {
        throw new ForbiddenException('Cannot place a hold on the SYSTEM wallet');
      }

      const payment = await this.lockPayment(params.paymentId, manager);
      if (wallet.ownerAccountId !== payment.payerAccountId) {
        throw new ForbiddenException(
          `Wallet ${params.walletId} does not belong to payer account ${payment.payerAccountId}`,
        );
      }

      if (compareMoney(payment.totalAmount, normalizedTotal) !== 0) {
        throw new BadRequestException(
          `Hold amount ${normalizedTotal} does not match payment total ${payment.totalAmount}`,
        );
      }

      const existingHold = await this.lockHoldByPaymentId(
        params.paymentId,
        manager,
      );
      if (existingHold) {
        return {
          success: false,
          reason: `Hold already exists for payment ${params.paymentId}`,
        };
      }

      const { availableBalance } = await this.ledgerService.calculateBalances(
        params.walletId,
        manager,
      );

      if (compareMoney(availableBalance, normalizedTotal) < 0) {
        return {
          success: false,
          reason: 'Insufficient available balance',
        };
      }

      const hold = manager.create(Hold, {
        walletId: params.walletId,
        paymentId: params.paymentId,
        amount: normalizedTotal,
        status: 'ACTIVE',
        releasedAt: null,
      });
      await manager.save(Hold, hold);

      await this.ledgerService.appendEntry(
        {
          walletId: params.walletId,
          type: 'HOLD',
          direction: 'DEBIT',
          amount: normalizedTotal,
          referenceType: 'PAYMENT',
          referenceId: params.paymentId,
        },
        manager,
      );

      return { success: true };
    });
  }

  async captureHold(params: CaptureHoldParams): Promise<void> {
    const normalizedBill = assertPositiveMoney(params.billAmount, 'billAmount');
    const normalizedFee = assertNonNegativeMoney(params.feeAmount, 'feeAmount');
    const expectedTotal = addMoney(normalizedBill, normalizedFee);

    await this.runInTransaction(params.tx, async (manager) => {
      const hasFee = compareMoney(normalizedFee, '0') > 0;
      const walletIdsToLock = [params.walletId];

      let systemWallet: Wallet | undefined;
      if (hasFee) {
        systemWallet = await this.walletService.getSystemWallet(manager);
        walletIdsToLock.push(systemWallet.id);
      }

      let agentWallet: Wallet | undefined;
      if (params.agentId && hasFee) {
        agentWallet = await manager.findOne(Wallet, {
          where: {
            ownerAccountId: params.agentId,
            walletType: 'AGENT',
          },
        }) ?? undefined;
        if (!agentWallet) {
          throw new NotFoundException(
            `Agent wallet for account ${params.agentId} not found`,
          );
        }
        walletIdsToLock.push(agentWallet.id);
      }

      await this.walletService.lockWalletsInOrder(walletIdsToLock, manager);
      await this.lockPayment(params.paymentId, manager);

      const hold = await this.lockHoldByPaymentId(params.paymentId, manager);
      if (!hold) {
        throw new NotFoundException(
          `Hold not found for payment ${params.paymentId}`,
        );
      }

      if (hold.walletId !== params.walletId) {
        throw new ForbiddenException(
          `Hold ${hold.id} does not belong to wallet ${params.walletId}`,
        );
      }

      if (hold.status === 'CAPTURED') {
        throw new ConflictException(
          `Hold for payment ${params.paymentId} has already been captured`,
        );
      }

      if (hold.status === 'RELEASED') {
        throw new ConflictException(
          `Hold for payment ${params.paymentId} has already been released`,
        );
      }

      if (compareMoney(hold.amount, expectedTotal) !== 0) {
        throw new BadRequestException(
          `Capture total ${expectedTotal} does not match held amount ${hold.amount}`,
        );
      }

      hold.status = 'CAPTURED';
      await manager.save(Hold, hold);

      await this.ledgerService.appendEntry(
        {
          walletId: params.walletId,
          type: 'CHARGE',
          direction: 'DEBIT',
          amount: expectedTotal,
          referenceType: 'PAYMENT',
          referenceId: params.paymentId,
        },
        manager,
      );

      if (hasFee && systemWallet) {
        await this.ledgerService.appendEntry(
          {
            walletId: systemWallet.id,
            type: 'FEE_INCOME',
            direction: 'CREDIT',
            amount: normalizedFee,
            referenceType: 'PAYMENT',
            referenceId: params.paymentId,
          },
          manager,
        );

        if (params.agentId && agentWallet) {
          const commissionRounded = percentageOf(
            normalizedFee,
            AGENT_COMMISSION_PERCENT,
            2,
          );
          if (compareMoney(commissionRounded, '0') > 0) {
            const commissionAmount = toStorageDecimal(commissionRounded);
            // Commission is paid out of the service fee already credited to the
            // SYSTEM wallet. Debit SYSTEM before crediting the agent so the
            // payout does not create money. ADJUSTMENT is the ledger type that
            // permits a debit; COMMISSION itself is defined as a credit.
            await this.ledgerService.appendEntry(
              {
                walletId: systemWallet.id,
                type: 'ADJUSTMENT',
                direction: 'DEBIT',
                amount: commissionAmount,
                referenceType: 'COMMISSION',
                referenceId: params.paymentId,
              },
              manager,
            );
            await this.ledgerService.appendEntry(
              {
                walletId: agentWallet.id,
                type: 'COMMISSION',
                direction: 'CREDIT',
                amount: commissionAmount,
                referenceType: 'PAYMENT',
                referenceId: params.paymentId,
              },
              manager,
            );

            const existingCommission = await manager.findOne(Commission, {
              where: { paymentId: params.paymentId },
            });
            if (!existingCommission) {
              const commission = manager.create(Commission, {
                paymentId: params.paymentId,
                agentId: params.agentId,
                amount: commissionAmount,
                percentage: '40.00',
                reversedAt: null,
              });
              await manager.save(Commission, commission);
            }
          }
        }
      }
    });
  }

  async releaseHold(params: ReleaseHoldParams): Promise<void> {
    const normalizedTotal = assertPositiveMoney(
      params.totalAmount,
      'totalAmount',
    );

    await this.runInTransaction(params.tx, async (manager) => {
      await this.walletService.lockWalletsInOrder([params.walletId], manager);
      await this.lockPayment(params.paymentId, manager);

      const hold = await this.lockHoldByPaymentId(params.paymentId, manager);
      if (!hold) {
        throw new NotFoundException(
          `Hold not found for payment ${params.paymentId}`,
        );
      }

      if (hold.walletId !== params.walletId) {
        throw new ForbiddenException(
          `Hold ${hold.id} does not belong to wallet ${params.walletId}`,
        );
      }

      if (hold.status === 'RELEASED') {
        throw new ConflictException(
          `Hold for payment ${params.paymentId} has already been released`,
        );
      }

      if (hold.status === 'CAPTURED') {
        throw new ConflictException(
          `Hold for payment ${params.paymentId} has already been captured`,
        );
      }

      if (compareMoney(hold.amount, normalizedTotal) !== 0) {
        throw new BadRequestException(
          `Release amount ${normalizedTotal} does not match held amount ${hold.amount}`,
        );
      }

      hold.status = 'RELEASED';
      hold.releasedAt = new Date();
      await manager.save(Hold, hold);

      await this.ledgerService.appendEntry(
        {
          walletId: params.walletId,
          type: 'RELEASE_HOLD',
          direction: 'CREDIT',
          amount: normalizedTotal,
          referenceType: 'PAYMENT',
          referenceId: params.paymentId,
        },
        manager,
      );
    });
  }

  private async lockPayment(
    paymentId: string,
    manager: EntityManager,
  ): Promise<Payment> {
    const payment = await manager
      .createQueryBuilder(Payment, 'p')
      .setLock('pessimistic_write')
      .where('p.id = :paymentId', { paymentId })
      .getOne();

    if (!payment) {
      throw new NotFoundException(`Payment ${paymentId} not found`);
    }
    return payment;
  }

  private async lockHoldByPaymentId(
    paymentId: string,
    manager: EntityManager,
  ): Promise<Hold | null> {
    return manager
      .createQueryBuilder(Hold, 'h')
      .setLock('pessimistic_write')
      .where('h.payment_id = :paymentId', { paymentId })
      .getOne();
  }

  private async runInTransaction<T>(
    tx: EntityManager | undefined,
    fn: (manager: EntityManager) => Promise<T>,
  ): Promise<T> {
    if (tx) {
      return fn(tx);
    }
    return this.dataSource.transaction(fn);
  }
}
