import { useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { downloadAndShare, qs } from '@/lib/api';
import { useQuery } from '@/lib/useQuery';
import { fmtAmt, fmtDate, pctChange } from '@/lib/format';
import { PERIODS, periodRange } from '@/lib/period';
import { C, S, T } from '@/lib/theme';
import type { Col, Kpi, Report, ReportList, ReportTable } from '@/lib/types';
import { Button, Card, Chips, Field, IconButton, Ionicons, Muted, Notice, Segmented, Select, Sheet, Skeleton } from '@/components/ui';
import { ChartView } from '@/components/charts';

const cell = (v: any, c: Col) => {
  if (v === null || v === undefined || v === '') return '';
  if (c.kind === 'num') return fmtAmt(Number(v));
  if (c.kind === 'pct') return `${Number(v).toFixed(1)}%`;
  if (c.kind === 'date') return fmtDate(String(v));
  return String(v);
};

type F = { period: string; project?: number | null; client?: number | null; partner?: number | null; head?: number | null; account?: number | null; status: string };

/** One report: period presets, filters, headline figures, charts, the tables, and Share as PDF or Excel. */
export default function ReportScreen() {
  const params = useLocalSearchParams<{ name: string; period?: string; project?: string }>();
  const name = params.name;
  const list = useQuery<ReportList>('/reports', { staleMs: 5 * 60_000 });
  const def = list.data?.groups.flatMap((g) => g.reports).find((r) => r.name === name);
  const hasDates = !def || def.filters.includes('from');
  const [f, setF] = useState<F>({ period: params.period ?? (name === 'receivables' || name === 'partner-settlement' ? 'all' : 'ytd'), project: params.project ? Number(params.project) : null, status: '' });
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const range = periodRange(f.period) ?? {};
  const query = qs({
    from: hasDates ? range.from : undefined, to: range.to, project: f.project, client: f.client, partner: f.partner, head: f.head, account: f.account, status: f.status,
  });
  const { data, error, loading, refreshing, refresh } = useQuery<Report>(`/reports/${name}?${query}`, { staleMs: 60_000 });
  const filterCount = [f.project, f.client, f.partner, f.head, f.account, f.status].filter(Boolean).length;

  const share = async (fmt: 'pdf' | 'xlsx') => {
    setBusy(fmt); setErr(null);
    try {
      await downloadAndShare(`/api/reports/${name}?format=${fmt}&${query}`, `${name}-${new Date().toISOString().slice(0, 10)}.${fmt}`,
        fmt === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    } catch (e: any) { setErr(`Could not export: ${e.message}`); } finally { setBusy(null); }
  };

  const o = list.data?.options;
  const has = (k: string) => !!def?.filters.includes(k);
  const opts = (rows?: { id: number; name: string }[]) => (rows ?? []).map((r) => ({ value: r.id, label: r.name }));

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Stack.Screen options={{
        title: data?.title ?? def?.title ?? 'Report',
        headerRight: () => <IconButton icon="options-outline" label="Filters" onPress={() => setOpen(true)} badge={filterCount || undefined} bg={C.bg} />,
      }} />
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[C.brand]} />}>
        {hasDates && <Chips value={f.period} options={PERIODS.map(([value, label]) => ({ value, label }))} onChange={(period) => setF({ ...f, period })} style={{ paddingVertical: S.sm }} />}
        <View style={{ paddingHorizontal: S.lg }}>
          <Muted style={{ marginBottom: S.md }}>{data?.subtitle ?? ' '}</Muted>
          {(error || err) && <Notice kind="err" onRetry={refresh}>{error || err}</Notice>}
          {data?.notes?.map((n) => <Notice key={n} kind="warn">{n}</Notice>)}

          {loading && !data ? <LoadingReport /> : data && (
            <>
              {!!data.kpis?.length && (
                <View style={st.kpis}>{data.kpis.map((k) => <KpiTile key={k.label} k={k} />)}</View>
              )}
              {data.charts?.map((c) => (
                <Card key={c.title} style={{ marginBottom: S.md }}>
                  <Text style={st.cardTitle}>{c.title}</Text>
                  <ChartView chart={c} />
                </Card>
              ))}
              {data.tables.map((t, i) => <TableCard key={i} t={t} />)}
            </>
          )}

          <View style={{ flexDirection: 'row', gap: 10, marginTop: S.sm }}>
            <Button title="Share PDF" icon="document-text-outline" kind="dark" style={{ flex: 1 }} busy={busy === 'pdf'} onPress={() => share('pdf')} />
            <Button title="Share Excel" icon="grid-outline" kind="secondary" style={{ flex: 1 }} busy={busy === 'xlsx'} onPress={() => share('xlsx')} />
          </View>
        </View>
      </ScrollView>

      <Sheet visible={open} onClose={() => setOpen(false)} title="Filters">
        <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ paddingHorizontal: S.lg }} keyboardShouldPersistTaps="handled">
          {has('project') && <Field label="Project"><Select value={f.project} options={opts(o?.projects)} onChange={(v) => setF({ ...f, project: v })} allowEmpty="All projects" title="Project" icon="folder-outline" /></Field>}
          {has('client') && <Field label="Client"><Select value={f.client} options={opts(o?.clients)} onChange={(v) => setF({ ...f, client: v })} allowEmpty="All clients" title="Client" icon="person-outline" /></Field>}
          {has('partner') && <Field label="Partner"><Select value={f.partner} options={opts(o?.partners)} onChange={(v) => setF({ ...f, partner: v })} allowEmpty="All partners" title="Partner" icon="people-outline" /></Field>}
          {has('head') && <Field label="Head"><Select value={f.head} options={opts(o?.heads)} onChange={(v) => setF({ ...f, head: v })} allowEmpty="All heads" title="Head" icon="pricetag-outline" /></Field>}
          {has('account') && <Field label="Account"><Select value={f.account} options={opts(o?.accounts)} onChange={(v) => setF({ ...f, account: v })} allowEmpty="All accounts" title="Account" icon="business-outline" /></Field>}
          {has('status') && (
            <Field label="Entries">
              <Segmented value={f.status} onChange={(status) => setF({ ...f, status })} options={[['', 'Approved'], ['open', '+ Pending'], ['pending', 'Pending only']]} />
            </Field>
          )}
          <View style={{ flexDirection: 'row', gap: 10, marginBottom: S.sm }}>
            <Button title="Clear" kind="secondary" style={{ flex: 1 }} onPress={() => setF({ period: f.period, status: '' })} />
            <Button title="Show report" style={{ flex: 2 }} onPress={() => setOpen(false)} />
          </View>
        </ScrollView>
      </Sheet>
    </View>
  );
}

