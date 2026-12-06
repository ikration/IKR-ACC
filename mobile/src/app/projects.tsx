import { useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@/lib/useQuery';
import { fmtWhole } from '@/lib/format';
import { C, S } from '@/lib/theme';
import { Amount, Card, Chips, Empty, Input, Notice, SkeletonList, StatusPill, Tag } from '@/components/ui';

type P = { project_id: number; code: string; name: string; client: string | null; status: string; segment: string; sales: number; received: number; outstanding: number; costs: number; net_profit: number; pending: number };

/** All projects with sales, costs, profit and margin; search and Active / Closed / All. */
export default function Projects() {
  const { data, error, loading, refreshing, refresh } = useQuery<{ projects: P[] }>('/projects', { staleMs: 60_000 });
  const [q, setQ] = useState('');
  const [show, setShow] = useState<'active' | 'closed' | ''>('active');
  const list = useMemo(() => (data?.projects ?? []).filter((p) => (!show || p.status === show) && (!q || `${p.name} ${p.client ?? ''} ${p.code}`.toLowerCase().includes(q.toLowerCase()))), [data, q, show]);
  return (
    <FlatList
      style={{ backgroundColor: C.bg }}
      data={list}
      keyExtractor={(p) => String(p.project_id)}
      contentContainerStyle={{ paddingBottom: 32 }}
      ListHeaderComponent={
        <View style={{ paddingTop: S.sm, gap: S.sm, marginBottom: S.sm }}>
          <View style={{ paddingHorizontal: S.lg }}><Input value={q} onChangeText={setQ} placeholder="Search projects or clients" icon="search" clear style={{ backgroundColor: C.surface }} /></View>
          <Chips value={show} onChange={setShow} dense options={[{ value: 'active', label: 'Active' }, { value: 'closed', label: 'Closed' }, { value: '', label: 'All' }]} />
          {error && <View style={{ paddingHorizontal: S.lg }}><Notice kind="err" onRetry={refresh}>{error}</Notice></View>}
        </View>
      }
      ListEmptyComponent={loading ? <SkeletonList n={5} /> : <Empty icon="folder-open-outline" title="No projects" />}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[C.brand]} />}
      renderItem={({ item: p }) => {
        const margin = p.sales ? (p.net_profit / p.sales) * 100 : null;
        const recv = p.sales ? Math.min(1, p.received / p.sales) : 0;
        return (
          <Card onPress={() => router.push(`/project/${p.project_id}`)} style={{ marginHorizontal: S.lg, marginBottom: S.md }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Text style={st.name} numberOfLines={1}>{p.name}</Text>
                <Text style={st.sub} numberOfLines={1}>{[p.client ?? 'No client', p.code].join(' · ')}</Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                <Amount v={p.net_profit} strong style={{ fontSize: 17 }} />
                <Text style={st.sub}>{margin == null ? 'net profit' : `${margin.toFixed(0)}% margin`}</Text>
              </View>
            </View>
            <View style={st.figs}>
              <Fig label="Sales" v={p.sales} /><Fig label="Costs" v={p.costs} /><Fig label="To collect" v={p.outstanding} />
            </View>
            <View style={st.track}><View style={{ width: `${recv * 100}%`, height: '100%', backgroundColor: C.good, borderRadius: 3 }} /></View>
            <View style={{ flexDirection: 'row', gap: 6, marginTop: 10, alignItems: 'center' }}>
              <Text style={[st.sub, { flex: 1 }]}>{Math.round(recv * 100)}% of sales received</Text>
              <Tag>{p.segment === 'trading' ? 'Trading' : 'Service'}</Tag>
              {p.status !== 'active' && <StatusPill status={p.status} />}
              {p.pending > 0 && <Tag color={C.warn} bg={C.warnSoft}>{p.pending} pending</Tag>}
            </View>
          </Card>
        );
      }}
    />
  );
}

const Fig = ({ label, v }: { label: string; v: number }) => (
  <View style={{ flex: 1 }}><Text style={st.sub}>{label}</Text><Text style={st.fig}>{fmtWhole(v)}</Text></View>
);

const st = StyleSheet.create({
  name: { color: C.ink, fontSize: 16, fontWeight: '800' },
  sub: { color: C.muted, fontSize: 12, marginTop: 2 },
  figs: { flexDirection: 'row', marginTop: S.md, marginBottom: S.sm },
  fig: { color: C.ink, fontWeight: '700', fontSize: 15, fontVariant: ['tabular-nums'] },
  track: { height: 6, borderRadius: 3, backgroundColor: C.sunken, overflow: 'hidden' },
});
