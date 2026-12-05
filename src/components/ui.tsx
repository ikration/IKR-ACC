import Link from 'next/link';
import { fmtAmt, fmtDate, TYPE_LABELS } from '@/lib/format';
import { canApproveTxn, canEditTxn, canVoidTxn } from '@/lib/perms';
import type { User } from '@/lib/types';

export function Money({ v, strong }: { v: number | null | undefined; strong?: boolean }) {
  const n = Number(v ?? 0);
  const cls = n < -0.004 ? 'neg' : '';
  return strong ? <strong className={cls}>{fmtAmt(n)}</strong> : <span className={cls}>{fmtAmt(n)}</span>;
}

export function Status({ s }: { s: string }) {
  return <span className={`badge b-${s}`}>{s.charAt(0).toUpperCase() + s.slice(1)}</span>;
}

/**
 * Messages after an action are shown as toasts (see Feedback). A message carrying a link (e.g. a password reset
 * link the admin must copy) is also kept on the page, because a toast disappears.
 */
export function Flash({ sp }: { sp: { ok?: string; err?: string } }) {
  const keep = (m?: string) => !!m && /https?:\/\//.test(m);
  return (
    <>
      {keep(sp.ok) && <div className="alert ok" role="status">{sp.ok}</div>}
      {keep(sp.err) && <div className="alert err" role="alert">{sp.err}</div>}
    </>
  );
}

/* ---------- skeletons (shown while a page or tab loads) ---------- */
export function SkeletonCards({ n = 4, hero }: { n?: number; hero?: boolean }) {
  return (
    <>
      {hero && <div className="card skcard" aria-hidden><span className="sk short" /><span className="sk big" /></div>}
      <div className="grid g4" aria-hidden>
        {Array.from({ length: n }, (_, i) => <div key={i} className="card stat skcard"><span className="sk short" /><span className="sk big" /></div>)}
      </div>
    </>
  );
}

