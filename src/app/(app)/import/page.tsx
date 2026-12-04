import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { canSeeCompany, isAdmin } from '@/lib/perms';
import { REPORTS } from '@/lib/reports';
import { q, q1 } from '@/lib/db';
import { overviewChecks, type Parsed } from '@/lib/importer';
import { fmtAmt, fmtDate, fmtDateTime, TYPE_LABELS } from '@/lib/format';
import { Flash, PageHead } from '@/components/ui';
import { commitImportAction, discardImportAction, uploadWorkbookAction } from './actions';

export default async function ImportPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const u = await requireUser();
  const sp = await searchParams;
  if (!isAdmin(u)) return <ExportOnly company={canSeeCompany(u)} />;
  const [projects, accounts, history] = await Promise.all([
    q<any>('SELECT id, name FROM projects ORDER BY name'),
    q<any>(`SELECT id, name FROM accounts WHERE active ORDER BY kind, name`),
    q<any>(`SELECT b.id, b.filename, b.status, b.created_at, p.name AS project FROM import_batches b LEFT JOIN projects p ON p.id=b.project_id ORDER BY b.id DESC LIMIT 20`),
  ]);
  const batch = sp.batch && /^\d+$/.test(sp.batch) ? await q1<any>('SELECT b.*, p.name AS project FROM import_batches b JOIN projects p ON p.id=b.project_id WHERE b.id=$1', [Number(sp.batch)]) : null;
  return (
    <>
      <PageHead title="Import / Export" sub='Reads the sheets Sales, Receipts, Purchase Cost, Expenses, Withrawal and Additionl Exp (header row starting "S. no."). Entries are added as APPROVED and tagged "Imported from Excel".' />
      <Flash sp={sp} />
      {batch ? <Preview batch={batch} accounts={accounts} /> : (
        <form action={uploadWorkbookAction} className="card" encType="multipart/form-data">
          <div className="row">
            <div className="field"><label>Import into project</label><select name="project_id" required><option value="">Choose…</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
              <div className="hint"><Link href="/projects">Create the project first</Link> if it is new.</div></div>
            <div className="field"><label>Workbook (.xlsx)</label><input type="file" name="file" accept=".xlsx" required /></div>
          </div>
          <button>Read workbook</button>
        </form>
      )}
      <ExportCards company />
      <h2>Recent imports</h2>
      <div className="tablewrap"><table>
        <thead><tr><th>#</th><th>File</th><th>Project</th><th>Status</th><th>When</th></tr></thead>
        <tbody>{history.map((h) => <tr key={h.id}><td><Link href={`/import?batch=${h.id}`}>{h.id}</Link></td><td>{h.filename}</td><td>{h.project}</td><td>{h.status}</td><td>{fmtDateTime(h.created_at)}</td></tr>)}</tbody>
      </table></div>
    </>
  );
}

