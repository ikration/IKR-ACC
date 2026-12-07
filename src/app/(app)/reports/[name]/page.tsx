import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { reportFor, REPORTS, type Col } from '@/lib/reports';
import { readParams } from '@/lib/reportparams';
import { matchPeriod, PERIODS } from '@/lib/period';
import { lookups } from '@/lib/queries';
import { fmtAmt, fmtDate } from '@/lib/format';
import { PageHead } from '@/components/ui';
import { FilterBar } from '@/components/Filters';
import { ChartCard, KpiRow } from '@/components/Charts';
import { q } from '@/lib/db';
import { PermissionError } from '@/lib/errors';

const cell = (v: any, c: Col) => {
  if (v === null || v === undefined || v === '') return '';
  if (c.kind === 'num') return <span className={Number(v) < -0.004 ? 'neg' : ''}>{fmtAmt(Number(v))}</span>;
  if (c.kind === 'pct') return `${Number(v).toFixed(1)}%`;
  if (c.kind === 'date') return fmtDate(String(v));
  return String(v);
};

/** rows drawn on screen per table; exports always contain every row */
const SHOW = 300;

export default async function ReportPage({ params, searchParams }: { params: Promise<{ name: string }>; searchParams: Promise<Record<string, string>> }) {
  const u = await requireUser();
  const { name } = await params;
  const sp = await searchParams;
  const def = REPORTS[name];
  if (!def) notFound();
  // a report with a date range opens on "Year to date" (balances and receivables on "All time")
  const dated = def.filters.includes('from');
  const spx = { ...sp };
  if (dated && !sp.from && !sp.to && !sp.period) spx.period = ['partner-settlement', 'bank-book', 'cash-book'].includes(name) ? 'all' : 'ytd';
  const p = readParams((k) => spx[k] ?? null);
  let report;
  try {
    report = await reportFor(name, u, p);
  } catch (e) {
    if (e instanceof PermissionError) return <div className="alert err">{e.message}</div>;
    throw e;
  }
  const lk = await lookups(u);
  const accounts = def.filters.includes('account') ? await q<any>('SELECT id, name FROM accounts WHERE kind=$1 ORDER BY name', [name === 'bank-book' ? 'bank' : 'cash']) : [];
  // the query for exports: the dates actually used, plus the other filters
  const keep = Object.entries(sp).filter(([k, v]) => v && !['ok', 'err', 'period', 'from', 'to'].includes(k));
  const qs = new URLSearchParams([...keep, ...(p.from ? [['from', p.from]] : []), ...(p.to ? [['to', p.to]] : [])]).toString();
  const current = matchPeriod(p.from, p.to);
  const periodHref = (k: string) => `/reports/${name}?${new URLSearchParams([...keep, ['period', k]]).toString()}`;
  return (
    <>
      <div className="crumbs"><Link href="/reports">Reports</Link> / {def.title}</div>
      <PageHead title={report.title} sub={report.subtitle}>
        <a className="btn secondary" data-download href={`/api/reports/${name}?format=xlsx&${qs}`}>Excel</a>
        <a className="btn" data-download href={`/api/reports/${name}?format=pdf&${qs}`}>Download PDF</a>
      </PageHead>
      {dated && (
        <nav className="periods" aria-label="Period">
          {PERIODS.map(([k, l]) => <Link key={k} href={periodHref(k)} className={current === k ? 'on' : ''} aria-current={current === k ? 'true' : undefined}>{l}</Link>)}
        </nav>
      )}
      <FilterBar sp={{ ...sp, from: p.from ?? '', to: p.to ?? '' }} show={def.filters} projects={lk.projects} clients={lk.clients} heads={lk.heads.filter((h: any) => h.category === 'cost')} partners={lk.partners}>
        {def.filters.includes('account') && (
          <div className="field"><label>Account</label><select name="account" defaultValue={sp.account || ''}><option value="">All</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
        )}
      </FilterBar>
      {report.notes?.map((n) => <div key={n} className="alert warn">{n}</div>)}
      {report.kpis && <KpiRow kpis={report.kpis} />}
      {report.charts && report.charts.length > 0 && (
        <div className={`grid ${report.charts.length > 1 ? 'g2' : ''}`}>{report.charts.map((c) => <ChartCard key={c.title} chart={c} />)}</div>
      )}
      {report.tables.map((t, i) => {
        const statement = t.rows.some((r) => '_style' in r);
        return (
          <div key={i}>
            {t.title && <h2>{t.title}</h2>}
            <div className="tablewrap"><table className={statement ? 'statement' : ''}>
              <thead><tr>{t.columns.map((c) => <th key={c.key} className={c.kind === 'num' || c.kind === 'pct' ? 'num' : ''}>{c.label}</th>)}</tr></thead>
              <tbody>
                {t.rows.slice(0, SHOW).map((r, j) => (
                  <tr key={j} className={r._style ? `st-${r._style}` : ''}>
                    {t.columns.map((c) => <td key={c.key} className={c.kind === 'num' || c.kind === 'pct' ? 'num' : c.key === 'particular' ? 'wrap' : ''}>{cell(r[c.key], c)}</td>)}
                  </tr>
                ))}
                {t.rows.length > SHOW && <tr><td colSpan={t.columns.length} className="muted">Showing the first {SHOW} of {t.rows.length} rows. Export to Excel or PDF for all of them; the totals below cover every row.</td></tr>}
                {!t.rows.length && <tr><td colSpan={t.columns.length} className="muted">No entries for these filters.</td></tr>}
              </tbody>
              {t.totals && <tfoot><tr>{t.columns.map((c) => <td key={c.key} className={c.kind === 'num' || c.kind === 'pct' ? 'num' : ''}>{cell(t.totals![c.key], c)}</td>)}</tr></tfoot>}
            </table></div>
          </div>
        );
      })}
    </>
  );
}
