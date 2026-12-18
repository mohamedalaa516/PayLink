import type { BillerConfig } from '../config/biller.config';
import { AquaCoAdapter } from './aquaco.adapter';

describe('AquaCoAdapter (SOAP/XML over HTTP)', () => {
  const baseConfig: BillerConfig = {
    electroCoBaseUrl: 'http://electroco:4001',
    electroCoApiVersion: 'v1',
    electroCoHmacSecret: 'electroco-v2-secret',
    aquaCoBaseUrl: 'http://aquaco:4002',
    topUpNetBaseUrl: 'http://topupnet:4003',
    callbackBaseUrl: 'http://app:3000',
    timeoutMs: 100,
  };

  let adapter: AquaCoAdapter;

  beforeEach(() => {
    adapter = new AquaCoAdapter(baseConfig);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('sends SOAP XML payment and maps ACCEPTED to CONFIRMED with WaterReceiptNo', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        `<?xml version="1.0" encoding="UTF-8"?>
        <soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
          <soap:Body>
            <SubmitWaterPaymentResponse>
              <ClientTxRef>pay-aqua-1</ClientTxRef>
              <TxOutcome>ACCEPTED</TxOutcome>
              <WaterReceiptNo>AQUA-pay-aqua-1</WaterReceiptNo>
            </SubmitWaterPaymentResponse>
          </soap:Body>
        </soap:Envelope>`,
        { status: 200, headers: { 'Content-Type': 'text/xml' } },
      ),
    );

    const result = await adapter.sendPayment({
      paymentId: 'pay-aqua-1',
      accountNumber: 'WTR-1001',
      billAmount: 200,
    });

    expect(result).toEqual({
      outcome: 'CONFIRMED',
      billerReference: 'AQUA-pay-aqua-1',
    });
    expect(fetchSpy).toHaveBeenCalledWith(
      'http://aquaco:4002/soap',
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('<SubmitWaterPaymentRequest>'),
      }),
    );
  });

  it('maps SOAP XML ERR_AMOUNT_EXCEEDED refusal into standardized REFUSED (Hard Case #3)', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        `<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
          <soap:Body>
            <SubmitWaterPaymentResponse>
              <ClientTxRef>pay-aqua-2</ClientTxRef>
              <TxOutcome>REJECTED</TxOutcome>
              <FaultCode>ERR_AMOUNT_EXCEEDED</FaultCode>
              <FaultDetail>Payment 250.00 EGP exceeds due water bill 200.00 EGP</FaultDetail>
            </SubmitWaterPaymentResponse>
          </soap:Body>
        </soap:Envelope>`,
        { status: 200, headers: { 'Content-Type': 'text/xml' } },
      ),
    );

    const result = await adapter.sendPayment({
      paymentId: 'pay-aqua-2',
      accountNumber: 'WTR-1001',
      billAmount: 250,
    });

    expect(result.outcome).toBe('REFUSED');
    expect(result.reason).toContain('ERR_AMOUNT_EXCEEDED');
    expect(result.reason).toContain('exceeds due water bill');
  });

  it('returns TIMEOUT when AquaCo SOAP endpoint exceeds timeout', async () => {
    jest.spyOn(globalThis, 'fetch').mockImplementation(
      (_input: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const abortError = new Error('Aborted');
            abortError.name = 'AbortError';
            reject(abortError);
          });
        }),
    );

    const result = await adapter.sendPayment({
      paymentId: 'pay-aqua-timeout',
      accountNumber: 'WTR-1001',
      billAmount: 200,
    });

    expect(result.outcome).toBe('TIMEOUT');
  });

  it('queries payment status via SOAP PaymentStatusRequest', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        `<soap:Envelope><soap:Body>
          <PaymentStatusResponse>
            <ClientTxRef>pay-aqua-3</ClientTxRef>
            <TxOutcome>ACCEPTED</TxOutcome>
            <WaterReceiptNo>AQUA-pay-aqua-3</WaterReceiptNo>
          </PaymentStatusResponse>
        </soap:Body></soap:Envelope>`,
        { status: 200, headers: { 'Content-Type': 'text/xml' } },
      ),
    );

    const result = await adapter.queryPaymentStatus('pay-aqua-3');

    expect(result).toEqual({
      outcome: 'CONFIRMED',
      billerReference: 'AQUA-pay-aqua-3',
    });
  });

  it('parses SOAP BillInquiryResponse for water bill inquiry (FR-8)', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        `<soap:Envelope><soap:Body>
          <BillInquiryResponse>
            <SubscriberCode>WTR-1001</SubscriberCode>
            <SubscriberName>Sara Ahmed</SubscriberName>
            <DueValueEGP>200.00</DueValueEGP>
            <Currency>EGP</Currency>
          </BillInquiryResponse>
        </soap:Body></soap:Envelope>`,
        { status: 200, headers: { 'Content-Type': 'text/xml' } },
      ),
    );

    const inquiry = await adapter.inquireBill('WTR-1001');

    expect(inquiry).toEqual({
      billerCode: 'AQUACO',
      accountNumber: 'WTR-1001',
      customerName: 'Sara Ahmed',
      billAmount: 200,
      currency: 'EGP',
    });
  });
});