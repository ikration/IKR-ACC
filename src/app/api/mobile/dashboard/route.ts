import { accountBalances, partnerSettlement, pendingCount, projectTotals, receivableTotals } from '@/lib/ledger';
import { canSeeCompany } from '@/lib/perms';
import { mobileUser, route } from '@/lib/mobileapi';

/** Everything on the portal's dashboard, in one response (each part is cached like on the web). */
export const GET = route('dashboard', async () => {
  const u = await mobileUser();
  const company = canSeeCompany(u);
  const [accounts, recv, settle, pending, projects] = await Promise.all([
    company ? accountBalances() : Promise.resolve(null), receivableTotals(u), partnerSettlement(u), pendingCount(u), projectTotals(u),
  ]);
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
    projects: projects.map((p) => ({
      id: p.project_id, code: p.code, name: p.name, client: p.client, status: p.status, segment: p.segment,
      sales: Number(p.sales), received: Number(p.received), outstanding: Number(p.outstanding), costs: Number(p.costs), net: Number(p.net_profit), pending: Number(p.pending),
    })),
  };
});
