import Decimal from 'decimal.js';

export type MoneyInput = string | Decimal;

export const MONEY_STORAGE_SCALE = 4;
export const MONEY_CURRENCY_SCALE = 2;

const STRICT_DECIMAL_PATTERN = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;

/**
 * Parses a strict decimal string or Decimal instance without ever using JS Number arithmetic.
 */
export function parseMoney(value: MoneyInput): Decimal {
  if (value instanceof Decimal) {
    if (!value.isFinite()) {
      throw new Error('Monetary value must be finite');
    }
    return value;
  }

  if (typeof value !== 'string') {
    throw new Error(
      'Monetary value must be a decimal string or Decimal instance',
    );
  }

  const trimmed = value.trim();
  if (!STRICT_DECIMAL_PATTERN.test(trimmed)) {
    throw new Error(`Invalid monetary value: "${value}"`);
  }

  const decimal = new Decimal(trimmed);
  if (!decimal.isFinite()) {
    throw new Error(`Monetary value must be finite: "${value}"`);
  }
  return decimal;
}

/**
 * Rounds a monetary amount using explicit ROUND_HALF_UP to the target scale.
 */
export function roundHalfUp(
  value: MoneyInput,
  scale: number = MONEY_CURRENCY_SCALE,
): string {
  return parseMoney(value)
    .toDecimalPlaces(scale, Decimal.ROUND_HALF_UP)
    .toFixed(scale);
}

/**
 * Normalizes a monetary value for PostgreSQL DECIMAL(19,4) storage.
 */
export function toStorageDecimal(value: MoneyInput): string {
  return roundHalfUp(value, MONEY_STORAGE_SCALE);
}

/**
 * Adds two exact decimal monetary values and returns a normalized DECIMAL(19,4) string.
 */
export function addMoney(
  a: MoneyInput,
  b: MoneyInput,
  scale: number = MONEY_STORAGE_SCALE,
): string {
  return parseMoney(a)
    .plus(parseMoney(b))
    .toDecimalPlaces(scale, Decimal.ROUND_HALF_UP)
    .toFixed(scale);
}

/**
 * Subtracts b from a using exact decimal arithmetic.
 */
export function subtractMoney(
  a: MoneyInput,
  b: MoneyInput,
  scale: number = MONEY_STORAGE_SCALE,
): string {
  return parseMoney(a)
    .minus(parseMoney(b))
    .toDecimalPlaces(scale, Decimal.ROUND_HALF_UP)
    .toFixed(scale);
}

/**
 * Sums a collection of monetary values using exact decimal arithmetic.
 */
export function sumMoney(
  values: MoneyInput[],
  scale: number = MONEY_STORAGE_SCALE,
): string {
  let acc = new Decimal(0);
  for (const val of values) {
    acc = acc.plus(parseMoney(val));
  }
  return acc.toDecimalPlaces(scale, Decimal.ROUND_HALF_UP).toFixed(scale);
}

/**
 * Computes percentage (e.g. "1.5" for 1.5%) of a monetary amount using ROUND_HALF_UP.
 */
export function percentageOf(
  amount: MoneyInput,
  percent: MoneyInput,
  scale: number = MONEY_CURRENCY_SCALE,
): string {
  return parseMoney(amount)
    .times(parseMoney(percent))
    .dividedBy(100)
    .toDecimalPlaces(scale, Decimal.ROUND_HALF_UP)
    .toFixed(scale);
}

/**
 * Compares two monetary values: -1 if a < b, 0 if a == b, 1 if a > b.
 */
export function compareMoney(a: MoneyInput, b: MoneyInput): number {
  return parseMoney(a).comparedTo(parseMoney(b));
}

export function isPositiveMoney(value: MoneyInput): boolean {
  return parseMoney(value).greaterThan(0);
}

export function isZeroMoney(value: MoneyInput): boolean {
  return parseMoney(value).isZero();
}

export function assertPositiveMoney(
  value: MoneyInput,
  label = 'amount',
): string {
  const parsed = parseMoney(value);
  if (!parsed.greaterThan(0)) {
    throw new Error(`${label} must be greater than zero`);
  }
  return toStorageDecimal(parsed);
}

export function assertNonNegativeMoney(
  value: MoneyInput,
  label = 'amount',
): string {
  const parsed = parseMoney(value);
  if (parsed.lessThan(0)) {
    throw new Error(`${label} must be greater than or equal to zero`);
  }
  return toStorageDecimal(parsed);
}
