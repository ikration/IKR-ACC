import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { q, q1 } from '@/lib/db';
import { TXN_SELECT } from '@/lib/queries';
import { autoApproves, canApproveTxn, canEditTxn, canMake, canSeeCompany, canSeeProject, canVoidTxn } from '@/lib/perms';
import { fmtAmt, fmtDate, fmtDateTime, TYPE_LABELS } from '@/lib/format';
import { Flash, Money, PageHead, Status } from '@/components/ui';
import { tradeLines, fmtQty } from '@/lib/trading';
import { approveAction, deleteEntryAction, moveAction, reconcileAction, rejectAction, voidAction } from '../actions';

export default async function EntryPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const u = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  if (!/^\d{1,9}$/.test(id)) notFound();
  const t = await q1<any>(`${TXN_SELECT} WHERE t.id=$1`, [Number(id)]);
  if (!t) notFound();
  if (!(t.project_id == null ? canSeeCompany(u) : canSeeProject(u, t.project_id))) notFound();
  const [files, log, users, costHeads] = await Promise.all([
    q<any>('SELECT id, filename, size, uploaded_at FROM attachments WHERE transaction_id=$1 ORDER BY id', [t.id]),
    q<any>(`SELECT l.*, u.name AS who FROM audit_log l LEFT JOIN users u ON u.id=l.user_id WHERE l.entity='transaction' AND l.entity_id=$1 ORDER BY l.at, l.id`, [String(t.id)]),
    q<any>('SELECT id, name FROM users'),
    q<any>(`SELECT id, name FROM heads WHERE category='cost' AND active ORDER BY name`),
  ]);
  const name = (uid: number | null) => users.find((x) => x.id === uid)?.name ?? '—';
  const companyMoney = (t.type === 'receipt' || t.type === 'capital' || t.type === 'withdrawal' || t.type === 'transfer' || t.paid_by === 'company');
  const source = t.source_txn_id ? await q1<any>('SELECT id, serial_no FROM transactions WHERE id=$1', [t.source_txn_id]) : null;
  const lines = t.type === 'sale' || t.type === 'purchase' ? await tradeLines(t.id) : [];
  const editable = canEditTxn(u, t) && !lines.length;
  const pendingMove = t.type === 'undistributed' ? await q1<any>(`SELECT id FROM transactions WHERE source_txn_id=$1 AND status='pending'`, [t.id]) : null;
  return (
    <>
      <PageHead title={`${TYPE_LABELS[t.type]} #${t.serial_no ?? t.id}`} sub={<>{t.project ?? 'Company level'} · <Status s={t.status} /> {t.imported && <span className="badge b-muted">{t.tag}</span>}</>}>
        {editable && <Link className="btn secondary" href={`/entries/${t.id}/edit`}>Edit</Link>}
        {canEditTxn(u, t) && <form action={deleteEntryAction} id="delete"><input type="hidden" name="id" value={t.id} /><button className="danger">Delete</button></form>}
        {t.project_id && <Link className="btn secondary" href={`/projects/${t.project_id}`}>Open project</Link>}
      </PageHead>
      <Flash sp={sp} />
      {t.status === 'pending' && <div className="alert warn">Pending: this entry does not count in balances or reports until a checker approves it.{t.created_by === u.id && (autoApproves(u) ? ' You entered it before admin entries were approved at once: approve it from Approvals with “Approve my pending entries”.' : ' You cannot approve your own entry.')}</div>}
      {t.status === 'rejected' && <div className="alert err"><strong>Rejected by {name(t.rejected_by)}</strong> on {fmtDateTime(t.rejected_at)}: {t.reject_reason}{t.created_by === u.id && ' — edit the entry to send it back for approval.'}</div>}
      {t.status === 'voided' && <div className="alert err"><strong>Voided by {name(t.voided_by)}</strong> on {fmtDateTime(t.voided_at)}: {t.void_reason}</div>}
      {t.moved_to_txn_id && <div className="alert info">Moved into the settlement as <Link href={`/entries/${t.moved_to_txn_id}`}>entry #{t.moved_to_txn_id}</Link>. It is no longer counted as undistributed.</div>}
      {t.shared_cost_id && <div className="alert info">This is one project&apos;s share of <Link href={`/shared/${t.shared_cost_id}`}>shared cost #{t.shared_cost_id}</Link>. Open it to see how the bill was split.</div>}
      {lines.length > 0 && canEditTxn(u, t) && <div className="alert info">This trading entry has item lines, so it can&apos;t be edited. Delete it and enter it again from Trading if something is wrong.</div>}
      {source && <div className="alert info">This entry moves <Link href={`/entries/${source.id}`}>Undistributed #{source.serial_no}</Link> into the settlement.</div>}

      <div className="grid g2">
        <div className="card">
          <dl className="kv">
            <dt>Date</dt><dd>{fmtDate(t.txn_date)}</dd>
            <dt>Particular</dt><dd>{t.particular || '—'}</dd>
            {t.client && <><dt>Client</dt><dd>{t.client}</dd></>}
            {t.head && <><dt>Head</dt><dd>{t.head}</dd></>}
            <dt>Amount (AED)</dt><dd><Money v={t.amount} strong /></dd>
            {t.currency !== 'AED' && <><dt>Currency paid</dt><dd>{fmtAmt(t.foreign_amount)} {t.currency} @ {Number(t.exchange_rate).toFixed(6)}</dd></>}
            {t.paid_by && <><dt>Paid by</dt><dd>{t.paid_by === 'company' ? `Company — ${t.account}` : `${t.partner} (personally)`}</dd></>}
            {!t.paid_by && t.partner && <><dt>Partner</dt><dd>{t.partner}</dd></>}
            {t.method && <><dt>Method</dt><dd>{t.method}</dd></>}
            {t.type === 'transfer' ? <><dt>Transfer</dt><dd>{t.account} → {t.to_account}</dd></> : (!t.paid_by && t.account && <><dt>Account</dt><dd>{t.account}</dd></>)}
            {t.comments && <><dt>Comments</dt><dd>{t.comments}</dd></>}
            {t.shares?.length > 0 && <><dt>{t.type === 'sale' ? 'Sales split' : 'Cost split'}</dt><dd>{t.shares.map((s: any) => <div key={s.partner_id}>{s.short_name}: {Number(s.share_pct)}% = {fmtAmt(s.amount)}</div>)}</dd></>}
            {companyMoney && t.status === 'approved' && <><dt>Bank reconciliation</dt><dd>{t.reconciled ? <span className="badge b-approved">Reconciled</span> : <span className="badge b-muted">Not reconciled</span>}</dd></>}
            <dt>Created</dt><dd>{t.creator} · {fmtDateTime(t.created_at)}</dd>
            {t.approved_by && <><dt>Approved</dt><dd>{name(t.approved_by)} · {fmtDateTime(t.approved_at)}</dd></>}
          </dl>
        </div>
        <div>
          {canApproveTxn(u, t) && (
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Check this entry</h3>
              <form action={approveAction} style={{ marginBottom: '.8rem' }}><input type="hidden" name="id" value={t.id} /><button>Approve</button></form>
              <form action={rejectAction}>
                <input type="hidden" name="id" value={t.id} />
                <div className="field"><label htmlFor="reason">Reason for rejecting (required)</label><input id="reason" name="reason" required minLength={3} /></div>
                <button className="danger">Reject</button>
              </form>
            </div>
          )}
          {canVoidTxn(u, t) && (
            <div className="card" id="void">
              <h3 style={{ marginTop: 0 }}>Void this approved entry</h3>
              <p className="small muted">Voiding keeps the entry for the record but removes it from all balances and reports. Approved entries can never be edited or deleted.</p>
              <form action={voidAction}>
                <input type="hidden" name="id" value={t.id} />
                <div className="field"><label htmlFor="vreason">Reason (required)</label><input id="vreason" name="reason" required minLength={3} /></div>
                <button className="danger">Void entry</button>
              </form>
            </div>
          )}
          {t.type === 'undistributed' && t.status === 'approved' && !t.moved_to_txn_id && canMake(u) && (
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Partners agreed to share this?</h3>
              {pendingMove ? <p>A move is waiting for approval: <Link href={`/entries/${pendingMove.id}`}>entry #{pendingMove.id}</Link>.</p> : (
                <form action={moveAction}>
                  <input type="hidden" name="id" value={t.id} />
                  <div className="row">
                    <div className="field"><label>Move into</label><select name="to"><option value="expense">Expenses</option><option value="purchase">Purchase Cost</option></select></div>
                    <div className="field"><label>Head</label><select name="head_id" defaultValue={t.head_id ?? ''}>{costHeads.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select></div>
                  </div>
                  <button>Create move request</button>
                  <div className="hint">Creates a pending Purchase/Expense split by the project&apos;s cost share. A checker must approve it.</div>
                </form>
              )}
            </div>
          )}
          {companyMoney && t.status === 'approved' && canSeeCompany(u) && !u.roles.every((r) => r === 'viewer') && (
            <div className="card">
              <form action={reconcileAction} className="inline-form">
                <input type="hidden" name="id" value={t.id} /><input type="hidden" name="on" value={t.reconciled ? '0' : '1'} />
                <button className="secondary">{t.reconciled ? 'Mark as not reconciled' : 'Mark as reconciled with bank statement'}</button>
              </form>
            </div>
          )}
          <div className="card">
            <h3 style={{ marginTop: 0 }}>Attachments</h3>
            {files.length ? <ul>{files.map((f) => <li key={f.id}><a href={`/api/attachments/${f.id}`} target="_blank" rel="noreferrer">{f.filename}</a> <span className="muted small">({Math.round(f.size / 1024)} KB)</span></li>)}</ul> : <p className="muted">None.</p>}
            {editable && <p className="small"><Link href={`/entries/${t.id}/edit`}>Edit the entry</Link> to add files.</p>}
          </div>
        </div>
      </div>

      {lines.length > 0 && (
        <>
          <h2>Items {t.type === 'sale' ? 'sold' : 'bought'}</h2>
          <div className="tablewrap"><table>
            <thead><tr><th>Item</th><th className="num">Qty</th><th>Unit</th><th className="num">Rate ({t.currency})</th><th className="num">Amount ({t.currency})</th>{t.currency !== 'AED' && <th className="num">Amount (AED)</th>}</tr></thead>
            <tbody>{lines.map((l: any) => (
              <tr key={l.id}><td>{l.item}</td><td className="num">{fmtQty(l.qty)}</td><td>{l.unit}</td><td className="num">{fmtAmt(l.rate)}</td><td className="num">{fmtAmt(l.amount)}</td>{t.currency !== 'AED' && <td className="num">{fmtAmt(l.amount_aed)}</td>}</tr>
            ))}</tbody>
          </table></div>
        </>
      )}

      <h2>Audit trail</h2>
      <div className="tablewrap"><table>
        <thead><tr><th>When</th><th>Who</th><th>Action</th><th className="wrap">Reason</th><th className="wrap">Old values</th><th className="wrap">New values</th></tr></thead>
        <tbody>{log.map((l) => (
          <tr key={l.id}><td>{fmtDateTime(l.at)}</td><td>{l.who ?? 'system'}</td><td>{l.action}</td><td className="wrap">{l.reason}</td>
            <td className="wrap">{l.old_values && <pre className="json">{JSON.stringify(l.old_values, null, 1)}</pre>}</td>
            <td className="wrap">{l.new_values && <pre className="json">{JSON.stringify(l.new_values, null, 1)}</pre>}</td></tr>
        ))}
        {!log.length && <tr><td colSpan={6} className="muted">No audit records{t.imported ? ' (imported in bulk; see the project import record in the Audit log)' : ''}.</td></tr>}</tbody>
      </table></div>
    </>
  );
}
