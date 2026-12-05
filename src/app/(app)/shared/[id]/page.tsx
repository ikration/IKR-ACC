import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { getSharedCost } from '@/lib/shared';
import { canCheck, canSeeProject } from '@/lib/perms';
import { fmtAmt, fmtDate, fmtDateTime } from '@/lib/format';
import { Flash, Money, PageHead, Status } from '@/components/ui';
import { approveSharedAction } from '../actions';

export default async function SharedCostPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const u = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  if (!/^\d{1,9}$/.test(id)) notFound();
  const sc = await getSharedCost(Number(id));
  if (!sc) notFound();
  const { head, parts } = sc;
  if (parts.some((p: any) => !canSeeProject(u, p.project_id))) notFound();
  const live = parts.filter((p: any) => p.status !== 'voided' && p.status !== 'rejected');
  const liveTotal = live.reduce((s: number, p: any) => s + p.amount, 0);
  const canApprove = canCheck(u) && parts.some((p: any) => p.status === 'pending' && p.created_by !== u.id);
  return (
    <>
      <PageHead title={`Shared cost #${head.id}`} sub={<>{head.particular || '—'} · {fmtDate(head.txn_date)} · {head.type === 'purchase' ? 'Purchase Cost' : 'Expense'}</>}>
        <Link className="btn secondary" href="/shared">All shared costs</Link>
      </PageHead>
      <Flash sp={sp} />
      <div className="grid g2">
        <div className="card">
          <dl className="kv">
            <dt>Bill total</dt><dd>{head.currency !== 'AED' ? <>{head.currency} {fmtAmt(head.foreign_amount)} @ {Number(head.exchange_rate)} = </> : null}<Money v={head.amount} strong /> AED</dd>
            <dt>Split</dt><dd>{head.split_method === 'equal' ? 'Equal' : head.split_method === 'percent' ? 'By percentage' : 'Fixed amounts'} across {parts.length} projects</dd>
            {head.comments && <><dt>Comments</dt><dd>{head.comments}</dd></>}
            <dt>Created</dt><dd>{head.creator} · {fmtDateTime(head.created_at)}</dd>
          </dl>
        </div>
        <div>
          {canApprove && (
            <form action={approveSharedAction} className="card">
              <input type="hidden" name="id" value={head.id} />
              <h3 style={{ marginTop: 0 }}>Check this shared cost</h3>
              <p className="small muted">Approves every pending share at once. To reject one share, open it below.</p>
              <button>Approve all shares</button>
            </form>
          )}
          {Math.abs(liveTotal - head.amount) > 0.005 && (
            <div className="alert warn">The active shares add up to AED {fmtAmt(liveTotal)}, not the bill total AED {fmtAmt(head.amount)}, because a share was edited, rejected or voided.</div>
          )}
        </div>
      </div>
      <h2>Shares by project</h2>
      <div className="tablewrap"><table>
        <thead><tr><th>Entry</th><th>Project</th><th>Head</th><th>Paid by</th>{head.currency !== 'AED' && <th className="num">Share ({head.currency})</th>}<th className="num">Share (AED)</th><th className="num">%</th><th>Status</th></tr></thead>
        <tbody>{parts.map((p: any) => (
          <tr key={p.id}>
            <td><Link href={`/entries/${p.id}`}>#{p.serial_no ?? p.id}</Link></td>
            <td><Link href={`/projects/${p.project_id}`}>{p.project}</Link></td>
            <td>{p.head}</td><td>{p.payer}</td>
            {head.currency !== 'AED' && <td className="num">{fmtAmt(p.foreign_amount)}</td>}
            <td className="num"><Money v={p.amount} /></td>
            <td className="num">{head.amount ? `${((p.amount / head.amount) * 100).toFixed(1)}%` : ''}</td>
            <td><Status s={p.status} /></td>
          </tr>
        ))}</tbody>
        <tfoot><tr><td colSpan={head.currency !== 'AED' ? 5 : 4}>Total</td><td className="num"><Money v={parts.reduce((s: number, p: any) => s + p.amount, 0)} /></td><td /><td /></tr></tfoot>
      </table></div>
    </>
  );
}
