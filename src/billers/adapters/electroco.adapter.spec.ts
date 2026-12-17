import { createHmac } from 'node:crypto';
import type { BillerConfig } from '../config/biller.config';
import { ElectroCoAdapter } from './electroco.adapter';

describe('ElectroCoAdapter (v1 Sync REST/JSON)', () => {
  const baseConfig: BillerConfig = {
    electroCoBaseUrl: 'http://electroco:4001',
    electroCoApiVersion: 'v1',
    electroCoHmacSecret: 'electroco-v2-secret',
    aquaCoBaseUrl: 'http://aquaco:4002',
    topUpNetBaseUrl: 'http://topupnet:4003',
    callbackBaseUrl: 'http://app:3000',
    timeoutMs: 100,
  };

  let adapter: ElectroCoAdapter;

  beforeEach(() => {
    adapter = new ElectroCoAdapter(baseConfig);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('returns CONFIRMED with billerReference on a successful v1 payment', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          paymentId: 'pay-1',
          status: 'CONFIRMED',
          billerReference: 'ELEC-pay-1',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const result = await adapter.sendPayment({
      paymentId: 'pay-1',
      accountNumber: '123456',
      billAmount: 350,
    });

    expect(result).toEqual({
      outcome: 'CONFIRMED',
      billerReference: 'ELEC-pay-1',
    });
    expect(fetchSpy).toHaveBeenCalledWith(
      'http://electroco:4001/api/v1/payments',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('returns REFUSED with reason when ElectroCo rejects the payment', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          status: 'REFUSED',
          errorCode: 'METER_NOT_FOUND',
          message: 'Meter 000000 not found',
        }),
        { status: 422, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const result = await adapter.sendPayment({
      paymentId: 'pay-2',
      accountNumber: '000000',
      billAmount: 350,
    });

    expect(result.outcome).toBe('REFUSED');
    expect(result.reason).toContain('METER_NOT_FOUND');
  });

  it('returns TIMEOUT when ElectroCo exceeds the configured timeout (Hard Case #2)', async () => {
    jest.spyOn(globalThis, 'fetch').mockImplementation(
      (_input: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const abortError = new Error('The operation was aborted');
            abortError.name = 'AbortError';
            reject(abortError);
          });
        }),
    );

    const result = await adapter.sendPayment({
      paymentId: 'pay-timeout',
      accountNumber: '123456',
      billAmount: 350,
    });

    expect(result.outcome).toBe('TIMEOUT');
    expect(result.reason).toMatch(/timed out/i);
  });

  it('returns TIMEOUT on HTTP 503 outage so funds stay safely held in Unknown', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({ errorCode: 'SERVICE_UNAVAILABLE', message: 'Outage' }),
        { status: 503, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const result = await adapter.sendPayment({
      paymentId: 'pay-outage',
      accountNumber: '123456',
      billAmount: 350,
    });

    expect(result.outcome).toBe('TIMEOUT');
  });

  it('queries payment status and maps CONFIRMED for Unknown retries', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          paymentId: 'pay-retry',
          status: 'CONFIRMED',
          billerReference: 'ELEC-pay-retry',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const result = await adapter.queryPaymentStatus('pay-retry');

    expect(result).toEqual({
      outcome: 'CONFIRMED',
      billerReference: 'ELEC-pay-retry',
    });
  });

  it('inquires a bill by meter number and returns exact due amount (FR-8)', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          meterNumber: '123456',
          customerName: 'Sara Ahmed',
          amount: 350,
          currency: 'EGP',
          dueDate: '2026-12-31',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const inquiry = await adapter.inquireBill('123456');

    expect(inquiry).toEqual({
      billerCode: 'ELECTROCO',
      accountNumber: '123456',
      customerName: 'Sara Ahmed',
      billAmount: 350,
      currency: 'EGP',
      dueDate: '2026-12-31',
    });
  });
});