function KpiTile({ k }: { k: Kpi }) {
  const ch = k.prev != null ? (k.kind === 'pct' ? k.value - k.prev : pctChange(k.value, k.prev)) : null;
  const ok = ch == null || Math.abs(ch) < 0.05 || !k.good ? null : (ch > 0) === (k.good === 'up');
  const color = ok == null ? C.muted : ok ? C.good : C.bad;
  return (
    <View style={st.kpi}>
      <Text style={st.kLabel} numberOfLines={1}>{k.label}</Text>
      <Text style={[st.kValue, k.value < -0.004 && { color: C.bad }]} adjustsFontSizeToFit numberOfLines={1}>
        {k.kind === 'pct' ? `${k.value.toFixed(1)}%` : fmtAmt(k.value)}
      </Text>
      {ch != null && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
          <Ionicons name={ch >= 0 ? 'arrow-up' : 'arrow-down'} size={12} color={color} />
          <Text style={{ color, fontSize: 12, fontWeight: '700' }}>{Math.abs(ch).toFixed(1)}{k.kind === 'pct' ? ' pts' : '%'}</Text>
          <Text style={{ color: C.faint, fontSize: 11 }}>vs prev.</Text>
        </View>
      )}
    </View>
  );
}

/** A report table: the P&L statement as indented lines, short tables as label/value rows, wide ones as a scrolling grid. */
function TableCard({ t }: { t: ReportTable }) {
  const statement = t.rows.some((r) => '_style' in r);
  const numCols = t.columns.filter((c) => c.kind === 'num' || c.kind === 'pct');
  const [expanded, setExpanded] = useState(false);
  const rows = expanded ? t.rows : t.rows.slice(0, 40);
  const widths = useMemo(() => t.columns.map((c, i) => (i === 0 ? 150 : c.kind === 'num' ? 112 : c.kind === 'pct' ? 80 : c.kind === 'date' ? 86 : 130)), [t.columns]);

  return (
    <Card style={{ marginBottom: S.md }} padded={false}>
      {t.title ? <Text style={[st.cardTitle, { padding: S.lg, paddingBottom: S.sm }]}>{t.title}</Text> : <View style={{ height: S.sm }} />}
      {statement ? (
        <View style={{ paddingHorizontal: S.lg, paddingBottom: S.md }}>
          {[...t.rows, ...(t.totals ? [{ ...t.totals, _style: 'grand' }] : [])].map((r, i) => {
            const style = r._style as string | undefined;
            const prevCol = t.columns.find((c) => c.key === 'change');
            return (
              <View key={i} style={[st.sline, style === 'section' && { marginTop: i ? S.md : 0 }, (style === 'total' || style === 'grand') && st.stotal, style === 'grand' && { backgroundColor: C.bg, marginHorizontal: -S.sm, paddingHorizontal: S.sm, borderRadius: 8 }]}>
                <Text style={[st.slabel, style === 'section' && st.ssection, (style === 'total' || style === 'grand') && { fontWeight: '800', color: C.ink }]} numberOfLines={1}>{String(r.line).trim()}</Text>
                {style !== 'section' && (
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={[st.sval, Number(r.amount) < -0.004 && { color: C.bad }, (style === 'total' || style === 'grand') && { fontWeight: '800' }]}>{fmtAmt(r.amount)}</Text>
                    {prevCol && r.change != null && <Text style={st.schange}>{Number(r.change) >= 0 ? '▲' : '▼'} {Math.abs(Number(r.change)).toFixed(0)}% · prev {fmtAmt(r.prev)}</Text>}
                  </View>
                )}
              </View>
            );
          })}
        </View>
      ) : t.columns.length <= 3 && numCols.length <= 1 ? (
        <View style={{ paddingHorizontal: S.lg, paddingBottom: S.md }}>
          {rows.map((r, i) => (
            <View key={i} style={st.sline}>
              <Text style={st.slabel} numberOfLines={2}>{t.columns.filter((c) => !c.kind || c.kind === 'text' || c.kind === 'date').map((c) => cell(r[c.key], c)).filter(Boolean).join(' · ')}</Text>
              {numCols[0] && <Text style={[st.sval, Number(r[numCols[0].key]) < -0.004 && { color: C.bad }]}>{cell(r[numCols[0].key], numCols[0])}</Text>}
            </View>
          ))}
          {t.totals && numCols[0] && <View style={[st.sline, st.stotal]}><Text style={[st.slabel, { fontWeight: '800', color: C.ink }]}>Total</Text><Text style={[st.sval, { fontWeight: '800' }]}>{cell(t.totals[numCols[0].key], numCols[0])}</Text></View>}
        </View>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator>
          <View style={{ paddingHorizontal: S.lg, paddingBottom: S.md }}>
            <View style={[st.trow, st.thead]}>
              {t.columns.map((c, i) => <Text key={c.key} style={[st.th, { width: widths[i] }, (c.kind === 'num' || c.kind === 'pct') && st.right]} numberOfLines={2}>{c.label}</Text>)}
            </View>
            {rows.map((r, j) => (
              <View key={j} style={st.trow}>
                {t.columns.map((c, i) => (
                  <Text key={c.key} style={[st.td, { width: widths[i] }, (c.kind === 'num' || c.kind === 'pct') && st.right, c.kind === 'num' && Number(r[c.key]) < -0.004 && { color: C.bad }]} numberOfLines={2}>{cell(r[c.key], c)}</Text>
                ))}
              </View>
            ))}
            {t.totals && (
              <View style={[st.trow, { borderBottomWidth: 0, backgroundColor: C.bg }]}>
                {t.columns.map((c, i) => <Text key={c.key} style={[st.td, { width: widths[i], fontWeight: '800' }, (c.kind === 'num' || c.kind === 'pct') && st.right]} numberOfLines={1}>{cell(t.totals![c.key], c)}</Text>)}
              </View>
            )}
          </View>
        </ScrollView>
      )}
      {!t.rows.length && <Muted style={{ paddingHorizontal: S.lg, paddingBottom: S.lg }}>No entries for this period.</Muted>}
      {t.rows.length > 40 && !expanded && <Button title={`Show all ${t.rows.length} rows`} kind="ghost" size="sm" onPress={() => setExpanded(true)} style={{ marginBottom: S.sm }} />}
      {!!t.total_rows && t.total_rows > t.rows.length && <Muted style={{ paddingHorizontal: S.lg, paddingBottom: S.md }}>Showing {t.rows.length} of {t.total_rows} rows. Share as Excel for all of them.</Muted>}
    </Card>
  );
}

