import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { accountBalances, partnerSettlement, pendingCount, projectTotals, receivables } from '@/lib/ledger';
import { canSeeCompany } from '@/lib/perms';
import { fmtAmt } from '@/lib/format';
import { Money, PageHead, Stat } from '@/components/ui';
import { q } from '@/lib/db';
import { projectFilter } from '@/lib/perms';

export default async function Dashboard() {
  const u = await requireUser();
  const company = canSeeCompany(u);
  const [accounts, projects, recv, settle, pending] = await Promise.all([
    company ? accountBalances() : Promise.resolve([]),
    projectTotals(u),
    receivables(u),
    partnerSettlement(u),
    pendingCount(u),
  ]);
  const params: unknown[] = [];
  const pf = projectFilter(u, 't.project_id', params);
  const pendingByType = await q<{ type: string; n: number; amt: number }>(
    `SELECT type, COUNT(*)::int AS n, SUM(amount) AS amt FROM transactions t WHERE status='pending' AND ${pf} GROUP BY type ORDER BY type`, params);
  const cashTotal = accounts.filter((a) => a.active).reduce((s, a) => s + a.balance, 0);
  const outstanding = recv.reduce((s, r) => s + r.outstanding, 0);
  const tot = projects.reduce(
    (t, p) => ({ sales: t.sales + p.sales, received: t.received + p.received, outstanding: t.outstanding + p.outstanding, costs: t.costs + p.costs, net: t.net + p.net_profit }),
    { sales: 0, received: 0, outstanding: 0, costs: 0, net: 0 },
  );
  return (
    <>
      <PageHead title="Dashboard" sub="All figures in AED. Only approved entries are counted." />
      {company ? (
        <div className="card stat hero">
          <div className="label">Company bank + cash balance</div>
          <div className="value">AED {fmtAmt(cashTotal)}</div>
          <div className="sub">
            {accounts.filter((a) => a.active).map((a) => (
              <Link key={a.id} href={`/accounts/${a.id}`} style={{ color: '#fff' }}>{a.name}: <strong>{fmtAmt(a.balance)}</strong></Link>
            ))}
          </div>
        </div>
      ) : (
        <div className="alert info">You have access to selected projects only, so company bank balances are not shown.</div>
      )}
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

      {pendingByType.length > 0 && (
        <div className="alert warn">
          <strong>Pending, not counted yet:</strong>{' '}
          {pendingByType.map((p) => `${p.n} ${p.type} (${fmtAmt(p.amt)})`).join(' · ')}
        </div>
      )}

      <h2>Projects</h2>
      <div className="tablewrap">
        <table>
          <thead><tr><th>Project</th><th>Client</th><th className="num">Sales</th><th className="num">Received</th><th className="num">Outstanding</th><th className="num">Costs</th><th className="num">Net profit</th><th>Pending</th></tr></thead>
          <tbody>
            {projects.map((p) => (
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
          </tbody>
          <tfoot><tr><td colSpan={2}>Total</td><td className="num"><Money v={tot.sales} /></td><td className="num"><Money v={tot.received} /></td><td className="num"><Money v={tot.outstanding} /></td><td className="num"><Money v={tot.costs} /></td><td className="num"><Money v={tot.net} /></td><td /></tr></tfoot>
        </table>
      </div>

      <div className="grid g2">
        <div>
          <h2>Receivables by client</h2>
          <div className="tablewrap"><table>
            <thead><tr><th>Client</th><th className="num">Sales</th><th className="num">Received</th><th className="num">Outstanding</th></tr></thead>
            <tbody>{recv.map((r) => (
              <tr key={r.client_id}><td>{r.client}</td><td className="num"><Money v={r.sales} /></td><td className="num"><Money v={r.received} /></td><td className="num"><Money v={r.outstanding} strong /></td></tr>
            ))}
            {!recv.length && <tr><td colSpan={4} className="muted">No sales yet.</td></tr>}</tbody>
          </table></div>
        </div>
        <div>
          <h2>Partners across all projects</h2>
          <div className="tablewrap"><table>
            <thead><tr><th>Partner</th><th className="num">Total due</th><th className="num">Withdrawn</th><th className="num">Balance to pay</th></tr></thead>
            <tbody>{settle.rows.map((p) => (
              <tr key={p.partner_id}><td>{company ? <Link href={`/partners/${p.partner_id}`}>{p.partner}</Link> : p.partner}</td><td className="num"><Money v={p.total_due} /></td><td className="num"><Money v={p.withdrawn} /></td><td className="num"><Money v={p.balance} strong /></td></tr>
            ))}</tbody>
          </table></div>
        </div>
      </div>
    </>
  );
}
