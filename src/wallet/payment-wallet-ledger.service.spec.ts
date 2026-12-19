import { PaymentWalletLedgerService } from './payment-wallet-ledger.service';
import type { HoldService } from './hold.service';

describe('PaymentWalletLedgerService (database-backed adapter)', () => {
  let holdService: jest.Mocked<Pick<HoldService, 'holdFunds' | 'captureHold' | 'releaseHold'>>;
  let service: PaymentWalletLedgerService;

  beforeEach(() => {
    holdService = {
      holdFunds: jest.fn().mockResolvedValue({ success: true }),
      captureHold: jest.fn().mockResolvedValue(undefined),
      releaseHold: jest.fn().mockResolvedValue(undefined),
    };
    service = new PaymentWalletLedgerService(holdService as unknown as HoldService);
  });

  it('delegates holds to HoldService using exact decimal strings', async () => {
    const result = await service.holdFunds({
      walletId: '11',
      paymentId: '22',
      amount: 352.5,
    });

    expect(result).toEqual({ success: true });
    expect(holdService.holdFunds).toHaveBeenCalledWith({
      walletId: '11',
      paymentId: '22',
      totalAmount: '352.5000',
    });
  });

  it('derives the bill amount from total minus fee before capturing', async () => {
    await service.captureHold({
      walletId: '11',
      paymentId: '22',
      amount: 352.5,
      feeAmount: 2.5,
      agentId: '33',
    });

    expect(holdService.captureHold).toHaveBeenCalledWith({
      walletId: '11',
      paymentId: '22',
      billAmount: '350.0000',
      feeAmount: '2.5000',
      agentId: '33',
    });
  });

  it('delegates releases to HoldService without simulating ledger entries', async () => {
    await service.releaseHold({
      walletId: '11',
      paymentId: '22',
      amount: 352.5,
      reason: 'Biller refused',
    });

    expect(holdService.releaseHold).toHaveBeenCalledWith({
      walletId: '11',
      paymentId: '22',
      totalAmount: '352.5000',
    });
  });
});