function LoadingReport() {
  return (
    <View style={{ gap: S.md }}>
      <View style={st.kpis}>{[0, 1, 2, 3].map((i) => <View key={i} style={[st.kpi, { gap: 8 }]}><Skeleton w="50%" h={10} /><Skeleton w="80%" h={20} /></View>)}</View>
      <Skeleton h={200} r={16} />
      <Skeleton h={260} r={16} />
    </View>
  );
}

const st = StyleSheet.create({
  kpis: { flexDirection: 'row', flexWrap: 'wrap', gap: S.sm, marginBottom: S.md },
  kpi: { width: '48.5%', backgroundColor: C.surface, borderRadius: 14, padding: S.md },
  kLabel: { color: C.muted, fontSize: 12, fontWeight: '600' },
  kValue: { color: C.ink, fontSize: 19, fontWeight: '800', marginVertical: 3, fontVariant: ['tabular-nums'] },
  cardTitle: { ...T.h3, color: C.ink, marginBottom: S.md },
  sline: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  slabel: { flex: 1, color: C.ink2, fontSize: 14 },
  ssection: { color: C.muted, fontSize: 12, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.4 },
  stotal: { borderBottomWidth: 0 },
  sval: { color: C.ink, fontSize: 14, fontVariant: ['tabular-nums'], fontWeight: '600' },
  schange: { color: C.muted, fontSize: 11, marginTop: 1 },
  trow: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  thead: { borderBottomColor: C.line, borderBottomWidth: 1 },
  th: { color: C.muted, fontSize: 11.5, fontWeight: '700', paddingVertical: 8, paddingRight: 10 },
  td: { color: C.ink, fontSize: 13, paddingVertical: 9, paddingRight: 10, fontVariant: ['tabular-nums'] },
  right: { textAlign: 'right' },
});
