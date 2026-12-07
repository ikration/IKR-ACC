import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@/lib/useQuery';
import { C, S, SERIES } from '@/lib/theme';
import type { ReportList } from '@/lib/types';
import { Card, Ionicons, IconName, Muted, Notice, ScreenTitle, Section, Skeleton } from '@/components/ui';

const ICON: Record<string, IconName> = {
  'trending-up': 'trending-up', 'bar-chart': 'bar-chart', folder: 'folder-open', layers: 'layers', cube: 'cube', people: 'people',
  'pie-chart': 'pie-chart', time: 'time', business: 'business', cash: 'cash', list: 'list',
};

/** Every report, grouped like the web portal; Profit & Loss first. Each opens with period presets, charts and export. */
export default function Reports() {
  const { data, error, loading, refreshing, refresh } = useQuery<ReportList>('/reports', { staleMs: 5 * 60_000 });
  const open = (name: string) => router.push({ pathname: '/report/[name]', params: { name } });
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ paddingBottom: 32 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[C.brand]} />}>
      <ScreenTitle title="Reports" sub="Pick a period, see the charts, share as PDF or Excel" />
      <View style={{ paddingHorizontal: S.lg }}>
        {error && !data && <Notice kind="err" onRetry={refresh}>{error}</Notice>}
        {/* the two everyday reports as big tiles */}
        <View style={{ flexDirection: 'row', gap: S.md }}>
          <Feature icon="trending-up" color={SERIES[0]} title="Profit & Loss" sub="vs previous period" onPress={() => open('profit-loss')} />
          <Feature icon="people" color={SERIES[2]} title="Partners" sub="balance to pay" onPress={() => open('partner-settlement')} />
        </View>
        {loading && <View style={{ gap: 12, marginTop: S.xl }}>{[0, 1, 2, 3].map((i) => <Skeleton key={i} h={64} r={16} />)}</View>}
        {data?.groups.map((g) => (
          <Section key={g.key} title={g.title}>
            <Card padded={false}>
              {g.reports.map((r, i) => (
                <Card key={r.name} padded={false} onPress={() => open(r.name)} style={[st.item, i > 0 && st.sep]}>
                  <View style={st.icon}><Ionicons name={ICON[r.icon] ?? 'document-text'} size={20} color={C.ink2} /></View>
                  <View style={{ flex: 1 }}>
                    <Text style={st.title}>{r.title}</Text>
                    <Muted lines={2}>{r.desc}</Muted>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={C.faint} />
                </Card>
              ))}
            </Card>
          </Section>
        ))}
      </View>
    </ScrollView>
  );
}

function Feature({ icon, color, title, sub, onPress }: { icon: IconName; color: string; title: string; sub: string; onPress: () => void }) {
  return (
    <Card onPress={onPress} style={{ flex: 1, backgroundColor: C.night }}>
      <View style={[st.ficon, { backgroundColor: color }]}><Ionicons name={icon} size={20} color="#fff" /></View>
      <Text style={{ color: '#fff', fontSize: 16, fontWeight: '800', marginTop: S.md }}>{title}</Text>
      <Text style={{ color: C.nightMuted, fontSize: 12, marginTop: 2 }}>{sub}</Text>
    </Card>
  );
}

const st = StyleSheet.create({
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: S.lg, shadowOpacity: 0, elevation: 0, borderRadius: 0, backgroundColor: 'transparent' },
  sep: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  icon: { width: 40, height: 40, borderRadius: 13, backgroundColor: C.sunken, alignItems: 'center', justifyContent: 'center' },
  title: { color: C.ink, fontSize: 15, fontWeight: '700', marginBottom: 2 },
  ficon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
