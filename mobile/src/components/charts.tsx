import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { C, NEG, SERIES } from '@/lib/theme';
import { fmtAmt, fmtCompact } from '@/lib/format';
import type { Chart } from '@/lib/types';

/**
 * Charts drawn with plain views (no chart library, nothing native to add): grouped columns over time and ranked
 * horizontal bars. Series colours come in a fixed order (theme SERIES); a legend names every series and tapping a
 * column shows its exact values.
 */
export function ChartView({ chart, height = 150 }: { chart: Chart; height?: number }) {
  return chart.kind === 'hbar' ? <HBars chart={chart} /> : <Columns chart={chart} height={height} />;
}

function Legend({ names }: { names: string[] }) {
  if (names.length < 2) return null;
  return (
    <View style={st.legend}>
      {names.map((n, i) => (
        <View key={n} style={st.legendItem}>
          <View style={[st.swatch, { backgroundColor: SERIES[i % SERIES.length] }]} />
          <Text style={st.legendText}>{n}</Text>
        </View>
      ))}
    </View>
  );
}

export function Columns({ chart, height = 150 }: { chart: Chart; height?: number }) {
  const n = chart.labels.length;
  const [sel, setSel] = useState<number | null>(null);
  const all = chart.series.flatMap((s) => s.values);
  const max = Math.max(0, ...all), min = Math.min(0, ...all);
  const span = max - min || 1;
  const posH = (height * max) / span, negH = height - posH;
  const cur = sel ?? n - 1;
  const ticks = [max, max / 2].filter((v) => v > 0);
  const bw = n <= 3 ? 22 : n <= 6 ? 10 : n <= 12 ? 6 : 4;
  return (
    <View>
      <Legend names={chart.series.map((s) => s.name)} />
      {n > 0 && (
        <View style={st.readout}>
          <Text style={st.readoutLabel}>{chart.labels[cur]}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 14 }}>
            {chart.series.map((s, i) => (
              <Text key={s.name} style={st.readoutValue}>
                <Text style={{ color: C.muted }}>{s.name} </Text>{fmtAmt(s.values[cur])}
              </Text>
            ))}
          </View>
        </View>
      )}
      <View style={{ height, marginTop: 6 }}>
        {/* recessive grid: zero line plus up to two ticks */}
        {ticks.map((t) => (
          <View key={t} style={[st.grid, { top: posH - (height * t) / span }]}>
            <Text style={st.tick}>{fmtCompact(t)}</Text>
          </View>
        ))}
        <View style={[st.grid, st.zero, { top: posH }]} />
        <View style={[StyleSheet.absoluteFill, { flexDirection: 'row', paddingLeft: 30 }]}>
          {chart.labels.map((l, gi) => (
            <Pressable key={l + gi} style={[st.group, cur === gi && sel !== null && { backgroundColor: 'rgba(15,23,42,0.04)' }]} onPress={() => setSel(gi === sel ? null : gi)} accessibilityLabel={`${l}: ${chart.series.map((s) => `${s.name} ${fmtAmt(s.values[gi])}`).join(', ')}`}>
              <View style={{ height: posH, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 2 }}>
                {chart.series.map((s, si) => {
                  const v = s.values[gi] ?? 0;
                  return <View key={si} style={[{ width: bw, height: v > 0 ? Math.max(2, (height * v) / span) : 0, backgroundColor: SERIES[si % SERIES.length], borderTopLeftRadius: 4, borderTopRightRadius: 4 }]} />;
                })}
              </View>
              <View style={{ height: negH, flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'center', gap: 2 }}>
                {chart.series.map((s, si) => {
                  const v = s.values[gi] ?? 0;
                  return <View key={si} style={[{ width: bw, height: v < 0 ? Math.max(2, (height * -v) / span) : 0, backgroundColor: SERIES[si % SERIES.length], borderBottomLeftRadius: 4, borderBottomRightRadius: 4 }]} />;
                })}
              </View>
            </Pressable>
          ))}
        </View>
      </View>
      <View style={{ flexDirection: 'row', paddingLeft: 30, marginTop: 6 }}>
        {chart.labels.map((l, gi) => (
          <Text key={l + gi} style={[st.xlabel, cur === gi && { color: C.ink, fontWeight: '700' }]} numberOfLines={1}>{n > 8 ? l.slice(0, 3) : l}</Text>
        ))}
      </View>
    </View>
  );
}

export function HBars({ chart }: { chart: Chart }) {
  const vals = chart.series[0]?.values ?? [];
  const max = Math.max(1, ...vals.map((v) => Math.abs(v)));
  return (
    <View style={{ gap: 10 }}>
      {chart.labels.map((l, i) => {
        const v = vals[i] ?? 0;
        return (
          <View key={l + i}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4, gap: 8 }}>
              <Text style={st.hLabel} numberOfLines={1}>{l}</Text>
              <Text style={[st.hValue, v < 0 && { color: C.bad }]}>{fmtAmt(v)}</Text>
            </View>
            <View style={st.track}>
              <View style={{ width: `${Math.max(1.5, (Math.abs(v) / max) * 100)}%`, height: '100%', borderRadius: 4, backgroundColor: v < 0 ? NEG : SERIES[0] }} />
            </View>
          </View>
        );
      })}
      {!chart.labels.length && <Text style={{ color: C.muted }}>Nothing to show for this period.</Text>}
    </View>
  );
}

const st = StyleSheet.create({
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginBottom: 6 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 10, height: 10, borderRadius: 3 },
  legendText: { color: C.ink2, fontSize: 12, fontWeight: '600' },
  readout: { backgroundColor: C.bg, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, marginTop: 4 },
  readoutLabel: { color: C.ink, fontSize: 12, fontWeight: '700' },
  readoutValue: { color: C.ink, fontSize: 12, fontVariant: ['tabular-nums'] },
  grid: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: '#EEF0F3' },
  zero: { backgroundColor: '#D5DAE1' },
  tick: { position: 'absolute', left: 0, top: -7, fontSize: 9, color: C.faint },
  group: { flex: 1, borderRadius: 6 },
  xlabel: { flex: 1, textAlign: 'center', fontSize: 10, color: C.muted },
  hLabel: { flex: 1, color: C.ink2, fontSize: 13 },
  hValue: { color: C.ink, fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  track: { height: 8, borderRadius: 4, backgroundColor: C.sunken, overflow: 'hidden' },
});
