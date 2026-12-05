/** Splitting one amount across projects (shared by the Shared Cost form preview and the server). */

export type SplitMethod = 'equal' | 'percent' | 'amount';

const r2 = (n: number) => (Math.sign(n) * Math.round(Math.abs(n) * 100 + 1e-9)) / 100;

/**
 * Splits `total` into one part per entry of `values`, to the cent, so the parts always add up exactly to `total`
 * (any rounding cent goes to the last part).
 *   equal:   values are ignored; every part is total / n
 *   percent: values are percentages and must add up to 100
 *   amount:  values are the amounts themselves and must add up to the total
 * Returns the parts or an error message.
 */
export function splitAmount(total: number, method: SplitMethod, values: number[]): { parts: number[] } | { error: string } {
  const n = values.length;
  if (n < 2) return { error: 'Choose at least two projects to share this cost.' };
  if (!(total > 0)) return { error: 'Amount must be more than zero.' };
  if (values.some((v) => !Number.isFinite(v) || v < 0)) return { error: 'Shares cannot be negative.' };
  let parts: number[];
  if (method === 'equal') {
    const each = Math.floor((total * 100) / n + 1e-9) / 100;
    parts = values.map(() => each);
  } else if (method === 'percent') {
    const sum = values.reduce((s, v) => s + v, 0);
    if (Math.abs(sum - 100) > 0.0001) return { error: `The percentages must add up to 100% (they add up to ${r2(sum)}%).` };
    parts = values.map((v) => r2((total * v) / 100));
  } else {
    const sum = values.reduce((s, v) => s + v, 0);
    if (Math.abs(sum - total) > 0.005) return { error: `The amounts must add up to the bill total ${r2(total).toFixed(2)} (they add up to ${r2(sum).toFixed(2)}).` };
    parts = values.map((v) => r2(v));
  }
  const rest = r2(total - parts.slice(0, -1).reduce((s, v) => s + v, 0));
  parts[n - 1] = rest;
  if (parts.some((p) => !(p > 0))) return { error: 'Every project must get more than zero. Remove a project that should not share this cost.' };
  return { parts };
}