function ExportCards({ company }: { company: boolean }) {
  return (
    <>
      <h2>Export</h2>
      <div className="grid g3">
        {Object.entries(REPORTS).filter(([, d]) => !d.company || company).map(([k, d]) => (
          <div key={k} className="card">
            <strong>{d.title}</strong>
            <p className="muted small">{d.desc}</p>
            <div className="actions">
              <a className="btn secondary small" data-download href={`/api/reports/${k}?format=xlsx`}>Excel</a>
              <a className="btn secondary small" data-download href={`/api/reports/${k}?format=pdf`}>PDF</a>
              <Link href={`/reports/${k}`} className="small">Filter first…</Link>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

function ExportOnly({ company }: { company: boolean }) {
  return (
    <>
      <PageHead title="Import / Export" sub="Download any report as Excel or PDF. Importing workbooks is done by an admin." />
      <ExportCards company={company} />
    </>
  );
}

async function Preview({ batch, accounts }: { batch: any; accounts: any[] }) {
  const p: Parsed = batch.parsed;
  const byType = new Map<string, { n: number; amt: number }>();
  for (const r of p.rows) { const x = byType.get(r.type) ?? { n: 0, amt: 0 }; x.n++; x.amt += r.amount; byType.set(r.type, x); }
  const existing = await q1<any>('SELECT COUNT(*)::int AS n, COUNT(*) FILTER (WHERE imported)::int AS imp FROM transactions WHERE project_id=$1', [batch.project_id]);
  const checks = batch.status === 'committed' ? await overviewChecks(batch.project_id, p.overview) : [];
  return (
    <>
      <div className="card">
        <h3 style={{ marginTop: 0 }}>{batch.filename} → {batch.project} <span className="badge b-info">{batch.status}</span></h3>
        <div className="tablewrap"><table>
          <thead><tr><th>Becomes</th><th className="num">Rows</th><th className="num">Total AED</th></tr></thead>
          <tbody>{[...byType].map(([t, x]) => <tr key={t}><td>{TYPE_LABELS[t]}</td><td className="num">{x.n}</td><td className="num">{fmtAmt(x.amt)}</td></tr>)}</tbody>
        </table></div>
        {p.warnings.length > 0 && <div className="alert warn"><strong>Notes:</strong><ul>{p.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></div>}
        {batch.status === 'preview' && (
          <>
            <form action={commitImportAction}>
              <input type="hidden" name="batch" value={batch.id} />
              <div className="row">
                <div className="field"><label>Default account for receipts &amp; withdrawals</label><select name="account_id">{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
                  <div className="hint">Used when a row has no Account column (e.g. Withrawal sheet).</div></div>
              </div>
              {existing.n > 0 && <label className="check" style={{ marginBottom: '.8rem' }}><input type="checkbox" name="replace" defaultChecked={existing.imp > 0} /> Replace the {existing.imp} entries imported earlier into this project ({existing.n - existing.imp} entries made in the portal are kept)</label>}
              <button>Import {p.rows.length} entries</button>
            </form>
            <form action={discardImportAction} style={{ marginTop: '.5rem' }}><input type="hidden" name="batch" value={batch.id} /><button className="secondary">Discard</button></form>
          </>
        )}
      </div>
      {checks.length > 0 && (
        <>
          <h2>Check against the workbook&apos;s Overview sheet</h2>
          <div className="tablewrap"><table>
            <thead><tr><th>Figure</th><th>Partner</th><th className="num">Workbook</th><th className="num">Portal</th><th>Result</th></tr></thead>
            <tbody>{checks.map((c, i) => <tr key={i}><td>{c.label}</td><td>{c.partner ?? '—'}</td><td className="num">{fmtAmt(c.expected)}</td><td className="num">{fmtAmt(c.got)}</td><td>{c.ok ? <span className="badge b-approved">Match</span> : <span className="badge b-rejected">Differs</span>}</td></tr>)}</tbody>
          </table></div>
        </>
      )}
      <h2>Rows read ({p.rows.length})</h2>
      <div className="tablewrap"><table>
        <thead><tr><th>Sheet / row</th><th>Date</th><th>Type</th><th className="wrap">Particular</th><th>Head</th><th>By whom</th><th>Method</th><th className="num">Foreign</th><th className="num">AED</th></tr></thead>
        <tbody>{p.rows.slice(0, 300).map((r, i) => (
          <tr key={i}><td>{r.sheet} {r.rowNo}</td><td>{fmtDate(r.txn_date)}</td><td>{TYPE_LABELS[r.type]}</td><td className="wrap">{r.particular}</td><td>{r.head}</td><td>{r.partner}</td><td>{r.method}</td>
            <td className="num">{r.foreign_amount ? `${fmtAmt(r.foreign_amount)} ${r.currency}` : ''}</td><td className="num">{fmtAmt(r.amount)}</td></tr>
        ))}</tbody>
      </table></div>
    </>
  );
}
