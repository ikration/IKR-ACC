import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { listSharedCosts } from '@/lib/shared';
import { canAddEntry } from '@/lib/perms';
import { fmtAmt, fmtDate } from '@/lib/format';
import { Flash, Money, PageHead } from '@/components/ui';

export default async function SharedCosts({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const u = await requireUser();
  const sp = await searchParams;
  const rows = await listSharedCosts(u);
  return (
    <>
      <PageHead title="Shared Costs" sub="Bills used by several projects (cloud servers, subscriptions, tools), entered once and split so each project shows its true cost.">
        {canAddEntry(u) && <Link className="btn addbtn" href="/shared/new">+ New shared cost</Link>}
      </PageHead>
      <Flash sp={sp} />
      <div className="tablewrap"><table>
        <thead><tr><th>#</th><th>Date</th><th>Particular</th><th>Split</th><th className="wrap">Projects</th><th className="num">Bill</th><th className="num">Total (AED)</th><th>Status</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td><Link href={`/shared/${r.id}`}>#{r.id}</Link></td>
              <td>{fmtDate(r.txn_date)}</td>
              <td className="wrap"><Link href={`/shared/${r.id}`}><strong>{r.particular || '—'}</strong></Link></td>
              <td>{r.split_method === 'equal' ? 'Equal' : r.split_method === 'percent' ? 'By %' : 'Fixed amounts'}</td>
              <td className="wrap">{r.projects ?? '—'}</td>
              <td className="num">{r.currency !== 'AED' ? `${r.currency} ${fmtAmt(r.foreign_amount)}` : ''}</td>
              <td className="num"><Money v={r.amount} /></td>
              <td>{r.pending ? <span className="badge b-pending">{r.pending} of {r.n} pending</span> : <span className="badge b-approved">{r.n} entries</span>}</td>
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={8} className="muted">No shared costs yet. Use “New shared cost” for a bill that several projects use, for example one cloud server for 3 projects.</td></tr>}
        </tbody>
      </table></div>
    </>
  );
}
