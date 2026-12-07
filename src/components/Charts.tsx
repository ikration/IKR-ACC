import { fmtAmt } from '@/lib/format';
import type { Chart, Kpi } from '@/lib/reports';

/**
 * Charts for the web pages, drawn as SVG on the server (no chart library, nothing to download): grouped columns
 * over time and ranked horizontal bars. Series colours come in a fixed order (--series-1..3, validated for
 * colour-blind separation); a legend names every series and hovering a column shows its exact values.
 */
const compact = (v: number) => {
  const a = Math.abs(v), s = v < 0 ? '-' : '';
  if (a >= 1e6) return `${s}${(a / 1e6).toFixed(1).replace(/\.0$/, '')}M`;
  if (a >= 1e3) return `${s}${(a / 1e3).toFixed(a >= 1e4 ? 0 : 1).replace(/\.0$/, '')}K`;
  return `${s}${Math.round(a)}`;
};

export function ChartCard({ chart }: { chart: Chart }) {
  return (
    <div className="card chartcard">
      <div className="charthead">
        <h3>{chart.title}</h3>
        {chart.series.length > 1 && (
          <div className="legend">{chart.series.map((s, i) => <span key={s.name}><i className={`sw s${i + 1}`} />{s.name}</span>)}</div>
        )}
      </div>
      {chart.kind === 'hbar' ? <HBars chart={chart} /> : <Columns chart={chart} />}
    </div>
  );
}

export function Columns({ chart, height = 220 }: { chart: Chart; height?: number }) {
  const n = chart.labels.length;
  const W = 640, padL = 44, padB = 26, padT = 8;
  const all = chart.series.flatMap((s) => s.values);
  const max = Math.max(0, ...all), min = Math.min(0, ...all);
  const span = max - min || 1;
  const plotH = height - padB - padT;
  const y = (v: number) => padT + ((max - v) / span) * plotH;
  const gw = (W - padL) / Math.max(1, n);
  const ns = chart.series.length;
  const bw = Math.max(3, Math.min(18, (gw - 10) / ns - 2));
  const ticks = [max, max / 2, 0, min < 0 ? min : null].filter((t): t is number => t !== null && (t !== max || max > 0));
  return (
    <svg viewBox={`0 0 ${W} ${height}`} className="chart" role="img" aria-label={chart.title}>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={padL} x2={W} y1={y(t)} y2={y(t)} className={t === 0 ? 'axis' : 'grid'} />
          <text x={padL - 6} y={y(t) + 4} className="tick" textAnchor="end">{compact(t)}</text>
        </g>
      ))}
      {chart.labels.map((l, gi) => {
        const x0 = padL + gi * gw + (gw - ns * (bw + 2)) / 2;
        return (
          <g key={l + gi} className="col">
            <title>{`${l}\n${chart.series.map((s) => `${s.name}: ${fmtAmt(s.values[gi])}`).join('\n')}`}</title>
            <rect x={padL + gi * gw} y={padT} width={gw} height={plotH} className="hit" />
            {chart.series.map((s, si) => {
              const v = s.values[gi] ?? 0;
              const top = y(Math.max(v, 0)), h = Math.max(v === 0 ? 0 : 1.5, Math.abs(y(v) - y(0)));
              return <rect key={si} x={x0 + si * (bw + 2)} y={top} width={bw} height={h} rx={Math.min(4, bw / 2)} className={`s${si + 1}`} />;
            })}
            <text x={padL + gi * gw + gw / 2} y={height - 8} className="tick" textAnchor="middle">{n > 12 ? l.slice(0, 3) : l}</text>
          </g>
        );
      })}
    </svg>
  );
}

export function HBars({ chart }: { chart: Chart }) {
  const vals = chart.series[0]?.values ?? [];
  const max = Math.max(1, ...vals.map((v) => Math.abs(v)));
  if (!chart.labels.length) return <p className="muted small">Nothing to show for these filters.</p>;
  return (
    <div className="hbars">
      {chart.labels.map((l, i) => {
        const v = vals[i] ?? 0;
        return (
          <div key={l + i} className="hbar" title={`${l}: ${fmtAmt(v)}`}>
            <div className="hbar-top"><span>{l}</span><strong className={v < 0 ? 'neg' : ''}>{fmtAmt(v)}</strong></div>
            <div className="track"><div className={v < 0 ? 'fill negfill' : 'fill'} style={{ width: `${Math.max(1, (Math.abs(v) / max) * 100)}%` }} /></div>
          </div>
        );
      })}
    </div>
  );
}

/** Headline figure cards with the change against the previous period (green when the change is good). */
export function KpiRow({ kpis }: { kpis: Kpi[] }) {
  return (
    <div className="kpis">
      {kpis.map((k) => {
        const ch = k.prev != null ? (k.kind === 'pct' ? k.value - k.prev : Math.abs(k.prev) > 0.004 ? ((k.value - k.prev) / Math.abs(k.prev)) * 100 : null) : null;
        const ok = ch == null || Math.abs(ch) < 0.05 || !k.good ? null : (ch > 0) === (k.good === 'up');
        return (
          <div key={k.label} className="card kpi">
            <div className="label">{k.label}</div>
            <div className={`value ${k.value < -0.004 ? 'neg' : ''}`}>{k.kind === 'pct' ? `${k.value.toFixed(1)}%` : fmtAmt(k.value)}</div>
            {ch != null && (
              <div className={`delta ${ok == null ? '' : ok ? 'up' : 'down'}`}>
                {ch >= 0 ? '▲' : '▼'} {Math.abs(ch).toFixed(1)}{k.kind === 'pct' ? ' pts' : '%'} <span className="muted">vs previous period</span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
