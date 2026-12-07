import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@/lib/useQuery';
import { C, S, T } from '@/lib/theme';
import { fmtAmt } from '@/lib/format';
import { Amount, Button, Card, Chips, Figure, Muted, Notice, Row, Section, Skeleton, StatusPill, Tag } from '@/components/ui';
import { TxnList } from '@/components/TxnList';
import { HBars } from '@/components/charts';
import { useQuickAdd } from '@/components/QuickAdd';

const TABS = [
  { value: 'overview', label: 'Overview' }, { value: 'sale', label: 'Sales' }, { value: 'receipt', label: 'Receipts' }, { value: 'purchase', label: 'Purchase' },
  { value: 'expense', label: 'Expenses' }, { value: 'undistributed', label: 'Undistributed' }, { value: 'withdrawal', label: 'Withdrawals' }, { value: 'capital', label: 'Capital' },
  { value: 'settlement', label: 'Settlement' },
];
const SPLIT = ['sale', 'purchase', 'expense'];

type Settle = { partner_id: number; partner: string; earnings: number; cost_share: number; net_earnings: number; paid_personally: number; capital: number; personal_invested: number; total_due: number; withdrawn: number; balance: number; undistributed: number };
type Data = {
  project: { id: number; code: string; name: string; status: string; segment: string; client: string | null };
  partners: { id: number; name: string; short_name: string; sales_pct: number | null; cost_pct: number | null }[];
  totals: Record<string, number> | null;
  settlement: { rows: Settle[]; total: Settle };
  canAdd: boolean;
};

/** A project: profit summary, where the money went, cash flow and partner settlement, and its entries by type. */
export default function ProjectScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, loading, refresh } = useQuery<Data>(`/projects/${id}`);
  const [tab, setTab] = useState('overview');
  const { open, canAdd } = useQuickAdd();
  if (loading && !data) return <View style={{ padding: S.lg, gap: 14 }}><Skeleton h={130} r={16} /><Skeleton h={200} r={16} /></View>;
  if (!data) return <View style={{ padding: S.lg }}><Notice kind="err" onRetry={refresh}>{error ?? 'Not found.'}</Notice></View>;
  const { project: p, partners, totals: t, settlement } = data;
  const typed = !['overview', 'settlement'].includes(tab);
  const margin = t?.sales ? (t.net_profit / t.sales) * 100 : null;

  const header = (
    <View>
      <View style={{ paddingHorizontal: S.lg, paddingTop: S.sm }}>
        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginBottom: S.sm }}>
          <Tag>{p.segment === 'trading' ? 'Trading' : 'Service'}</Tag>
          <StatusPill status={p.status} />
          <Tag>{p.code}</Tag>
        </View>
        <Text style={[T.h1, { color: C.ink }]}>{p.name}</Text>
        <Muted>{p.client ?? 'No client'} · split {partners.map((x) => `${x.short_name} ${Number(x.sales_pct ?? 0)}/${Number(x.cost_pct ?? 0)}%`).join(', ')}</Muted>
        {t && (
          <Card style={{ marginTop: S.md, flexDirection: 'row' }}>
            <View style={{ flex: 1 }}>
              <Text style={st.label}>Net profit</Text>
              <Amount v={t.net_profit} strong style={{ fontSize: 26 }} />
              <Text style={st.sub}>{margin == null ? '—' : `${margin.toFixed(1)}% margin`}</Text>
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <Mini label="Sales" v={t.sales} /><Mini label="Costs" v={t.costs} /><Mini label="To collect" v={t.outstanding} />
            </View>
          </Card>
        )}
      </View>
      <Chips value={tab} options={TABS} onChange={setTab} dense style={{ paddingVertical: S.md }} />
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Stack.Screen options={{ title: p.code || 'Project' }} />
      {typed ? (
        <TxnList key={tab} header={header} query={{ project: p.id, type: tab, sort: 'date', dir: 'desc' }} showShares={SPLIT.includes(tab)} partners={partners} empty="No entries of this type yet." />
      ) : (
        <ScrollView contentContainerStyle={{ paddingBottom: 100 }}>
          {header}
          <View style={{ paddingHorizontal: S.lg }}>
            {tab === 'overview' && t && (
              <>
                <Card>
                  <Text style={st.cardTitle}>Where the money went</Text>
                  <HBars chart={{ title: '', kind: 'hbar', labels: ['Purchase cost', 'Expenses', 'Withdrawn', 'Undistributed'], series: [{ name: 'AED', values: [t.purchase, t.expense, t.withdrawn, t.undistributed] }] }} />
                </Card>
                <Section title="Cash flow">
                  <Card style={{ paddingVertical: S.xs }}>
                    <Row label="Money in" icon="arrow-down-circle-outline"><Amount v={t.inflow} /></Row>
                    <Row label="Money out" icon="arrow-up-circle-outline"><Amount v={t.outflow} /></Row>
                    <Row label="Cash balance" icon="wallet-outline"><Amount v={t.cash_balance} strong /></Row>
                    <Muted style={{ paddingVertical: S.sm }}>In = capital + money received. Out = withdrawals + costs the company paid.</Muted>
                  </Card>
                  {t.pending > 0 && <Notice kind="warn" style={{ marginTop: S.md }}>{t.pending} entr{t.pending === 1 ? 'y is' : 'ies are'} pending approval and not counted yet.</Notice>}
                </Section>
                <SettlementCards rows={settlement.rows} />
              </>
            )}
            {tab === 'settlement' && <SettlementCards rows={settlement.rows} full />}
            <Button title="Project P&L report" kind="secondary" icon="pie-chart-outline" style={{ marginTop: S.lg }}
              onPress={() => router.push({ pathname: '/report/[name]', params: { name: 'project-pl', project: String(p.id) } })} />
          </View>
        </ScrollView>
      )}
      {data.canAdd && canAdd && (
        <View style={st.fabWrap}>
          <Button title={typed ? `Add ${TABS.find((x) => x.value === tab)?.label.replace(/s$/, '').toLowerCase()}` : 'Add entry'} icon="add" size="lg" style={st.fab}
            onPress={() => open({ project: p.id, types: typed ? [tab] : ['sale', 'receipt', 'purchase', 'expense', 'undistributed', 'withdrawal', 'capital'] })} />
        </View>
      )}
    </View>
  );
}

