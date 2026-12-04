import { requireAdminPage } from '@/lib/adminguard';
import { q } from '@/lib/db';
import { fmtDateTime } from '@/lib/format';
import { Suspense } from 'react';
import { diagnose } from '@/lib/diag';
import { PageHead, SkeletonCards } from '@/components/ui';

const KIND: Record<string, string> = {
  'browser:page': 'Page load (measured in the browser)', 'browser:action': 'Button action (browser)', 'browser:api': 'Download / API (browser)',
  action: 'Server action', api: 'API route', db: 'Database query',
};

/** Every request or query that took over 1 second, grouped so the slowest endpoints are on top. */
export default async function Performance({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireAdminPage();
  const sp = await searchParams;
  const days = [1, 7, 30].includes(Number(sp.days)) ? Number(sp.days) : 7;
  const [rows, recent] = await Promise.all([
    q<any>(
      `SELECT kind, name, COUNT(*)::int AS n, MAX(ms) AS max_ms,
              ROUND(percentile_cont(0.5) WITHIN GROUP (ORDER BY ms))::int AS p50, ROUND(percentile_cont(0.95) WITHIN GROUP (ORDER BY ms))::int AS p95,
              MAX(at) AS last_at
         FROM perf_log WHERE at > now() - ($1 || ' days')::interval
        GROUP BY kind, name ORDER BY p95 DESC, n DESC LIMIT 50`, [String(days)]),
    q<any>('SELECT * FROM perf_log ORDER BY at DESC LIMIT 30'),
  ]);
  // keep the log small
  void q(`DELETE FROM perf_log WHERE at < now() - interval '60 days'`).catch(() => {});
  return (
    <>
      <PageHead title="Performance" sub="Requests and database queries that took more than 1 second. Slowest first." />
      <h2>Connection to the database (measured now)</h2>
      <Suspense fallback={<SkeletonCards n={4} />}><Diagnosis /></Suspense>
      <nav className="tabs">
        {[1, 7, 30].map((d) => <a key={d} href={`/admin/performance?days=${d}`} className={d === days ? 'on' : ''}>Last {d === 1 ? '24 hours' : `${d} days`}</a>)}
      </nav>
      <h2>Slowest endpoints</h2>
      <div className="tablewrap"><table>
        <thead><tr><th>What</th><th className="wrap">Endpoint / query</th><th className="num">Times over 1 s</th><th className="num">Typical (ms)</th><th className="num">Worst 5% (ms)</th><th className="num">Slowest (ms)</th><th>Last seen</th></tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}><td>{KIND[r.kind] ?? r.kind}</td><td className="wrap"><code>{r.name}</code></td><td className="num">{r.n}</td><td className="num">{r.p50}</td><td className="num">{r.p95}</td><td className="num">{r.max_ms}</td><td>{fmtDateTime(r.last_at)}</td></tr>
          ))}
          {!rows.length && <tr><td colSpan={7} className="muted">Nothing took over 1 second in this period.</td></tr>}
        </tbody>
      </table></div>
      <h2>Latest slow requests</h2>
      <div className="tablewrap"><table>
        <thead><tr><th>When</th><th>What</th><th className="wrap">Endpoint / query</th><th className="num">ms</th><th className="wrap">Detail</th></tr></thead>
        <tbody>
          {recent.map((r) => <tr key={r.id}><td>{fmtDateTime(r.at)}</td><td>{KIND[r.kind] ?? r.kind}</td><td className="wrap"><code>{r.name}</code></td><td className="num">{r.ms}</td><td className="wrap">{r.detail}</td></tr>)}
          {!recent.length && <tr><td colSpan={5} className="muted">None yet.</td></tr>}
        </tbody>
      </table></div>
    </>
  );
}

async function Diagnosis() {
  const d = await diagnose();
  const typical = [...d.pingMs].sort((a, b) => a - b)[2];
  return (
    <>
      <div className="grid g4">
        <div className="card stat"><div className="label">App region</div><div className="value">{d.functionRegion}</div><div className="muted small">server instance up {d.instanceAgeSec} s</div></div>
        <div className="card stat"><div className="label">Database region</div><div className="value">{d.dbRegion ?? 'not Neon'}</div><div className="muted small">{d.recommended ? `nearest app region: ${d.recommended}` : ''}{d.dbRegion ? ` · ${d.pooled ? 'pooled URL' : 'direct URL'}` : ''}</div></div>
        <div className="card stat"><div className="label">One query round trip</div><div className="value">{typical} ms</div><div className="muted small">5 tries: {d.pingMs.join(', ')} ms</div></div>
        <div className="card stat"><div className="label">New connection</div><div className="value">{d.newConnectionMs ?? '—'} ms</div><div className="muted small">paid after the app was idle</div></div>
      </div>
      {d.problems.length ? <div className="alert warn"><strong>What slows the live site down:</strong><ul>{d.problems.map((x) => <li key={x}>{x}</li>)}</ul></div>
        : <div className="alert ok">The app and the database are close together; database round trips are fast.</div>}
    </>
  );
}
