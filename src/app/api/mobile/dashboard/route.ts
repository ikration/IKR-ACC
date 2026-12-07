import { accountBalances, partnerSettlement, pendingCount, projectTotals, receivableTotals } from '@/lib/ledger';
import { canSeeCompany } from '@/lib/perms';
import { mobileUser, route } from '@/lib/mobileapi';
import { cachedMonthlyTotals, fillMonths } from '@/lib/reports';
import { periodRange } from '@/lib/period';
import { pageTxns } from '@/lib/queries';

/**
 * Everything the app's home screen shows, in one response (each part is cached like on the web): balances,
 * receivables, partner balances, pending count, projects, the last 6 months of income and costs, this month against
 * last month, and the latest entries.
 */
export const GET = route('dashboard', async () => {
  const u = await mobileUser();
  const company = canSeeCompany(u);
  const now = new Date(), start = new Date(now.getFullYear(), now.getMonth() - 5, 1);
  const six = { from: `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-01`, to: periodRange('this-month')!.to };
  const [accounts, recv, settle, pending, projects, months, recent] = await Promise.all([
    company ? accountBalances() : Promise.resolve(null), receivableTotals(u), partnerSettlement(u), pendingCount(u), projectTotals(u),
    cachedMonthlyTotals(u, { from: six.from, to: six.to }), pageTxns(u, { sort: 'date', dir: 'desc' }, 1),
  ]);
  // this month so far against the same days of last month (a fair comparison early in the month)
  const lm = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const lmEnd = new Date(now.getFullYear(), now.getMonth(), 0).getDate();
  const ymd = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const [lastMtd] = await cachedMonthlyTotals(u, { from: ymd(lm.getFullYear(), lm.getMonth(), 1), to: ymd(lm.getFullYear(), lm.getMonth(), Math.min(now.getDate(), lmEnd)) });
  const trend = fillMonths(months, six.from, six.to).slice(-6);
  const cur = trend[trend.length - 1], prev = lastMtd;
  const active = accounts?.filter((a) => a.active) ?? null;
  const sum = (k?: string) => (active ?? []).filter((a) => !k || a.kind === k).reduce((s, a) => s + Number(a.balance), 0);
  return {
    company: active && {
      total: sum(), bank: sum('bank'), cash: sum('cash'),
      accounts: active.map((a) => ({ id: a.id, name: a.name, kind: a.kind, balance: Number(a.balance) })),
    },
    receivables: {
      outstanding: recv.reduce((s, r) => s + Number(r.outstanding), 0),
      owing: recv.filter((r) => Number(r.outstanding) > 0.004).length,
      clients: recv.map((r) => ({ id: r.client_id, name: r.client, sales: Number(r.sales), received: Number(r.received), outstanding: Number(r.outstanding) })),
    },
    partners: settle.rows.map((p) => ({
      id: p.partner_id, name: p.partner, totalDue: Number(p.total_due), withdrawn: Number(p.withdrawn), balance: Number(p.balance), undistributed: Number(p.undistributed),
    })),
    pending,
    trend: trend.map((m) => ({ month: m.month, label: m.label, sales: m.sales, costs: m.costs, net: m.net, receipts: m.receipts })),
    month: cur && { sales: cur.sales, costs: cur.costs, net: cur.net, receipts: cur.receipts, prevSales: prev?.sales ?? 0, prevCosts: prev?.costs ?? 0, prevNet: prev?.net ?? 0 },
    recent: recent.rows.slice(0, 6),
    projects: projects.map((p) => ({
      id: p.project_id, code: p.code, name: p.name, client: p.client, status: p.status, segment: p.segment,
      sales: Number(p.sales), received: Number(p.received), outstanding: Number(p.outstanding), costs: Number(p.costs), net: Number(p.net_profit), pending: Number(p.pending),
    })),
  };
});
