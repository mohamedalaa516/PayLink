import { loadBillerConfig } from '../config/biller.config';
import type { IExtendedBillerAdapter } from '../interfaces/biller-integration.interfaces';
import { BillerAdapterFactory } from './biller-adapter.factory';

function makeStubAdapter(billerCode: string): IExtendedBillerAdapter {
  return {
    billerCode,
    sendPayment: jest.fn().mockResolvedValue({ outcome: 'CONFIRMED', billerReference: `${billerCode}-1` }),
    queryPaymentStatus: jest.fn().mockResolvedValue({ outcome: 'CONFIRMED' }),
    inquireBill: jest.fn().mockResolvedValue({
      billerCode,
      accountNumber: 'ACC-1',
      billAmount: 100,
      currency: 'EGP',
    }),
  };
}

describe('BillerAdapterFactory & BillerConfig', () => {
  it('defaults live biller timeout to 10,000 ms per Section 2.6', () => {
    const config = loadBillerConfig({});
    expect(config.timeoutMs).toBe(10000);
  });

  it('resolves ElectroCo, AquaCo, and TopUpNet case-insensitively', () => {
    const electro = makeStubAdapter('ELECTROCO');
    const aqua = makeStubAdapter('AQUACO');
    const topup = makeStubAdapter('TOPUPNET');

    const factory = new BillerAdapterFactory([electro, aqua, topup]);

    expect(factory.getAdapter('ELECTROCO')).toBe(electro);
    expect(factory.getAdapter('aquaco')).toBe(aqua);
    expect(factory.getAdapter(' TopUpNet ')).toBe(topup);
  });

  it('throws a clear error when requesting an unsupported biller code', () => {
    const factory = new BillerAdapterFactory([makeStubAdapter('ELECTROCO')]);

    expect(() => factory.getAdapter('UNKNOWN_CO')).toThrow(/Unsupported biller/i);
  });

  it('supports adding a new biller without modifying factory logic (Hard Case #8)', () => {
    const factory = new BillerAdapterFactory([makeStubAdapter('ELECTROCO')]);
    const netCo = makeStubAdapter('NETCO');

    factory.registerAdapter(netCo);

    expect(factory.getAdapter('NETCO')).toBe(netCo);
    expect(factory.getSupportedBillers()).toEqual(['ELECTROCO', 'NETCO']);
  });
});