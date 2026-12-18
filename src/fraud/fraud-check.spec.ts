import { BlockedAccountHandler } from './handler/blocked-account.handler';
import { PaymentLimitsHandler } from './handler/payment-limits.handler';
import { VelocityHandler } from './handler/velocity.handler';
import type {
  IFraudDataProvider,
  FraudAccountProfile,
  FraudCheckContext,
} from './interfaces/fraud.types';

describe('Fraud chain handlers', () => {
  let provider: jest.Mocked<IFraudDataProvider>;
  const baseContext: FraudCheckContext = {
    userId: '42',
    billAmount: 100,
    idempotencyKey: 'idem-1',
    paymentId: '99',
  };

  beforeEach(() => {
    provider = {
      runInAccountLock: jest.fn(),
      getAccountProfile: jest.fn(),
      getDailyBillTotal: jest.fn().mockResolvedValue(0),
      countUniqueRecentAttempts: jest.fn().mockResolvedValue(1),
      blockAccount: jest.fn().mockResolvedValue(undefined),
      reactivateAccount: jest.fn().mockResolvedValue(undefined),
      recordAudit: jest.fn().mockResolvedValue(undefined),
    };
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('rejects permanently blocked accounts', async () => {
    provider.getAccountProfile.mockResolvedValue({
      status: 'BLOCKED',
      blockedUntil: null,
      verificationLevel: 'BASIC',
      dailyLimit: null,
    });
    const handler = new BlockedAccountHandler(provider);

    const result = await handler.handle(baseContext);

    expect(result).toEqual({
      passed: false,
      reason: 'Account is permanently blocked',
    });
  });

  it('rejects temporarily blocked accounts', async () => {
    provider.getAccountProfile.mockResolvedValue({
      status: 'BLOCKED',
      blockedUntil: new Date(Date.now() + 60_000),
      verificationLevel: 'BASIC',
      dailyLimit: null,
    });
    const handler = new BlockedAccountHandler(provider);

    expect(await handler.handle(baseContext)).toEqual({
      passed: false,
      reason: 'Account is temporarily blocked',
    });
  });

  it('rejects an active account with a future blockedUntil', async () => {
    provider.getAccountProfile.mockResolvedValue({
      status: 'ACTIVE',
      blockedUntil: new Date(Date.now() + 60_000),
      verificationLevel: 'BASIC',
      dailyLimit: null,
    });
    const handler = new BlockedAccountHandler(provider);

    expect(await handler.handle(baseContext)).toEqual({
      passed: false,
      reason: 'Account is temporarily blocked',
    });
  });

  it('reactivates an active account with an expired blockedUntil', async () => {
    provider.getAccountProfile.mockResolvedValue({
      status: 'ACTIVE',
      blockedUntil: new Date(Date.now() - 60_000),
      verificationLevel: 'BASIC',
      dailyLimit: null,
    });
    const handler = new BlockedAccountHandler(provider);

    expect(await handler.handle(baseContext)).toEqual({ passed: true });
    expect(provider.reactivateAccount).toHaveBeenCalledWith('42', undefined);
  });

  it('reactivates an expired temporary block', async () => {
    provider.getAccountProfile.mockResolvedValue({
      status: 'BLOCKED',
      blockedUntil: new Date(Date.now() - 60_000),
      verificationLevel: 'BASIC',
      dailyLimit: null,
    });
    const handler = new BlockedAccountHandler(provider);

    expect(await handler.handle(baseContext)).toEqual({ passed: true });
    expect(provider.reactivateAccount).toHaveBeenCalledWith('42', undefined);
    expect(provider.recordAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: null,
        actorRole: 'SYSTEM',
        action: 'ACCOUNT_REACTIVATED',
        entityType: 'ACCOUNT',
        entityId: '42',
      }),
      undefined,
    );
  });

  it('rejects nonexistent accounts', async () => {
    provider.getAccountProfile.mockResolvedValue(null);
    const handler = new BlockedAccountHandler(provider);

    expect(await handler.handle(baseContext)).toEqual({
      passed: false,
      reason: 'Account not found',
    });
    expect(provider.recordAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'ACCOUNT_NOT_FOUND',
        actorId: null,
        actorRole: 'SYSTEM',
        entityType: 'ACCOUNT',
        entityId: '42',
      }),
      undefined,
    );
  });

  it('records permanent and temporary blocked-account rejections', async () => {
    const handler = new BlockedAccountHandler(provider);
    provider.getAccountProfile.mockResolvedValue({
      status: 'BLOCKED',
      blockedUntil: null,
      verificationLevel: 'BASIC',
      dailyLimit: null,
    });

    await handler.handle(baseContext);
    expect(provider.recordAudit).toHaveBeenLastCalledWith(
      expect.objectContaining({
        action: 'PAYMENT_REJECTED_BLOCKED_ACCOUNT',
        actorRole: 'CUSTOMER',
        entityType: 'PAYMENT',
        entityId: '99',
        amount: '100.0000',
        reason: 'Account is permanently blocked',
      }),
      undefined,
    );

    provider.getAccountProfile.mockResolvedValue({
      status: 'BLOCKED',
      blockedUntil: new Date(Date.now() + 60_000),
      verificationLevel: 'BASIC',
      dailyLimit: null,
    });
    await handler.handle(baseContext);
    expect(provider.recordAudit).toHaveBeenLastCalledWith(
      expect.objectContaining({
        reason: 'Account is temporarily blocked',
      }),
      undefined,
    );
  });

  it.each([
    [4.99, 'below'],
    [10000.01, 'above'],
  ])('rejects a %s EGP payment from %s the single limit', async (amount) => {
    const handler = new PaymentLimitsHandler(provider);

    expect(
      await handler.handle({ ...baseContext, billAmount: amount }),
    ).toEqual({
      passed: false,
      reason: 'Payment amount is outside the allowed range',
    });
  });

  it.each([
    ['BASIC', 5000, 5000],
    ['VERIFIED', 30000, 30000],
  ] as Array<[FraudAccountProfile['verificationLevel'], number, number]>)(
    'rejects a %s payment that exceeds the daily limit',
    async (level, dailyUsage, limit) => {
      provider.getAccountProfile.mockResolvedValue({
        status: 'ACTIVE',
        blockedUntil: null,
        verificationLevel: level,
        dailyLimit: null,
      });
      provider.getDailyBillTotal.mockResolvedValue(dailyUsage);
      const handler = new PaymentLimitsHandler(provider);

      const result = await handler.handle({
        ...baseContext,
        billAmount: 100,
      });

      expect(result.passed).toBe(dailyUsage + 100 <= limit);
      if (dailyUsage + 100 > limit) {
        expect(provider.recordAudit).toHaveBeenCalledWith(
          expect.objectContaining({
            action: 'PAYMENT_REJECTED_DAILY_LIMIT',
            entityType: 'PAYMENT',
            entityId: '99',
          }),
          undefined,
        );
      }
    },
  );

  it('audits a rejected single-payment amount', async () => {
    const handler = new PaymentLimitsHandler(provider);

    await handler.handle({ ...baseContext, billAmount: 4.99 });

    expect(provider.recordAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'PAYMENT_REJECTED_SINGLE_LIMIT',
        actorId: '42',
        actorRole: 'CUSTOMER',
        entityType: 'PAYMENT',
        entityId: '99',
        amount: '4.9900',
      }),
      undefined,
    );
  });

  it('uses Customer.dailyLimit as an override', async () => {
    provider.getAccountProfile.mockResolvedValue({
      status: 'ACTIVE',
      blockedUntil: null,
      verificationLevel: 'BASIC',
      dailyLimit: '100.0000',
    });
    provider.getDailyBillTotal.mockResolvedValue(50);
    const handler = new PaymentLimitsHandler(provider);

    expect(await handler.handle({ ...baseContext, billAmount: 51 })).toEqual({
      passed: false,
      reason: 'Daily payment limit exceeded. Limit: 100.0000',
    });
  });

  it('calculates the daily period across Cairo midnight using its DST offset', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2025-07-01T21:30:00.000Z'));
    provider.getAccountProfile.mockResolvedValue({
      status: 'ACTIVE',
      blockedUntil: null,
      verificationLevel: 'BASIC',
      dailyLimit: null,
    });
    const handler = new PaymentLimitsHandler(provider);

    await handler.handle(baseContext);

    expect(provider.getDailyBillTotal).toHaveBeenCalledWith(
      '42',
      new Date('2025-07-01T21:00:00.000Z'),
      new Date('2025-07-02T21:00:00.000Z'),
      'idem-1',
      undefined,
    );
    jest.useRealTimers();
  });

  it('blocks after more than five unique attempts', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2025-01-01T00:00:00.000Z'));
    provider.countUniqueRecentAttempts.mockResolvedValue(6);
    const handler = new VelocityHandler(provider);

    const result = await handler.handle(baseContext);

    expect(result.passed).toBe(false);
    expect(provider.blockAccount).toHaveBeenCalledWith(
      '42',
      new Date('2025-01-01T00:10:00.000Z'),
      undefined,
    );
    expect(provider.recordAudit).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        action: 'ACCOUNT_BLOCKED_TEMPORARY',
        actorId: null,
        actorRole: 'SYSTEM',
        entityType: 'ACCOUNT',
        entityId: '42',
      }),
      undefined,
    );
    expect(provider.recordAudit).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        action: 'PAYMENT_REJECTED_VELOCITY',
        actorId: '42',
        actorRole: 'CUSTOMER',
        entityType: 'PAYMENT',
        entityId: '99',
      }),
      undefined,
    );
    jest.useRealTimers();
  });

  it('does not count a duplicate idempotency key twice', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2025-01-01T00:01:00.000Z'));
    provider.countUniqueRecentAttempts.mockResolvedValue(5);
    const handler = new VelocityHandler(provider);

    expect(await handler.handle(baseContext)).toEqual({ passed: true });
    expect(provider.countUniqueRecentAttempts).toHaveBeenCalledWith(
      '42',
      new Date('2025-01-01T00:00:00.000Z'),
      'idem-1',
      undefined,
    );
    jest.useRealTimers();
  });

  it('allows successful attempts that pass the chain', async () => {
    provider.getAccountProfile.mockResolvedValue({
      status: 'ACTIVE',
      blockedUntil: null,
      verificationLevel: 'BASIC',
      dailyLimit: null,
    });
    provider.getDailyBillTotal.mockResolvedValue(100);

    const blocked = new BlockedAccountHandler(provider);
    const limits = new PaymentLimitsHandler(provider);
    const velocity = new VelocityHandler(provider);
    blocked.setNext(limits).setNext(velocity);

    expect(await blocked.handle(baseContext)).toEqual({ passed: true });
  });
});
