import Link from 'next/link';
import { cache, Suspense } from 'react';
import { requireUser } from '@/lib/auth';
import { accountBalances, partnerSettlement, pendingByType, pendingCount, projectTotals, receivableTotals } from '@/lib/ledger';
import { canSeeCompany } from '@/lib/perms';

import { fmtAmt } from '@/lib/format';
import type { User } from '@/lib/types';
import { Money, PageHead, SkeletonCards, SkeletonTable, Stat } from '@/components/ui';

// Each section loads on its own and shows its own skeleton: the company balance appears first, and a slow
// section never holds up the others. Totals are SUM/GROUP BY queries in the database. Within one request a
// query shared by two sections runs once.
const settlement = cache((u: User) => partnerSettlement(u));
const projects = cache((u: User) => projectTotals(u));
const receivables = cache((u: User) => receivableTotals(u));

export default async function Dashboard() {
  const u = await requireUser();
  const company = canSeeCompany(u);
  return (
    <>
      <PageHead title="Dashboard" sub="All figures in AED. Only approved entries are counted." />
      {company ? (
        <Suspense fallback={<div className="card stat hero skhero" aria-busy="true"><span className="sk short" /><span className="sk big" /></div>}>
          <Balances />
        </Suspense>
      ) : (
        <div className="alert info">You have access to selected projects only, so company bank balances are not shown.</div>
      )}
      <Suspense fallback={<SkeletonCards n={4} />}><KeyFigures u={u} /></Suspense>
      <Suspense fallback={null}><PendingWarning u={u} /></Suspense>
      <h2>Projects</h2>
      <Suspense fallback={<SkeletonTable rows={4} cols={8} />}><ProjectTable u={u} /></Suspense>
      <div className="grid g2">
        <div>
          <h2>Receivables by client</h2>
          <Suspense fallback={<SkeletonTable rows={3} cols={4} />}><Receivables u={u} /></Suspense>
        </div>
        <div>
          <h2>Partners across all projects</h2>
          <Suspense fallback={<SkeletonTable rows={2} cols={4} />}><Partners u={u} company={company} /></Suspense>
        </div>
      </div>
    </>
  );
}

async function Balances() {
  const accounts = (await accountBalances()).filter((a) => a.active);
  const sum = (k?: string) => accounts.filter((a) => !k || a.kind === k).reduce((s, a) => s + a.balance, 0);
  return (
    <div className="card stat hero">
      <div className="label">Company bank + cash balance</div>
      <div className="value">AED {fmtAmt(sum())}</div>
      <div className="sub">
        <span>Bank: <strong>{fmtAmt(sum('bank'))}</strong></span>
        <span>Cash: <strong>{fmtAmt(sum('cash'))}</strong></span>
        {accounts.map((a) => (
          <Link key={a.id} href={`/accounts/${a.id}`} style={{ color: '#fff' }}>{a.name}: <strong>{fmtAmt(a.balance)}</strong></Link>
        ))}
      </div>
    </div>
  );
}

async function KeyFigures({ u }: { u: User }) {
  const [recv, settle, pending] = await Promise.all([receivables(u), settlement(u), pendingCount(u)]);
  const outstanding = recv.reduce((s, r) => s + r.outstanding, 0);
  return (
    <div className="grid g4">
      <Stat label="Receivables outstanding" value={<Money v={outstanding} />}><div className="muted small">{recv.filter((r) => r.outstanding > 0.004).length} client(s) owe money</div></Stat>
      {settle.rows.map((p) => (
        <Stat key={p.partner_id} label={`Balance to pay · ${p.partner}`} value={<Money v={p.balance} />}>
          <div className="muted small">Undistributed awaiting decision: {fmtAmt(p.undistributed)}</div>
        </Stat>
      ))}
      <Stat label="Pending approvals" value={pending}>
        <Link className="small" href="/approvals">Open the approval queue →</Link>
      </Stat>
    </div>
  );
}

async function PendingWarning({ u }: { u: User }) {
  const rows = await pendingByType(u);
  if (!rows.length) return null;
  return (
    <div className="alert warn">
      <strong>Pending, not counted yet:</strong>{' '}
      {rows.map((p) => `${p.n} ${p.type} (${fmtAmt(p.amt)})`).join(' · ')}
    </div>
  );
}

async function ProjectTable({ u }: { u: User }) {
  const rows = await projects(u);
  const tot = rows.reduce(
    (t, p) => ({ sales: t.sales + p.sales, received: t.received + p.received, outstanding: t.outstanding + p.outstanding, costs: t.costs + p.costs, net: t.net + p.net_profit }),
    { sales: 0, received: 0, outstanding: 0, costs: 0, net: 0 },
  );
  return (
    <div className="tablewrap">
      <table>
        <thead><tr><th>Project</th><th>Client</th><th className="num">Sales</th><th className="num">Received</th><th className="num">Outstanding</th><th className="num">Costs</th><th className="num">Net profit</th><th>Pending</th></tr></thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.project_id}>
              <td><Link href={`/projects/${p.project_id}`}>{p.name}</Link> {p.status === 'closed' && <span className="badge b-muted">Closed</span>}</td>
              <td>{p.client}</td>
              <td className="num"><Money v={p.sales} /></td>
              <td className="num"><Money v={p.received} /></td>
              <td className="num"><Money v={p.outstanding} /></td>
              <td className="num"><Money v={p.costs} /></td>
              <td className="num"><Money v={p.net_profit} /></td>
              <td>{p.pending > 0 ? <span className="badge b-pending">{p.pending}</span> : ''}</td>
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={8} className="muted">No projects yet.</td></tr>}
        </tbody>
        <tfoot><tr><td colSpan={2}>Total</td><td className="num"><Money v={tot.sales} /></td><td className="num"><Money v={tot.received} /></td><td className="num"><Money v={tot.outstanding} /></td><td className="num"><Money v={tot.costs} /></td><td className="num"><Money v={tot.net} /></td><td /></tr></tfoot>
      </table>
    </div>
  );
}

async function Receivables({ u }: { u: User }) {
  const recv = await receivables(u);
  return (
    <div className="tablewrap"><table>
      <thead><tr><th>Client</th><th className="num">Sales</th><th className="num">Received</th><th className="num">Outstanding</th></tr></thead>
      <tbody>{recv.map((r) => (
        <tr key={r.client_id}><td>{r.client}</td><td className="num"><Money v={r.sales} /></td><td className="num"><Money v={r.received} /></td><td className="num"><Money v={r.outstanding} strong /></td></tr>
      ))}
      {!recv.length && <tr><td colSpan={4} className="muted">No sales yet.</td></tr>}</tbody>
    </table></div>
  );
}

async function Partners({ u, company }: { u: User; company: boolean }) {
  const settle = await settlement(u);
  return (
    <div className="tablewrap"><table>
      <thead><tr><th>Partner</th><th className="num">Total due</th><th className="num">Withdrawn</th><th className="num">Balance to pay</th></tr></thead>
      <tbody>{settle.rows.map((p) => (
        <tr key={p.partner_id}><td>{company ? <Link href={`/partners/${p.partner_id}`}>{p.partner}</Link> : p.partner}</td><td className="num"><Money v={p.total_due} /></td><td className="num"><Money v={p.withdrawn} /></td><td className="num"><Money v={p.balance} strong /></td></tr>
      ))}</tbody>
    </table></div>
  );
}
