/**
 * Period presets for reports and the dashboard ("This month", "Last quarter", "Year to date"...), the same set the
 * mobile app offers (mobile/src/lib/period.ts). Dates are local calendar dates as YYYY-MM-DD.
 */
export const PERIODS = [
  ['this-month', 'This month'],
  ['last-month', 'Last month'],
  ['this-quarter', 'This quarter'],
  ['last-quarter', 'Last quarter'],
  ['ytd', 'Year to date'],
  ['last-year', 'Last year'],
  ['last-12', 'Last 12 months'],
  ['all', 'All time'],
] as const;
export type PeriodKey = (typeof PERIODS)[number][0];

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const day = (y: number, m: number, d: number) => iso(new Date(y, m, d));

export function periodRange(key: string, today = new Date()): { from?: string; to?: string } | null {
  const y = today.getFullYear(), m = today.getMonth(), q = Math.floor(m / 3) * 3;
  switch (key) {
    case 'this-month': return { from: day(y, m, 1), to: day(y, m + 1, 0) };
    case 'last-month': return { from: day(y, m - 1, 1), to: day(y, m, 0) };
    case 'this-quarter': return { from: day(y, q, 1), to: day(y, q + 3, 0) };
    case 'last-quarter': return { from: day(y, q - 3, 1), to: day(y, q, 0) };
    case 'ytd': return { from: day(y, 0, 1), to: iso(today) };
    case 'last-year': return { from: day(y - 1, 0, 1), to: day(y - 1, 11, 31) };
    case 'last-12': return { from: day(y, m - 11, 1), to: day(y, m + 1, 0) };
    case 'all': return {};
    default: return null;
  }
}

/** The period of the same length just before from..to (for "vs previous period" columns). */
export function previousRange(from: string, to: string): { from: string; to: string } {
  const [fy, fm, fd] = from.split('-').map(Number), [ty, tm, td] = to.split('-').map(Number);
  const a = new Date(fy, fm - 1, fd), b = new Date(ty, tm - 1, td);
  // a range starting on the 1st (a month, a quarter, year to date) compares with the same days that many months
  // earlier: March 1–31 with February 1–28, Jan 1–Dec 6 with Jan 1–Dec 6 a year before
  if (fd === 1) {
    const months = (ty - fy) * 12 + (tm - fm) + 1;
    const end = new Date(ty, tm - 1 - months + 1, 0).getDate();
    return { from: day(fy, fm - 1 - months, 1), to: day(ty, tm - 1 - months, td === new Date(ty, tm, 0).getDate() ? end : Math.min(td, end)) };
  }
  const len = Math.round((b.getTime() - a.getTime()) / 86400000) + 1;
  return { from: iso(new Date(fy, fm - 1, fd - len)), to: iso(new Date(fy, fm - 1, fd - 1)) };
}

/** Which preset (if any) the from/to pair matches; for highlighting the chosen chip. */
export function matchPeriod(from?: string, to?: string, today = new Date()): string | null {
  for (const [k] of PERIODS) {
    const r = periodRange(k, today)!;
    if ((r.from ?? '') === (from ?? '') && (r.to ?? '') === (to ?? '')) return k;
  }
  return null;
}
