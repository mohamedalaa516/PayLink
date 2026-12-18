import Decimal from 'decimal.js';

import {
  addMoney,
  assertNonNegativeMoney,
  assertPositiveMoney,
  compareMoney,
  isPositiveMoney,
  isZeroMoney,
  parseMoney,
  percentageOf,
  roundHalfUp,
  subtractMoney,
  sumMoney,
  toStorageDecimal,
} from './money.util';

describe('money.util', () => {
  it('avoids IEEE-754 floating point inaccuracies', () => {
    expect(addMoney('0.1', '0.2')).toBe('0.3000');
    expect(subtractMoney('100.00', '33.33')).toBe('66.6700');
    expect(sumMoney(['33.33', '33.33', '33.34'])).toBe('100.0000');
    expect(addMoney('99999999999999.9999', '0.0001')).toBe(
      '100000000000000.0000',
    );
  });

  it('rounds using explicit ROUND_HALF_UP', () => {
    expect(roundHalfUp('1.545', 2)).toBe('1.55');
    expect(roundHalfUp('1.544', 2)).toBe('1.54');
    expect(roundHalfUp('2.505', 2)).toBe('2.51');
    expect(percentageOf('103.00', '1.5', 2)).toBe('1.55');
    expect(percentageOf('2.50', '40', 2)).toBe('1.00');
    expect(percentageOf('1.55', '40', 2)).toBe('0.62');
  });

  it('normalizes storage scale to 4 decimal places', () => {
    expect(toStorageDecimal('100')).toBe('100.0000');
    expect(toStorageDecimal(new Decimal('20.5'))).toBe('20.5000');
  });

  it('compares and validates amounts strictly', () => {
    expect(compareMoney('100.00', '100.0000')).toBe(0);
    expect(compareMoney('99.9999', '100.0000')).toBe(-1);
    expect(compareMoney('100.0001', '100.0000')).toBe(1);
    expect(isPositiveMoney('0.0001')).toBe(true);
    expect(isPositiveMoney('0')).toBe(false);
    expect(isZeroMoney('0.0000')).toBe(true);

    expect(() => assertPositiveMoney('0')).toThrow();
    expect(() => assertPositiveMoney('-5.00')).toThrow();
    expect(() => assertNonNegativeMoney('-0.01')).toThrow();
    expect(assertNonNegativeMoney('0')).toBe('0.0000');
  });

  it('rejects non-string or invalid numeric representations', () => {
    expect(() => parseMoney('')).toThrow();
    expect(() => parseMoney('NaN')).toThrow();
    expect(() => parseMoney('Infinity')).toThrow();
    expect(() => parseMoney('1e5')).toThrow();
    expect(() => parseMoney('12.34abc')).toThrow();
    expect(() => parseMoney(100 as unknown as string)).toThrow();
  });
});
