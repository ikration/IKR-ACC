export const r2 = (n: number) => Math.sign(n) * Math.round(Math.abs(n) * 100 + 1e-9) / 100;

export function fmtAmt(n: number | null | undefined): string {
  if (n == null || Number.isNaN(Number(n))) return '—';
  const v = r2(Number(n));
  const s = Math.abs(v).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return (v < 0 ? '-' : '') + s;
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** 2026-01-21 -> 21-Jan-26, like the portal. */
export function fmtDate(d: string | null | undefined): string {
  if (!d) return '—';
  const m = String(d).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return String(d);
  return `${m[3]}-${MON[Number(m[2]) - 1]}-${m[1].slice(2)}`;
}

export const isoDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const TYPE_LABELS: Record<string, string> = {
  sale: 'Sale', receipt: 'Receipt', purchase: 'Purchase', expense: 'Expense', undistributed: 'Undistributed Exp',
  withdrawal: 'Withdrawal', capital: 'Capital Invested', transfer: 'Bank/Cash Transfer',
};

/** The 8 entry types with a short description, as in the portal's Add Entry menu. */
export const ENTRY_TYPES: [string, string, string][] = [
  ['sale', 'Sale', 'Invoice to a client'],
  ['receipt', 'Receipt', 'Money received from a client'],
  ['purchase', 'Purchase Cost', 'Direct project cost'],
  ['expense', 'Expense', 'Paid by a partner or the company'],
  ['undistributed', 'Undistributed Expense', 'Kept out of the split until agreed'],
  ['withdrawal', 'Withdrawal', 'Partner takes money out'],
  ['capital', 'Capital Invested', 'Partner puts money in'],
  ['transfer', 'Bank/Cash Transfer', 'Between company accounts'],
];

/** 12,345.67 -> "12.3K", 1,250,000 -> "1.25M": for chart labels and small tiles. */
export function fmtCompact(n: number | null | undefined): string {
  const v = Number(n ?? 0), a = Math.abs(v), sign = v < 0 ? '-' : '';
  if (a >= 1e6) return `${sign}${(a / 1e6).toFixed(a >= 1e7 ? 1 : 2).replace(/\.?0+$/, '')}M`;
  if (a >= 1e3) return `${sign}${(a / 1e3).toFixed(a >= 1e4 ? 0 : 1).replace(/\.0$/, '')}K`;
  return `${sign}${Math.round(a)}`;
}

/** Whole-number amount for big headline figures: 12,346 */
export const fmtWhole = (n: number | null | undefined) => {
  const v = Math.round(Number(n ?? 0));
  return (v < 0 ? '-' : '') + Math.abs(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
};

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** A list section heading for a date: Today, Yesterday, Mon 4 Dec, or 4 Dec 2025 in another year. */
export function dayLabel(d: string, today = new Date()): string {
  const m = d.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return d;
  const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const t0 = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const diff = Math.round((t0.getTime() - dt.getTime()) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  const md = `${dt.getDate()} ${MON[dt.getMonth()]}`;
  return dt.getFullYear() === today.getFullYear() ? `${DAYS[dt.getDay()]} ${md}` : `${md} ${dt.getFullYear()}`;
}

/** Change from b to a in percent, or null when there is nothing to compare with. */
export const pctChange = (a: number, b: number) => (Math.abs(b) > 0.004 ? ((a - b) / Math.abs(b)) * 100 : null);
