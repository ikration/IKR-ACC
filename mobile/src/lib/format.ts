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
