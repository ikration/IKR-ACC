import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useApi } from '@/lib/useApi';
import { C } from '@/lib/theme';
import { ErrorBox, Fig, Loading, Muted, Status } from '@/components/ui';

type P = { project_id: number; code: string; name: string; client: string | null; status: string; segment: string; sales: number; received: number; outstanding: number; costs: number; net_profit: number; pending: number };

export default function Projects() {
  const { data, error, loading, refreshing, reload } = useApi<{ projects: P[] }>('/projects');
  if (loading && !data) return <Loading />;
  return (
    <FlatList
      data={data?.projects ?? []}
      keyExtractor={(p) => String(p.project_id)}
      contentContainerStyle={{ padding: 16 }}
      ListHeaderComponent={error ? <ErrorBox message={error} onRetry={reload} /> : undefined}
      ListEmptyComponent={<Muted>No projects yet.</Muted>}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} colors={[C.brand]} />}
      renderItem={({ item: p }) => (
        <Pressable onPress={() => router.push(`/project/${p.project_id}`)} style={({ pressed }) => [st.card, pressed && { opacity: 0.85 }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={st.name} numberOfLines={1}>{p.name}</Text>
            <Status s={p.status} />
          </View>
          <Muted>{[p.client, p.code, p.segment === 'trading' ? 'Trading' : 'Service'].filter(Boolean).join(' · ')}</Muted>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 8 }}>
            <Fig label="Sales" v={p.sales} /><Fig label="Received" v={p.received} /><Fig label="Outstanding" v={p.outstanding} />
            <Fig label="Costs" v={p.costs} /><Fig label="Net profit" v={p.net_profit} strong />
            {p.pending > 0 && <View style={{ width: '33.3%', paddingVertical: 4 }}><Text style={{ color: C.muted, fontSize: 11 }}>Pending</Text><Text style={{ color: C.warn, fontWeight: '700' }}>{p.pending}</Text></View>}
          </View>
        </Pressable>
      )}
    />
  );
}

const st = StyleSheet.create({
  card: { backgroundColor: '#fff', borderRadius: 10, borderWidth: 1, borderColor: C.line, padding: 14, marginBottom: 12 },
  name: { color: C.brand, fontSize: 17, fontWeight: '700', flexShrink: 1 },
});