const Mini = ({ label, v }: { label: string; v: number }) => (
  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={st.sub}>{label}</Text><Text style={st.mini}>{fmtAmt(v)}</Text></View>
);

function SettlementCards({ rows, full }: { rows: Settle[]; full?: boolean }) {
  return (
    <Section title="Partner settlement">
      {rows.map((r) => (
        <Card key={r.partner_id} style={{ marginBottom: S.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: S.sm }}>
            <Text style={st.cardTitle}>{r.partner}</Text>
            <View style={{ alignItems: 'flex-end' }}><Text style={st.sub}>Balance to pay</Text><Amount v={r.balance} strong style={{ fontSize: 18 }} /></View>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {full && <><Figure label="Earnings" v={r.earnings} /><Figure label="Cost share" v={-r.cost_share} /><Figure label="Net earnings" v={r.net_earnings} />
              <Figure label="Paid personally" v={r.paid_personally} /><Figure label="Capital" v={r.capital} /></>}
            <Figure label="Total due" v={r.total_due} /><Figure label="Withdrawn" v={-r.withdrawn} />
          </View>
          {r.undistributed > 0.004 && <Muted style={{ marginTop: 6 }}>Undistributed awaiting decision: {fmtAmt(r.undistributed)}</Muted>}
        </Card>
      ))}
    </Section>
  );
}

const st = StyleSheet.create({
  label: { color: C.muted, fontSize: 12, fontWeight: '600' },
  sub: { color: C.muted, fontSize: 12 },
  mini: { color: C.ink, fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  cardTitle: { ...T.h3, color: C.ink, marginBottom: S.sm },
  fabWrap: { position: 'absolute', right: S.lg, bottom: S.lg },
  fab: { borderRadius: 18, paddingHorizontal: 20, shadowColor: C.brand, shadowOpacity: 0.35, shadowRadius: 10, shadowOffset: { width: 0, height: 6 }, elevation: 6 },
});
