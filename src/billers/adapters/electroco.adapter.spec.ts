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