describe('ElectroCoAdapter (v2 Change Request: Renamed Fields, Piasters & HMAC Signing)', () => {
  const v2Secret = 'electroco-v2-secret';
  const v2Config: BillerConfig = {
    electroCoBaseUrl: 'http://electroco:4001',
    electroCoApiVersion: 'v2',
    electroCoHmacSecret: v2Secret,
    aquaCoBaseUrl: 'http://aquaco:4002',
    topUpNetBaseUrl: 'http://topupnet:4003',
    callbackBaseUrl: 'http://app:3000',
    timeoutMs: 100,
  };

  let adapter: ElectroCoAdapter;

  beforeEach(() => {
    adapter = new ElectroCoAdapter(v2Config);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('sends renamed v2 fields, exact integer piasters (Math.round), and valid HMAC-SHA256 signature', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          external_tx_id: 'pay-v2-1',
          account_ref: '123456',
          amount_piasters: 1999,
          tx_state: 'PAID',
          provider_ref: 'ELEC2-pay-v2-1',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    // 19.99 * 100 is 1998.9999999999998 in IEEE-754 float; Math.round yields exact integer 1999
    const result = await adapter.sendPayment({
      paymentId: 'pay-v2-1',
      accountNumber: '123456',
      billAmount: 19.99,
    });

    expect(result).toEqual({
      outcome: 'CONFIRMED',
      billerReference: 'ELEC2-pay-v2-1',
    });

    const expectedBody = JSON.stringify({
      external_tx_id: 'pay-v2-1',
      account_ref: '123456',
      amount_piasters: 1999,
    });
    const expectedSig = createHmac('sha256', v2Secret)
      .update(expectedBody, 'utf8')
      .digest('hex');

    expect(fetchSpy).toHaveBeenCalledWith(
      'http://electroco:4001/api/v2/transactions',
      expect.objectContaining({
        method: 'POST',
        body: expectedBody,
        headers: expect.objectContaining({
          'Content-Type': 'application/json',
          'X-ElectroCo-Signature': expectedSig,
        }),
      }),
    );
  });

  it('maps v2 REJECTED / INVALID_SIGNATURE response to standardized REFUSED', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          tx_state: 'REJECTED',
          error_code: 'INVALID_SIGNATURE',
          detail: 'Missing or invalid X-ElectroCo-Signature header',
        }),
        { status: 401, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const result = await adapter.sendPayment({
      paymentId: 'pay-v2-bad-sig',
      accountNumber: '123456',
      billAmount: 350,
    });

    expect(result.outcome).toBe('REFUSED');
    expect(result.reason).toContain('INVALID_SIGNATURE');
  });

  it('signs GET /api/v2/transactions/:id and maps PAID -> CONFIRMED', async () => {
    const pathname = '/api/v2/transactions/pay-v2-retry';
    const expectedSig = createHmac('sha256', v2Secret)
      .update(pathname, 'utf8')
      .digest('hex');

    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          external_tx_id: 'pay-v2-retry',
          tx_state: 'PAID',
          provider_ref: 'ELEC2-pay-v2-retry',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const result = await adapter.queryPaymentStatus('pay-v2-retry');

    expect(result).toEqual({
      outcome: 'CONFIRMED',
      billerReference: 'ELEC2-pay-v2-retry',
    });
    expect(fetchSpy).toHaveBeenCalledWith(
      `http://electroco:4001${pathname}`,
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({
          'X-ElectroCo-Signature': expectedSig,
        }),
      }),
    );
  });

  it('signs GET /api/v2/invoices/:accountRef and converts amount_piasters back to exact EGP', async () => {
    const pathname = '/api/v2/invoices/123456';
    const expectedSig = createHmac('sha256', v2Secret)
      .update(pathname, 'utf8')
      .digest('hex');

    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          account_ref: '123456',
          subscriber_name: 'Sara Ahmed',
          amount_piasters: 35000,
          currency: 'EGP',
          due_date: '2026-12-31',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const inquiry = await adapter.inquireBill('123456');

    expect(inquiry).toEqual({
      billerCode: 'ELECTROCO',
      accountNumber: '123456',
      customerName: 'Sara Ahmed',
      billAmount: 350,
      currency: 'EGP',
      dueDate: '2026-12-31',
    });
    expect(fetchSpy).toHaveBeenCalledWith(
      `http://electroco:4001${pathname}`,
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({
          'X-ElectroCo-Signature': expectedSig,
        }),
      }),
    );
  });
});