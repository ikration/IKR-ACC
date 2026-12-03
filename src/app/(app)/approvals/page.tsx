import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { q } from '@/lib/db';
import { TXN_SELECT } from '@/lib/queries';
import { canCheck, canMake, projectFilter } from '@/lib/perms';
import { fmtAmt, fmtDate, TYPE_LABELS } from '@/lib/format';
import { Flash, PageHead, Status } from '@/components/ui';
import { approveAction, rejectAction } from '../entries/actions';

export default async function Approvals({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const u = await requireUser();
  const sp = await searchParams;
  const params: unknown[] = [];
  const pf = projectFilter(u, 't.project_id', params);
  const pending = await q<any>(`${TXN_SELECT} WHERE t.status='pending' AND ${pf} ORDER BY t.created_at`, params);
  const toCheck = canCheck(u) ? pending.filter((t) => t.created_by !== u.id) : [];
  const mine = canMake(u) ? await q<any>(`${TXN_SELECT} WHERE t.created_by=$1 AND t.status IN ('pending','rejected') ORDER BY t.status DESC, t.created_at DESC`, [u.id]) : [];
  return (
    <>
      <PageHead title="Approvals" sub="Checkers approve or reject entries made by others. Nobody can approve their own entry." />
      <Flash sp={sp} />
      {canCheck(u) && (
        <>
          <h2>Waiting for your check ({toCheck.length})</h2>
          {!toCheck.length ? <div className="card muted">Nothing to check. 🎉</div> : (
            <div className="tablewrap"><table>
              <thead><tr><th>Entry</th><th>Date</th><th>Type</th><th>Project</th><th className="wrap">Particular</th><th className="num">AED</th><th>Made by</th><th>Decision</th></tr></thead>
              <tbody>{toCheck.map((t) => (
                <tr key={t.id}>
                  <td><Link href={`/entries/${t.id}`}>#{t.serial_no}</Link></td><td>{fmtDate(t.txn_date)}</td><td>{TYPE_LABELS[t.type]}</td><td>{t.project ?? '—'}</td>
                  <td className="wrap">{t.particular}{t.paid_by && <div className="muted small">{t.paid_by === 'company' ? `Company · ${t.account}` : `${t.partner} · ${t.method ?? ''}`}</div>}</td>
                  <td className="num">{fmtAmt(t.amount)}</td><td>{t.creator}</td>
                  <td>
                    <div className="inline-form">
                      <form action={approveAction}><input type="hidden" name="id" value={t.id} /><input type="hidden" name="back" value="/approvals" /><button className="small">Approve</button></form>
                      <form action={rejectAction} className="inline-form"><input type="hidden" name="id" value={t.id} /><input type="hidden" name="back" value="/approvals" />
                        <input name="reason" placeholder="Reason to reject" required minLength={3} style={{ minWidth: 150 }} /><button className="small danger">Reject</button></form>
                    </div>
                  </td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </>
      )}
      {canMake(u) && (
        <>
          <h2>My pending and rejected entries ({mine.length})</h2>
          {!mine.length ? <div className="card muted">None.</div> : (
            <div className="tablewrap"><table>
              <thead><tr><th>Entry</th><th>Date</th><th>Type</th><th>Project</th><th className="wrap">Particular</th><th className="num">AED</th><th>Status</th><th className="wrap">Rejection reason</th></tr></thead>
              <tbody>{mine.map((t) => (
                <tr key={t.id} className={t.status}>
                  <td><Link href={`/entries/${t.id}`}>#{t.serial_no}</Link></td><td>{fmtDate(t.txn_date)}</td><td>{TYPE_LABELS[t.type]}</td><td>{t.project ?? '—'}</td>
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
