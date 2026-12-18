import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';

import { Commission } from '../../database/entities/commission.entity';
import { Hold } from '../../database/entities/hold.entity';
import { Payment } from '../../database/entities/payment.entity';
import { Wallet } from '../../database/entities/wallet.entity';
import { HoldService } from './hold.service';
import { LedgerService } from './ledger.service';
import { WalletService } from './wallet.service';

describe('Wallet & Ledger Unit Tests', () => {
  describe('LedgerService accounting model & validation', () => {
    const createMockManager = (
      rows: Array<{ type: string; direction: string; total: string }>,
    ) => {
      const qb = {
        select: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        groupBy: jest.fn().mockReturnThis(),
        addGroupBy: jest.fn().mockReturnThis(),
        getRawMany: jest.fn().mockResolvedValue(rows),
      };
      return {
        createQueryBuilder: jest.fn().mockReturnValue(qb),
        create: jest.fn((_entity, data) => data),
        save: jest.fn(async (_entity, data) => ({ id: '1', ...data })),
      } as unknown as EntityManager;
    };

    const makeLedgerService = () => {
      const dataSource = {
        transaction: jest.fn(),
      } as unknown as DataSource;
      return new LedgerService(dataSource);
    };

    it('computes A: Initial 100 EGP (Available=100, Held=0)', async () => {
      const service = makeLedgerService();
      const tx = createMockManager([
        { type: 'TOPUP', direction: 'CREDIT', total: '100.0000' },
      ]);

      const balances = await service.calculateBalances('1', tx);
      expect(balances).toEqual({
        availableBalance: '100.0000',
        heldBalance: '0.0000',
        settledBalance: '100.0000',
      });
    });

    it('computes B: Hold 80 EGP (Available=20, Held=80)', async () => {
      const service = makeLedgerService();
      const tx = createMockManager([
        { type: 'TOPUP', direction: 'CREDIT', total: '100.0000' },
        { type: 'HOLD', direction: 'DEBIT', total: '80.0000' },
      ]);

      const balances = await service.calculateBalances('1', tx);
      expect(balances).toEqual({
        availableBalance: '20.0000',
        heldBalance: '80.0000',
        settledBalance: '100.0000',
      });
    });

    it('computes C: Release hold 80 EGP (Available=100, Held=0)', async () => {
      const service = makeLedgerService();
      const tx = createMockManager([
        { type: 'TOPUP', direction: 'CREDIT', total: '100.0000' },
        { type: 'HOLD', direction: 'DEBIT', total: '80.0000' },
        { type: 'RELEASE_HOLD', direction: 'CREDIT', total: '80.0000' },
      ]);

      const balances = await service.calculateBalances('1', tx);
      expect(balances).toEqual({
        availableBalance: '100.0000',
        heldBalance: '0.0000',
        settledBalance: '100.0000',
      });
    });

    it('computes D: Capture hold 80 EGP (Available=20, Held=0)', async () => {
      const service = makeLedgerService();
      const tx = createMockManager([
        { type: 'TOPUP', direction: 'CREDIT', total: '100.0000' },
        { type: 'HOLD', direction: 'DEBIT', total: '80.0000' },
        { type: 'CHARGE', direction: 'DEBIT', total: '80.0000' },
      ]);

      const balances = await service.calculateBalances('1', tx);
      expect(balances).toEqual({
        availableBalance: '20.0000',
        heldBalance: '0.0000',
        settledBalance: '20.0000',
      });
    });

    it('computes E: Refund 80 EGP after capture (Available=100, Held=0)', async () => {
      const service = makeLedgerService();
      const tx = createMockManager([
        { type: 'TOPUP', direction: 'CREDIT', total: '100.0000' },
        { type: 'HOLD', direction: 'DEBIT', total: '80.0000' },
        { type: 'CHARGE', direction: 'DEBIT', total: '80.0000' },
        { type: 'REFUND', direction: 'CREDIT', total: '80.0000' },
      ]);

      const balances = await service.calculateBalances('1', tx);
      expect(balances).toEqual({
        availableBalance: '100.0000',
        heldBalance: '0.0000',
        settledBalance: '100.0000',
      });
    });

    it('handles agent commission and commission reversal accurately', async () => {
      const service = makeLedgerService();
      const tx = createMockManager([
        { type: 'TOPUP', direction: 'CREDIT', total: '2000.0000' },
        { type: 'HOLD', direction: 'DEBIT', total: '352.5000' },
        { type: 'CHARGE', direction: 'DEBIT', total: '352.5000' },
        { type: 'COMMISSION', direction: 'CREDIT', total: '1.0000' },
      ]);

      expect(await service.calculateBalances('1', tx)).toEqual({
        availableBalance: '1648.5000',
        heldBalance: '0.0000',
        settledBalance: '1648.5000',
      });

      const txAfterRefund = createMockManager([
        { type: 'TOPUP', direction: 'CREDIT', total: '2000.0000' },
        { type: 'HOLD', direction: 'DEBIT', total: '352.5000' },
        { type: 'CHARGE', direction: 'DEBIT', total: '352.5000' },
        { type: 'COMMISSION', direction: 'CREDIT', total: '1.0000' },
        { type: 'REFUND', direction: 'CREDIT', total: '352.5000' },
        { type: 'COMMISSION_REVERSAL', direction: 'DEBIT', total: '1.0000' },
      ]);

      expect(await service.calculateBalances('1', txAfterRefund)).toEqual({
        availableBalance: '2000.0000',
        heldBalance: '0.0000',
        settledBalance: '2000.0000',
      });
    });

    it('rejects mismatched entry type and direction or missing referenceId', async () => {
      const service = makeLedgerService();
      const tx = createMockManager([]);

      await expect(
        service.appendEntry(
          {
            walletId: '1',
            type: 'TOPUP',
            direction: 'DEBIT',
            amount: '100.00',
            referenceType: 'TOPUP',
            referenceId: '1',
          },
          tx,
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.appendEntry(
          {
            walletId: '1',
            type: 'CHARGE',
            direction: 'DEBIT',
            amount: '50.00',
            referenceType: 'PAYMENT',
            referenceId: null,
          },
          tx,
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('WalletService & HoldService unit checks', () => {
    it('validates wallet ownership and rejects SYSTEM or other account wallets', async () => {
      const ledgerService = {
        calculateBalances: jest.fn(),
      } as unknown as LedgerService;
      const dataSource = {} as DataSource;
      const walletService = new WalletService(dataSource, ledgerService);

      const mockTx = {
        findOne: jest.fn().mockResolvedValue({
          id: '10',
          ownerAccountId: '42',
          walletType: 'CUSTOMER',
          currency: 'EGP',
        } as Wallet),
      } as unknown as EntityManager;

      await expect(
        walletService.validateWalletOwnership('10', '42', mockTx),
      ).resolves.toMatchObject({ id: '10' });

      await expect(
        walletService.validateWalletOwnership('10', '99', mockTx),
      ).rejects.toThrow(ForbiddenException);
    });

    it('locks wallets in ascending ID order to avoid deadlocks', async () => {
      const lockedOrder: string[] = [];
      const mockTx = {
        createQueryBuilder: jest.fn(() => {
          let capturedId = '';
          return {
            setLock: jest.fn().mockReturnThis(),
            where: jest.fn((_sql, params: { id: string }) => {
              capturedId = params.id;
              return {
                getOne: jest.fn(async () => {
                  lockedOrder.push(capturedId);
                  return { id: capturedId } as Wallet;
                }),
              };
            }),
          };
        }),
      } as unknown as EntityManager;

      const walletService = new WalletService(
        {} as DataSource,
        {} as LedgerService,
      );
      await walletService.lockWalletsInOrder(['15', '2', '15', '10'], mockTx);

      expect(lockedOrder).toEqual(['2', '10', '15']);
    });

    it('prevents duplicate capture and duplicate release', async () => {
      const buildServiceWithHold = (holdStatus: Hold['status']) => {
        const walletService = {
          lockWalletsInOrder: jest.fn().mockResolvedValue(new Map()),
          getSystemWallet: jest.fn().mockResolvedValue({ id: '1' } as Wallet),
        } as unknown as WalletService;
        const appendEntry = jest.fn();
        const ledgerService = {
          appendEntry,
          calculateBalances: jest.fn(),
        } as unknown as LedgerService;

        const mockTx = {
          createQueryBuilder: jest.fn((entity: unknown) => {
            if (entity === Payment) {
              return {
                setLock: jest.fn().mockReturnThis(),
                where: jest.fn().mockReturnThis(),
                getOne: jest.fn().mockResolvedValue({
                  id: '5',
                  payerAccountId: '10',
                  totalAmount: '80.0000',
                }),
              };
            }
            if (entity === Hold) {
              return {
                setLock: jest.fn().mockReturnThis(),
                where: jest.fn().mockReturnThis(),
                getOne: jest.fn().mockResolvedValue({
                  id: '7',
                  walletId: '2',
                  paymentId: '5',
                  amount: '80.0000',
                  status: holdStatus,
                }),
              };
            }
            throw new Error('Unexpected query builder entity');
          }),
          findOne: jest.fn(),
          create: jest.fn(),
          save: jest.fn(),
        } as unknown as EntityManager;

        const holdService = new HoldService(
          {} as DataSource,
          walletService,
          ledgerService,
        );
        return { holdService, mockTx, appendEntry };
      };

      const captured = buildServiceWithHold('CAPTURED');
      await expect(
        captured.holdService.captureHold({
          walletId: '2',
          paymentId: '5',
          billAmount: '77.50',
          feeAmount: '2.50',
          tx: captured.mockTx,
        }),
      ).rejects.toThrow(ConflictException);
      expect(captured.appendEntry).not.toHaveBeenCalled();

      const released = buildServiceWithHold('RELEASED');
      await expect(
        released.holdService.releaseHold({
          walletId: '2',
          paymentId: '5',
          totalAmount: '80.00',
          tx: released.mockTx,
        }),
      ).rejects.toThrow(ConflictException);
      expect(released.appendEntry).not.toHaveBeenCalled();
    });

    it('rejects captureHold when billAmount + feeAmount does not equal hold.amount', async () => {
      const walletService = {
        lockWalletsInOrder: jest.fn().mockResolvedValue(new Map()),
        getSystemWallet: jest.fn().mockResolvedValue({ id: '1' } as Wallet),
      } as unknown as WalletService;
      const ledgerService = {
        appendEntry: jest.fn(),
      } as unknown as LedgerService;

      const mockTx = {
        createQueryBuilder: jest.fn((entity: unknown) => {
          if (entity === Payment) {
            return {
              setLock: jest.fn().mockReturnThis(),
              where: jest.fn().mockReturnThis(),
              getOne: jest.fn().mockResolvedValue({ id: '5' }),
            };
          }
          if (entity === Hold) {
            return {
              setLock: jest.fn().mockReturnThis(),
              where: jest.fn().mockReturnThis(),
              getOne: jest.fn().mockResolvedValue({
                id: '7',
                walletId: '2',
                paymentId: '5',
                amount: '80.0000',
                status: 'ACTIVE',
              }),
            };
          }
          throw new Error('Unexpected entity');
        }),
      } as unknown as EntityManager;

      const holdService = new HoldService(
        {} as DataSource,
        walletService,
        ledgerService,
      );

      await expect(
        holdService.captureHold({
          walletId: '2',
          paymentId: '5',
          billAmount: '75.00',
          feeAmount: '2.50',
          tx: mockTx,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('records 40% ROUND_HALF_UP agent commission on captureHold', async () => {
      const savedEntities: unknown[] = [];
      const walletService = {
        lockWalletsInOrder: jest.fn().mockResolvedValue(new Map()),
        getSystemWallet: jest.fn().mockResolvedValue({ id: '1' } as Wallet),
      } as unknown as WalletService;
      const appendEntry = jest.fn().mockResolvedValue({});
      const ledgerService = {
        appendEntry,
      } as unknown as LedgerService;

      const mockTx = {
        createQueryBuilder: jest.fn((entity: unknown) => {
          if (entity === Payment) {
            return {
              setLock: jest.fn().mockReturnThis(),
              where: jest.fn().mockReturnThis(),
              getOne: jest.fn().mockResolvedValue({ id: '5' }),
            };
          }
          if (entity === Hold) {
            return {
              setLock: jest.fn().mockReturnThis(),
              where: jest.fn().mockReturnThis(),
              getOne: jest.fn().mockResolvedValue({
                id: '7',
                walletId: '2',
                paymentId: '5',
                amount: '104.5500',
                status: 'ACTIVE',
              }),
            };
          }
          throw new Error('Unexpected entity');
        }),
        findOne: jest.fn((entity: unknown) => {
          if (entity === Wallet) {
            return Promise.resolve({
              id: '2',
              ownerAccountId: '99',
              walletType: 'AGENT',
            });
          }
          if (entity === Commission) {
            return Promise.resolve(null);
          }
          return Promise.resolve(null);
        }),
        create: jest.fn((_entity, data) => data),
        save: jest.fn(async (_entity, data) => {
          savedEntities.push(data);
          return data;
        }),
      } as unknown as EntityManager;

      const holdService = new HoldService(
        {} as DataSource,
        walletService,
        ledgerService,
      );

      await holdService.captureHold({
        walletId: '2',
        paymentId: '5',
        billAmount: '103.00',
        feeAmount: '1.55',
        agentId: '99',
        tx: mockTx,
      });

      expect(appendEntry).toHaveBeenCalledWith(
        expect.objectContaining({
          walletId: '1',
          type: 'ADJUSTMENT',
          direction: 'DEBIT',
          amount: '0.6200',
          referenceType: 'COMMISSION',
          referenceId: '5',
        }),
        mockTx,
      );
      expect(appendEntry).toHaveBeenCalledWith(
        expect.objectContaining({
          walletId: '2',
          type: 'COMMISSION',
          direction: 'CREDIT',
          amount: '0.6200',
        }),
        mockTx,
      );
      expect(savedEntities).toContainEqual(
        expect.objectContaining({
          paymentId: '5',
          agentId: '99',
          amount: '0.6200',
          percentage: '40.00',
        }),
      );
    });
  });
});
