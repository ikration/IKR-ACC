const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** dd-mmm-yy, e.g. 03-Dec-26 */
export function fmtDate(d: string | Date | null | undefined): string {
  if (!d) return '';
  let y: number, m: number, day: number;
  if (typeof d === 'string') {
    const s = d.slice(0, 10);
    [y, m, day] = s.split('-').map(Number);
  } else {
    y = d.getFullYear();
    m = d.getMonth() + 1;
    day = d.getDate();
  }
  return `${String(day).padStart(2, '0')}-${MONTHS[m - 1]}-${String(y).slice(-2)}`;
}

export function fmtDateTime(d: string | Date | null | undefined): string {
  if (!d) return '';
  const dt = typeof d === 'string' ? new Date(d) : d;
  const dubai = new Date(dt.getTime() + 4 * 3600 * 1000); // UAE is UTC+4, no DST
  const iso = dubai.toISOString();
  return `${fmtDate(iso.slice(0, 10))} ${iso.slice(11, 16)}`;
}

/** Round half away from zero to 2 dp (same as Excel ROUND). */
export function r2(n: number): number {
  const s = Math.sign(n);
  return (s * Math.round(Math.abs(n) * 100 + 1e-9)) / 100;
}

/** 1,234.56 — never prints -0.00 */
export function fmtAmt(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return '';
  let v = r2(Number(n));
  if (Object.is(v, -0) || v === 0) v = 0;
  return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function fmtPct(n: number | null | undefined): string {
  if (n === null || n === undefined) return '';
  return `${Number(n).toLocaleString('en-US', { maximumFractionDigits: 4 })}%`;
}

export function todayISO(): string {
  const d = new Date(Date.now() + 4 * 3600 * 1000);
  return d.toISOString().slice(0, 10);
}

export const TYPE_LABELS: Record<string, string> = {
  sale: 'Sale',
  receipt: 'Receipt',
  purchase: 'Purchase',
  expense: 'Expense',
  undistributed: 'Undistributed Exp',
  withdrawal: 'Withdrawal',
  capital: 'Capital Invested',
  transfer: 'Bank/Cash Transfer',
};

export const TXN_TYPES = Object.keys(TYPE_LABELS) as Array<keyof typeof TYPE_LABELS>;
