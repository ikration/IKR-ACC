import Link from 'next/link';
import { fmtAmt, fmtDate, TYPE_LABELS } from '@/lib/format';

export function Money({ v, strong }: { v: number | null | undefined; strong?: boolean }) {
  const n = Number(v ?? 0);
  const cls = n < -0.004 ? 'neg' : '';
  return strong ? <strong className={cls}>{fmtAmt(n)}</strong> : <span className={cls}>{fmtAmt(n)}</span>;
}

export function Status({ s }: { s: string }) {
  return <span className={`badge b-${s}`}>{s.charAt(0).toUpperCase() + s.slice(1)}</span>;
}

export function Flash({ sp }: { sp: { ok?: string; err?: string } }) {
  return (
    <>
      {sp.ok && <div className="alert ok" role="status">{sp.ok}</div>}
      {sp.err && <div className="alert err" role="alert">{sp.err}</div>}
    </>
  );
}

export function PageHead({ title, sub, children }: { title: string; sub?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="pagehead">
      <div><h1>{title}</h1>{sub && <div className="muted">{sub}</div>}</div>
      {children && <div className="actions">{children}</div>}
    </div>
  );
}

export function Stat({ label, value, children, className }: { label: string; value: React.ReactNode; children?: React.ReactNode; className?: string }) {
  return (
    <div className={`card stat ${className || ''}`}>
      <div className="label">{label}</div>
      <div className="value">{value}</div>
      {children}
    </div>
  );
}

export type TxnRow = {
  id: number; serial_no: number | null; type: string; status: string; txn_date: string; particular: string | null;
  project: string | null; project_id: number | null; client: string | null; head: string | null; amount: number;
  currency: string; foreign_amount: number | null; paid_by: string | null; partner: string | null; method: string | null;
  account: string | null; to_account: string | null; comments: string | null; imported: boolean; tag: string | null;
  creator: string | null; moved_to_txn_id: number | null; shares: { partner_id: number; short_name: string; share_pct: number; amount: number }[] | null;
  reconciled?: boolean;
};

/** Generic transaction table. `cols` picks the workbook-style columns for a tab. */
export function TxnTable({ rows, cols, partners, showProject, empty = 'No entries.' }: {
  rows: TxnRow[]; cols: string[]; partners?: { id: number; short_name: string }[]; showProject?: boolean; empty?: string;
}) {
  if (!rows.length) return <div className="card muted">{empty}</div>;
  const total = rows.filter((r) => r.status === 'approved').reduce((s, r) => s + r.amount, 0);
  const has = (c: string) => cols.includes(c);
  const shareTotals = new Map<number, number>();
  if (has('shares')) for (const r of rows) if (r.status === 'approved') for (const s of r.shares || []) shareTotals.set(s.partner_id, (shareTotals.get(s.partner_id) || 0) + s.amount);
  return (
    <div className="tablewrap">
      <table>
        <thead>
          <tr>
            <th>S.No</th><th>Date</th>
            {has('type') && <th>Type</th>}
            {showProject && <th>Project</th>}
            <th className="wrap">Particular</th>
            {has('client') && <th>Client</th>}
            {has('head') && <th>Head</th>}
            {has('paidby') && <th>By whom</th>}
            {has('method') && <th>Method</th>}
            {has('partner') && <th>Partner</th>}
            {has('account') && <th>Account</th>}
            {has('currency') && <th className="num">Currency paid</th>}
            <th className="num">Amount (AED)</th>
            {has('shares') && partners?.map((p) => <th key={p.id} className="num">{p.short_name}</th>)}
            {has('comments') && <th className="wrap">Comments</th>}
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className={r.status}>
              <td><Link href={`/entries/${r.id}`}>{r.serial_no ?? r.id}</Link></td>
              <td>{fmtDate(r.txn_date)}</td>
              {has('type') && <td>{TYPE_LABELS[r.type]}</td>}
              {showProject && <td>{r.project ?? '—'}</td>}
              <td className="wrap"><Link href={`/entries/${r.id}`}>{r.particular || '(no description)'}</Link>
                {r.imported && <span className="badge b-muted" style={{ marginLeft: 6 }} title={r.tag || ''}>Imported</span>}
                {r.moved_to_txn_id && <span className="badge b-info" style={{ marginLeft: 6 }}>Moved</span>}
              </td>
              {has('client') && <td>{r.client}</td>}
              {has('head') && <td>{r.head}</td>}
              {has('paidby') && <td>{r.paid_by === 'company' ? `Company (${r.account})` : r.partner}</td>}
              {has('method') && <td>{r.method}</td>}
              {has('partner') && <td>{r.partner}</td>}
              {has('account') && <td>{r.type === 'transfer' ? `${r.account} → ${r.to_account}` : r.account}</td>}
              {has('currency') && <td className="num">{r.currency !== 'AED' && r.foreign_amount ? `${fmtAmt(r.foreign_amount)} ${r.currency}` : ''}</td>}
              <td className="num"><Money v={r.amount} /></td>
              {has('shares') && partners?.map((p) => {
                const s = r.shares?.find((x) => x.partner_id === p.id);
                return <td key={p.id} className="num">{s ? <>{fmtAmt(s.amount)} <span className="muted small">({Number(s.share_pct)}%)</span></> : ''}</td>;
              })}
              {has('comments') && <td className="wrap">{r.comments}</td>}
              <td className="nostrike"><Status s={r.status} /></td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={2 + (has('type') ? 1 : 0) + (showProject ? 1 : 0) + 1 + ['client', 'head', 'paidby', 'method', 'partner', 'account', 'currency'].filter(has).length}>Total (approved)</td>
            <td className="num"><Money v={total} /></td>
            {has('shares') && partners?.map((p) => <td key={p.id} className="num"><Money v={shareTotals.get(p.id) || 0} /></td>)}
            {has('comments') && <td />}
            <td />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
