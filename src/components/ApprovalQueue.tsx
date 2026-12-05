'use client';
import Link from 'next/link';
import { useOptimistic, useState, useTransition } from 'react';
import { approveManyAction, decideAction } from '@/app/(app)/entries/actions';
import { toast } from './toast';

export type QueueRow = {
  id: number; serial_no: number | null; txn_date: string; type_label: string; project: string | null; particular: string | null;
  payer: string | null; amount: string; creator: string | null;
};

type Mark = { id: number; to: 'approved' | 'rejected' } | { ids: number[]; to: 'approved' };

/** Approve / reject with optimistic updates: the row changes at once and is put back if the server refuses. */
export function ApprovalQueue({ rows }: { rows: QueueRow[] }) {
  const [marks, mark] = useOptimistic<Record<number, 'approved' | 'rejected'>, Mark>({}, (s, m) =>
    'ids' in m ? { ...s, ...Object.fromEntries(m.ids.map((i) => [i, m.to])) } : { ...s, [m.id]: m.to });
  const [sel, setSel] = useState<Set<number>>(() => new Set());
  const open = rows.filter((r) => !marks[r.id]);
  const allOn = open.length > 0 && open.every((r) => sel.has(r.id));
  const toggle = (id: number) => setSel((x) => { const n = new Set(x); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const approveSelected = () => {
    const ids = open.filter((r) => sel.has(r.id)).map((r) => r.id);
    if (!ids.length) return;
    start(async () => {
      mark({ ids, to: 'approved' });
      let res;
      try { res = await approveManyAction(ids); } catch (e: any) { res = { approved: [], failed: ids.map((id) => ({ id, error: e?.message || 'The server did not answer.' })) }; }
      setSel(new Set());
      if (res.approved.length) toast.ok(`Approved ${res.approved.length} entr${res.approved.length === 1 ? 'y' : 'ies'}`);
      if (res.failed.length) toast.err(`${res.failed.length} not approved: ${res.failed.slice(0, 3).map((f) => `#${rows.find((r) => r.id === f.id)?.serial_no ?? f.id} ${f.error}`).join('; ')}`);
    });
  };
  const [, start] = useTransition();

  const decide = (r: QueueRow, to: Mark['to'], reason?: string) =>
    start(async () => {
      mark({ id: r.id, to });
      let res;
      try {
        res = await decideAction(r.id, to === 'approved' ? 'approve' : 'reject', reason);
      } catch (e: any) {
        res = { error: e?.message || 'The server did not answer.' };
      }
      // when the transition ends without the row having left the list, useOptimistic puts it back as it was
      if (res.error) toast.err(`Entry #${r.serial_no ?? r.id} was not ${to}: ${res.error}`);
      else toast.ok(`${res.ok} · entry #${r.serial_no ?? r.id}`);
    });

  return (
    <>
    <div className="bulkbar">
      <label className="check"><input type="checkbox" checked={allOn} onChange={() => setSel(allOn ? new Set() : new Set(open.map((r) => r.id)))} aria-label="Select all on this page" /> Select all on this page</label>
      <button type="button" className="small" disabled={!open.some((r) => sel.has(r.id))} onClick={approveSelected}>Approve selected ({open.filter((r) => sel.has(r.id)).length})</button>
    </div>
    <div className="tablewrap sticky"><table>
      <thead><tr><th aria-label="Select" /><th>Entry</th><th>Date</th><th>Type</th><th>Project</th><th className="wrap">Particular</th><th className="num">AED</th><th>Made by</th><th>Decision</th></tr></thead>
      <tbody>{rows.map((t) => {
        const m = marks[t.id];
        return (
          <tr key={t.id} className={m ? `optimistic ${m}` : undefined}>
            <td>{!m && <input type="checkbox" checked={sel.has(t.id)} onChange={() => toggle(t.id)} aria-label={`Select entry ${t.serial_no}`} />}</td>
            <td><Link prefetch={false} href={`/entries/${t.id}`}>#{t.serial_no}</Link></td><td>{t.txn_date}</td><td>{t.type_label}</td><td>{t.project ?? '—'}</td>
            <td className="wrap">{t.particular}{t.payer && <div className="muted small">{t.payer}</div>}</td>
            <td className="num">{t.amount}</td><td>{t.creator}</td>
            <td>
              {m ? (
                <span className={`badge b-${m}`}><span className="spin" aria-hidden style={{ width: '.8em', height: '.8em', marginRight: 4 }} />{m === 'approved' ? 'Approved' : 'Rejected'}</span>
              ) : (
                <div className="decide">
                  <button type="button" className="small" onClick={() => decide(t, 'approved')}>Approve</button>
                  <form className="decide" data-feedback="off" onSubmit={(e) => {
                    e.preventDefault();
                    const reason = String(new FormData(e.currentTarget).get('reason') || '').trim();
                    decide(t, 'rejected', reason);
                  }}>
                    <input name="reason" placeholder="Reason to reject" required minLength={3} aria-label={`Reason to reject entry ${t.serial_no}`} />
                    <button className="small danger">Reject</button>
                  </form>
                </div>
              )}
            </td>
          </tr>
        );
      })}</tbody>
    </table></div>
    </>
  );
}