export function SkeletonTable({ rows = 8, cols = 7 }: { rows?: number; cols?: number }) {
  return (
    <div className="tablewrap" aria-busy="true" aria-label="Loading">
      <table>
        <thead><tr>{Array.from({ length: cols }, (_, i) => <th key={i}><span className="sk" style={{ width: `${50 + ((i * 17) % 40)}%` }} /></th>)}</tr></thead>
        <tbody>
          {Array.from({ length: rows }, (_, r) => (
            <tr key={r} className="skrow">{Array.from({ length: cols }, (_, i) => <td key={i}><span className="sk" style={{ width: `${45 + ((r * 13 + i * 29) % 50)}%` }} /></td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function SkeletonPage({ cards, hero, rows = 10, cols = 7, filters }: { cards?: number; hero?: boolean; rows?: number; cols?: number; filters?: boolean }) {
  return (
    <div aria-busy="true">
      <div className="pagehead"><div style={{ width: '100%' }}><span className="sk h1" /><span className="sk short" /></div></div>
      {cards ? <SkeletonCards n={cards} hero={hero} /> : null}
      {filters && <div className="card skcard" aria-hidden><span className="sk" style={{ width: '70%' }} /></div>}
      <SkeletonTable rows={rows} cols={cols} />
    </div>
  );
}

/** Page links for server-paginated tables; keeps the current filters in the URL. */
export function Pager({ page, pages, count, sp, base }: { page: number; pages: number; count: number; sp: Record<string, string>; base: string }) {
  if (count === 0) return null;
  const href = (p: number) => {
    const u = new URLSearchParams(Object.entries(sp).filter(([k, v]) => v && !['ok', 'err', 'page'].includes(k)));
    if (p > 1) u.set('page', String(p));
    const qs = u.toString();
    return qs ? `${base}?${qs}` : base;
  };
  const from = (page - 1) * 50 + 1, to = Math.min(page * 50, count);
  const nums = [...new Set([1, page - 2, page - 1, page, page + 1, page + 2, pages])].filter((p) => p >= 1 && p <= pages).sort((a, b) => a - b);
  return (
    <div className="pager">
      <span className="muted small">{from.toLocaleString()}–{to.toLocaleString()} of {count.toLocaleString()} entries</span>
      {pages > 1 && (
        <div className="links">
          <Link prefetch={false} href={href(page - 1)} className={page <= 1 ? 'off' : ''} aria-disabled={page <= 1}>‹ Prev</Link>
          {nums.map((p, i) => (
            <span key={p} style={{ display: 'contents' }}>
              {i > 0 && p - nums[i - 1] > 1 && <span className="muted">…</span>}
              {p === page ? <span className="cur">{p}</span> : <Link prefetch={false} href={href(p)}>{p}</Link>}
            </span>
          ))}
          <Link prefetch={false} href={href(page + 1)} className={page >= pages ? 'off' : ''} aria-disabled={page >= pages}>Next ›</Link>
        </div>
      )}
    </div>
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

function SortLink({ s, k, children }: { s: { sp: Record<string, string>; base: string; by: string; dir: string }; k: string; children: React.ReactNode }) {
  const on = s.by === k;
  const u = new URLSearchParams(Object.entries(s.sp).filter(([key, v]) => v && !['ok', 'err', 'page', 'sort', 'dir'].includes(key)));
  u.set('sort', k);
  u.set('dir', on && s.dir === 'asc' ? 'desc' : 'asc');
  return (
    <Link prefetch={false} href={`${s.base}?${u}`} className={`sortlink${on ? ' on' : ''}`} aria-sort={on ? (s.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
      {children}<span aria-hidden>{on ? (s.dir === 'asc' ? ' ▲' : ' ▼') : ' ↕'}</span>
    </Link>
  );
}

/** Generic transaction table. `cols` picks the workbook-style columns for a tab. */
function RowActions({ u, r }: { u: User; r: TxnRow }) {
  const t = { status: r.status, created_by: (r as any).created_by, project_id: (r as any).project_id ?? null };
  return (
    <>
      <Link prefetch={false} href={`/entries/${r.id}`}>View</Link>
      {canEditTxn(u, t) && <Link prefetch={false} href={`/entries/${r.id}/edit`}>Edit</Link>}
      {canEditTxn(u, t) && <Link prefetch={false} href={`/entries/${r.id}#delete`}>Delete</Link>}
      {canApproveTxn(u, t) && <Link prefetch={false} href={`/approvals`}>Review</Link>}
      {canVoidTxn(u, t) && <Link prefetch={false} href={`/entries/${r.id}#void`}>Void</Link>}
    </>
  );
}

export function TxnTable({ rows, cols, partners, showProject, empty = 'No entries.', totals, sort, user }: {
  rows: TxnRow[]; cols: string[]; partners?: { id: number; short_name: string }[]; showProject?: boolean; empty?: string;
  /** totals over all pages, from the database; without it the rows shown are summed */
  totals?: { approved: number; shares: Record<number, number> };
  /** sortable headers (server-side sort through the URL) */
  sort?: { sp: Record<string, string>; base: string; by: string; dir: 'asc' | 'desc' };
  /** shows an Actions column with what this user may do on each row (view, edit/delete, review, void) */
  user?: User;
}) {
  if (!rows.length) return <div className="card muted">{empty}</div>;
  const has = (c: string) => cols.includes(c);
  const total = totals ? totals.approved : rows.filter((r) => r.status === 'approved').reduce((s, r) => s + r.amount, 0);
  const shareTotals = new Map<number, number>(totals ? Object.entries(totals.shares).map(([k, v]) => [Number(k), v]) : []);
  if (!totals && has('shares')) for (const r of rows) if (r.status === 'approved') for (const s of r.shares || []) shareTotals.set(s.partner_id, (shareTotals.get(s.partner_id) || 0) + s.amount);
  return (
    <div className="tablewrap sticky">
      <table>
        <thead>
          <tr>
            <th>{sort ? <SortLink s={sort} k="serial">S.No</SortLink> : 'S.No'}</th><th>{sort ? <SortLink s={sort} k="date">Date</SortLink> : 'Date'}</th>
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
            <th className="num">{sort ? <SortLink s={sort} k="amount">Amount (AED)</SortLink> : 'Amount (AED)'}</th>
            {has('shares') && partners?.map((p) => <th key={p.id} className="num">{p.short_name}</th>)}
            {has('comments') && <th className="wrap">Comments</th>}
            <th>Status</th>
            {user && <th>Actions</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className={r.status}>
              <td><Link prefetch={false} href={`/entries/${r.id}`}>{r.serial_no ?? r.id}</Link></td>
              <td>{fmtDate(r.txn_date)}</td>
              {has('type') && <td>{TYPE_LABELS[r.type]}</td>}
              {showProject && <td>{r.project ?? '—'}</td>}
              <td className="wrap"><Link prefetch={false} href={`/entries/${r.id}`}>{r.particular || '(no description)'}</Link>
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
              {user && <td className="nostrike rowacts"><RowActions u={user} r={r} /></td>}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={2 + (has('type') ? 1 : 0) + (showProject ? 1 : 0) + 1 + ['client', 'head', 'paidby', 'method', 'partner', 'account', 'currency'].filter(has).length}>{totals ? 'Total (approved, all pages)' : 'Total (approved)'}</td>
            <td className="num"><Money v={total} /></td>
            {has('shares') && partners?.map((p) => <td key={p.id} className="num"><Money v={shareTotals.get(p.id) || 0} /></td>)}
            {has('comments') && <td />}
            <td />
            {user && <td />}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
