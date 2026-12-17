import type { BillerConfig } from '../config/biller.config';
import { TopUpNetAdapter } from './topupnet.adapter';

describe('TopUpNetAdapter (Async REST/JSON)', () => {
  const baseConfig: BillerConfig = {
    electroCoBaseUrl: 'http://electroco:4001',
    electroCoApiVersion: 'v1',
    electroCoHmacSecret: 'electroco-v2-secret',
    aquaCoBaseUrl: 'http://aquaco:4002',
    topUpNetBaseUrl: 'http://topupnet:4003',
    callbackBaseUrl: 'http://app:3000',
    timeoutMs: 100,
  };

  let adapter: TopUpNetAdapter;

  beforeEach(() => {
    adapter = new TopUpNetAdapter(baseConfig);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('maps HTTP 202 "accepted" to TIMEOUT with billerReference so funds stay held pending callback', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          status: 'accepted',
          transactionId: 'TOP-pay-top-1',
          paymentId: 'pay-top-1',
        }),
        { status: 202, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const result = await adapter.sendPayment({
      paymentId: 'pay-top-1',
      accountNumber: '01012345678',
      billAmount: 100,
    });

    expect(result.outcome).toBe('TIMEOUT');
    expect(result.billerReference).toBe('TOP-pay-top-1');
    expect(fetchSpy).toHaveBeenCalledWith(
      'http://topupnet:4003/api/v1/topups',
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('http://app:3000/billers/topupnet/callback'),
      }),
    );
  });

  it('maps synchronous 422 refusal to REFUSED', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          status: 'failed',
          errorCode: 'PHONE_NOT_FOUND',
          reason: 'Mobile number 00000000000 is invalid',
        }),
        { status: 422, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const result = await adapter.sendPayment({
      paymentId: 'pay-top-2',
      accountNumber: '00000000000',
      billAmount: 50,
    });

    expect(result.outcome).toBe('REFUSED');
    expect(result.reason).toContain('PHONE_NOT_FOUND');
  });

  it('maps queryPaymentStatus outcomes for success, failed, and still-accepted', async () => {
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            paymentId: 'pay-a',
            transactionId: 'TOP-pay-a',
            status: 'success',
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            paymentId: 'pay-b',
            transactionId: 'TOP-pay-b',
            status: 'failed',
            reason: 'Line suspended',
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            paymentId: 'pay-c',
            transactionId: 'TOP-pay-c',
            status: 'accepted',
          }),
          { status: 200 },
        ),
      );

    expect(await adapter.queryPaymentStatus('pay-a')).toEqual({
      outcome: 'CONFIRMED',
      billerReference: 'TOP-pay-a',
    });
    expect(await adapter.queryPaymentStatus('pay-b')).toEqual({
      outcome: 'REFUSED',
      reason: 'Line suspended',
    });
    expect((await adapter.queryPaymentStatus('pay-c')).outcome).toBe('TIMEOUT');
  });

  it('validates mobile line during bill inquiry (FR-8)', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          phoneNumber: '01012345678',
          operator: 'TopUpNet',
          status: 'ACTIVE',
          currency: 'EGP',
        }),
        { status: 200 },
      ),
    );

    const inquiry = await adapter.inquireBill('01012345678');

    expect(inquiry).toEqual({
      billerCode: 'TOPUPNET',
      accountNumber: '01012345678',
      customerName: 'TopUpNet Prepaid',
      billAmount: 0,
      currency: 'EGP',
    });
  });
});