import { FilterForm } from '@/components/FilterForm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { q1 } from '@/lib/db';
import { canSeeCompany } from '@/lib/perms';
import { settlementByProject } from '@/lib/partners';
import { listTxns } from '@/lib/queries';
import { Money, PageHead, Stat, TxnTable } from '@/components/ui';
import { canAddEntry } from '@/lib/perms';
import { AddEntryMenu } from '@/components/AddEntryMenu';

import { date } from '@/components/Filters';

export default async function PartnerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const u = await requireUser();
  if (!canSeeCompany(u)) notFound();
  const { id } = await params;
  if (!/^\d{1,9}$/.test(id)) notFound();
  const sp = await searchParams;
  const partner = await q1<any>('SELECT * FROM partners WHERE id=$1', [Number(id)]);
  if (!partner) notFound();
  const f = { from: date(sp.from), to: date(sp.to) };
  const { all, byProject } = await settlementByProject(u, f);
  const me = all.rows.find((r) => r.partner_id === partner.id)!;
  const undist = (await listTxns(u, { type: 'undistributed', partnerId: partner.id, status: 'approved', ...f })).filter((t) => !t.moved_to_txn_id);
  const withdrawals = await listTxns(u, { type: 'withdrawal', partnerId: partner.id, ...f });
  const L: [keyof typeof me, string][] = [['earnings', 'Earnings'], ['cost_share', 'Cost share'], ['net_earnings', 'Net earnings'], ['paid_personally', 'Paid personally'], ['capital', 'Capital'], ['total_due', 'Total due'], ['withdrawn', 'Withdrawn'], ['balance', 'Balance to pay'], ['undistributed', 'Undistributed']];
  return (
    <>
      <PageHead title={`${partner.name} — statement`} sub="Across all projects. Only approved entries count.">
        <Link className="btn secondary" href={`/reports/partner-settlement?partner=${partner.id}`}>Export…</Link>
        {canAddEntry(u) && <AddEntryMenu query={`partner=${partner.id}&paid_by=partner`} types={['purchase', 'expense', 'undistributed', 'withdrawal', 'capital']} />}
      </PageHead>
      <FilterForm>
        <div className="field"><label>From</label><input type="date" name="from" defaultValue={sp.from} /></div>
        <div className="field"><label>To</label><input type="date" name="to" defaultValue={sp.to} /></div>
        <button>Apply</button>
      </FilterForm>
      <div className="grid g4">
        <Stat label="Total due" value={<Money v={me.total_due} />} />
        <Stat label="Withdrawn" value={<Money v={me.withdrawn} />} />
        <Stat label="Balance to pay" value={<Money v={me.balance} />} className="hero" />
        <Stat label="Undistributed awaiting decision" value={<Money v={me.undistributed} />} />
      </div>
      <h2>By project</h2>
      <div className="tablewrap"><table>
        <thead><tr><th>Project</th>{L.map(([, l]) => <th key={l} className="num">{l}</th>)}</tr></thead>
        <tbody>{byProject.map((b) => {
          const r = b.rows.find((x) => x.partner_id === partner.id)!;
          return <tr key={b.project_id ?? 0}><td>{b.project_id ? <Link href={`/projects/${b.project_id}`}>{b.project}</Link> : b.project}</td>{L.map(([k]) => <td key={k} className="num"><Money v={r[k] as number} /></td>)}</tr>;
        })}</tbody>
        <tfoot><tr><td>Total</td>{L.map(([k]) => <td key={k} className="num"><Money v={me[k] as number} /></td>)}</tr></tfoot>
      </table></div>
      <h2>Undistributed expenses awaiting a decision</h2>
      <p className="muted small">Open an entry and use &quot;Create move request&quot; once both partners agree to share it. The move goes through maker-checker approval.</p>
      <TxnTable rows={undist} cols={['method', 'head', 'currency', 'comments']} showProject empty="Nothing awaiting a decision." />
      <h2>Withdrawals</h2>
      <TxnTable rows={withdrawals} cols={['account', 'comments']} showProject empty="No withdrawals." />
    </>
  );
}
