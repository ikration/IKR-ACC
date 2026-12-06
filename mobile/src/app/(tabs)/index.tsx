import { useEffect } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradientFallback } from '@/components/Hero';
import { router } from 'expo-router';
import { useApi } from '@/lib/useApi';
import { useAuth } from '@/lib/auth';
import { fmtAmt } from '@/lib/format';
import { C } from '@/lib/theme';
import { Alert, Card, ErrorBox, Fig, H2, Loading, Money, Muted, Stat, Status } from '@/components/ui';
import { AddEntryFab } from '@/components/AddEntry';

type Dash = {
  company: { total: number; bank: number; cash: number; accounts: { id: number; name: string; kind: string; balance: number }[] } | null;
  receivables: { outstanding: number; owing: number; clients: { id: number; name: string; sales: number; received: number; outstanding: number }[] };
  partners: { id: number; name: string; totalDue: number; withdrawn: number; balance: number; undistributed: number }[];
  pending: number;
  projects: { id: number; name: string; client: string | null; status: string; sales: number; received: number; outstanding: number; costs: number; net: number; pending: number }[];
};

export default function Dashboard() {
  const { data, error, loading, refreshing, reload } = useApi<Dash>('/dashboard');
  const { me, refreshMe } = useAuth();
  useEffect(() => { if (data) refreshMe(); }, [data?.pending]); // keeps the Approvals badge in step
  if (loading && !data) return <Loading />;
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={st.wrap} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} colors={[C.brand]} />}>
        <Text style={st.h1}>Dashboard</Text>
        <Muted style={{ marginBottom: 14 }}>All figures in AED. Only approved entries are counted.</Muted>
        {me?.mustChangePassword && <Alert kind="warn">Please change your temporary password on the web portal (Profile).</Alert>}
        {error && <ErrorBox message={error} onRetry={reload} />}
        {data && (
          <>
            {data.company ? (
              <LinearGradientFallback>
                <Text style={st.heroLabel}>COMPANY BANK + CASH BALANCE</Text>
                <Text style={st.heroValue}>AED {fmtAmt(data.company.total)}</Text>
                <View style={st.heroRow}>
                  <Text style={st.heroSub}>Bank: <Text style={st.b}>{fmtAmt(data.company.bank)}</Text></Text>
                  <Text style={st.heroSub}>Cash: <Text style={st.b}>{fmtAmt(data.company.cash)}</Text></Text>
                  {data.company.accounts.map((a) => <Text key={a.id} style={st.heroSub}>{a.name}: <Text style={st.b}>{fmtAmt(a.balance)}</Text></Text>)}
                </View>
              </LinearGradientFallback>
            ) : <Alert>You have access to selected projects only, so company bank balances are not shown.</Alert>}

            <Stat label="Receivables outstanding" value={<Money v={data.receivables.outstanding} style={st.statValue} />}>
              <Muted>{data.receivables.owing} client(s) owe money</Muted>
            </Stat>
            {data.partners.map((p) => (
              <Stat key={p.id} label={`Balance to pay · ${p.name}`} value={<Money v={p.balance} style={st.statValue} />}>
                <Muted>Undistributed awaiting decision: {fmtAmt(p.undistributed)}</Muted>
              </Stat>
            ))}
            <Stat label="Pending approvals" value={String(data.pending)} onPress={() => router.navigate('/approvals')}>
              <Text style={{ color: C.brand, fontSize: 13, marginTop: 2 }}>Open the approval queue →</Text>
            </Stat>

            <H2>Projects</H2>
            <Card style={{ padding: 0 }}>
              {data.projects.map((p, i) => (
                <Pressable key={p.id} onPress={() => router.push(`/project/${p.id}`)} style={({ pressed }) => [st.proj, i > 0 && st.sep, pressed && { backgroundColor: C.bg }]}>
                  <View style={st.projHead}>
                    <Text style={st.projName} numberOfLines={1}>{p.name}</Text>
                    {p.status === 'closed' && <Status s="closed" />}
                    {p.pending > 0 && <Text style={st.pend}>{p.pending} pending</Text>}
                  </View>
                  {p.client ? <Muted>{p.client}</Muted> : null}
                  <View style={st.grid}>
                    <Fig label="Sales" v={p.sales} /><Fig label="Received" v={p.received} /><Fig label="Outstanding" v={p.outstanding} />
                    <Fig label="Costs" v={p.costs} /><Fig label="Net profit" v={p.net} strong />
                  </View>
                </Pressable>
              ))}
              {!data.projects.length && <Muted style={{ padding: 16 }}>No projects yet.</Muted>}
            </Card>

            <H2>Receivables by client</H2>
            <Card style={{ padding: 0 }}>
              {data.receivables.clients.map((r, i) => (
                <View key={r.id} style={[st.line, i > 0 && st.sep]}>
                  <Text style={{ flex: 1, color: C.ink }}>{r.name}</Text>
                  <Money v={r.outstanding} strong />
                </View>
              ))}
              {!data.receivables.clients.length && <Muted style={{ padding: 16 }}>No sales yet.</Muted>}
            </Card>

            <H2>Partners across all projects</H2>
            <Card style={{ padding: 0 }}>
              {data.partners.map((p, i) => (
                <View key={p.id} style={[{ padding: 14 }, i > 0 && st.sep]}>
                  <Text style={{ fontWeight: '600', color: C.ink, marginBottom: 6 }}>{p.name}</Text>
                  <View style={st.grid}>
                    <Fig label="Total due" v={p.totalDue} /><Fig label="Withdrawn" v={p.withdrawn} /><Fig label="Balance to pay" v={p.balance} strong />
                  </View>
                </View>
              ))}
            </Card>
          </>
        )}
      </ScrollView>
      <AddEntryFab />
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { padding: 16, paddingBottom: 90 },
  h1: { fontSize: 26, fontWeight: '700', color: C.ink },
  heroLabel: { color: '#fff', opacity: 0.9, fontSize: 12, letterSpacing: 0.5 },
  heroValue: { color: '#fff', fontSize: 34, fontWeight: '800', marginVertical: 6 },
  heroRow: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 4 },
  heroSub: { color: '#fff', fontSize: 14 },
  b: { fontWeight: '700' },
  statValue: { fontSize: 24, fontWeight: '700' },
  proj: { padding: 14 },
  sep: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  projHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  projName: { color: C.brand, fontSize: 16, fontWeight: '600', flexShrink: 1 },
  pend: { color: C.warn, backgroundColor: C.warnSoft, fontSize: 12, fontWeight: '600', paddingHorizontal: 8, borderRadius: 999, overflow: 'hidden' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 6 },
  line: { flexDirection: 'row', padding: 14, alignItems: 'center' },
});
