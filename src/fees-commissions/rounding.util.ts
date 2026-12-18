/**
 * Rounds a non-negative number to 2 decimal places using ROUND_HALF_UP
 * (halfway values >= 0.5 in the 3rd decimal place round away from zero).
 */
export function roundHalfUp2(value: number): number {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`Expected non-negative finite number, got: ${value}`);
  }
  const scaled = value * 100;
  const integerPart = Math.floor(scaled);
  const fraction = scaled - integerPart;
  // Floating-point guard for exact halves like 1.005 * 100 = 100.49999999999999
  const roundedCents =
    fraction + 1e-9 >= 0.5 ? integerPart + 1 : integerPart;
  return roundedCents / 100;
}

export function addMoney2(a: number, b: number): number {
  return (Math.round(a * 100) + Math.round(b * 100)) / 100;
}
