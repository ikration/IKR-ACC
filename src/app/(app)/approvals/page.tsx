import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { q } from '@/lib/db';
import { txnSelect } from '@/lib/queries';
import { ApprovalQueue, type QueueRow } from '@/components/ApprovalQueue';
import { autoApproves, canCheck, canMake, projectFilter } from '@/lib/perms';
import { approveMyPendingAction } from '../entries/actions';
import { fmtAmt, fmtDate, TYPE_LABELS } from '@/lib/format';
import { Flash, PageHead, Pager, Status } from '@/components/ui';

export default async function Approvals({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const u = await requireUser();
  const sp = await searchParams;
  const params: unknown[] = [];
  const pf = projectFilter(u, 't.project_id', params);
  params.push(u.id);
  const me = `$${params.length}`;
  const waitingWhere = `t.status='pending' AND t.created_by IS DISTINCT FROM ${me} AND ${pf}`;
  const page = Math.max(1, Math.floor(Number(sp.page)) || 1);
  // one page (50, oldest first) of the waiting entries, their count, and my own open entries, in parallel
  const [toCheck, waiting, mine] = await Promise.all([
    canCheck(u) ? q<any>(`${txnSelect(`(SELECT t.* FROM transactions t WHERE ${waitingWhere} ORDER BY t.created_at, t.id LIMIT 50 OFFSET ${(page - 1) * 50})`)} ORDER BY t.created_at, t.id`, params) : Promise.resolve([]),
    canCheck(u) ? q<{ n: number }>(`SELECT COUNT(*)::int AS n FROM transactions t WHERE ${waitingWhere}`, params) : Promise.resolve([{ n: 0 }]),
    canMake(u) ? q<any>(`${txnSelect(`(SELECT t.* FROM transactions t WHERE t.created_by=$1 AND t.status IN ('pending','rejected') ORDER BY t.status DESC, t.created_at DESC LIMIT 100)`)} ORDER BY t.status DESC, t.created_at DESC`, [u.id]) : Promise.resolve([]),
  ]);
  const queue: QueueRow[] = toCheck.map((t: any) => ({
    id: t.id, serial_no: t.serial_no, txn_date: fmtDate(t.txn_date), type_label: TYPE_LABELS[t.type], project: t.project, particular: t.particular,
    payer: t.paid_by ? (t.paid_by === 'company' ? `Company · ${t.account}` : `${t.partner} · ${t.method ?? ''}`) : null, amount: fmtAmt(t.amount), creator: t.creator,
  }));
  return (
    <>
      <PageHead title="Approvals" sub="Checkers approve or reject entries made by makers. A maker cannot approve their own entry. Entries made by an admin are approved when saved." />
      <Flash sp={sp} />
      {canCheck(u) && (
        <>
          <h2>Waiting for your check ({waiting[0].n})</h2>
          {!queue.length ? <div className="card muted">Nothing to check. 🎉</div> : <ApprovalQueue rows={queue} />}
          <Pager page={page} pages={Math.max(1, Math.ceil(waiting[0].n / 50))} count={waiting[0].n} sp={sp} base="/approvals" />
        </>
      )}
      {canMake(u) && (
        <>
          <h2>My pending and rejected entries ({mine.length})</h2>
          {autoApproves(u) && mine.some((t) => t.status === 'pending') && (
            <form action={approveMyPendingAction} className="card">
              <p style={{ marginTop: 0 }}>These entries were saved as pending before admin entries were approved at once. As an admin you can approve them now. Each approval is recorded in the audit log.</p>
              <button data-busy-text="Approving…">Approve my pending entries ({mine.filter((t) => t.status === 'pending').length})</button>
            </form>
          )}
          {!mine.length ? <div className="card muted">None.</div> : (
            <div className="tablewrap"><table>
              <thead><tr><th>Entry</th><th>Date</th><th>Type</th><th>Project</th><th className="wrap">Particular</th><th className="num">AED</th><th>Status</th><th className="wrap">Rejection reason</th></tr></thead>
              <tbody>{mine.map((t) => (
                <tr key={t.id} className={t.status}>
                  <td><Link prefetch={false} href={`/entries/${t.id}`}>#{t.serial_no}</Link></td><td>{fmtDate(t.txn_date)}</td><td>{TYPE_LABELS[t.type]}</td><td>{t.project ?? '—'}</td>
                  <td className="wrap">{t.particular}</td><td className="num">{fmtAmt(t.amount)}</td><td><Status s={t.status} /></td><td className="wrap">{t.reject_reason}</td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </>
      )}
      {!canCheck(u) && !canMake(u) && <div className="card muted">Your role does not take part in approvals.</div>}
    </>
  );
}
