import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useApi } from '@/lib/useApi';
import { C } from '@/lib/theme';
import { fmtAmt } from '@/lib/format';
import { Card, Chips, ErrorBox, Fig, H2, Loading, Money, Muted, Row, Status } from '@/components/ui';
import { TxnList } from '@/components/TxnList';
import { AddEntryFab } from '@/components/AddEntry';

const TABS: [string, string][] = [
  ['overview', 'Overview'], ['sale', 'Sales'], ['receipt', 'Receipts'], ['purchase', 'Purchase Cost'], ['expense', 'Expenses'],
  ['undistributed', 'Undistributed Exp'], ['withdrawal', 'Withdrawals'], ['capital', 'Capital Invested'], ['settlement', 'Partner Settlement'],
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

export default function ProjectScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, loading, reload } = useApi<Data>(`/projects/${id}`);
  const [tab, setTab] = useState('overview');
  if (loading && !data) return <Loading />;
  if (!data) return <View style={{ padding: 16 }}><ErrorBox message={error ?? 'Not found.'} onRetry={reload} /></View>;
  const { project: p, partners, totals: t, settlement } = data;
  const header = (
    <View style={{ backgroundColor: '#fff' }}>
      <View style={{ padding: 16, paddingBottom: 4 }}>
        <Text style={st.h1}>{p.name}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
          <Muted>{[p.client ?? 'No client', p.code, p.segment === 'trading' ? 'Trading' : 'Service'].join(' · ')}</Muted>
          <Status s={p.status} />
        </View>
        <Muted style={{ marginTop: 4 }}>Default split {partners.map((x) => `${x.short_name} ${Number(x.sales_pct ?? 0)}%/${Number(x.cost_pct ?? 0)}%`).join(', ')} (sales/cost)</Muted>
      </View>
      <Chips value={tab} options={TABS} onChange={setTab} />
    </View>
  );
  const typed = !['overview', 'settlement'].includes(tab);
  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ title: p.name }} />
      {typed ? (
        <TxnList key={tab} header={header} query={{ project: p.id, type: tab, sort: 'date', dir: 'desc' }} showShares={SPLIT.includes(tab)} partners={partners} empty="No entries on this tab yet." />
      ) : (
        <ScrollView>
          {header}
          <View style={{ padding: 16 }}>
            {tab === 'overview' && t && (
              <>
                <Card>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                    <Fig label="Sales" v={t.sales} /><Fig label="Received" v={t.received} /><Fig label="Outstanding" v={t.outstanding} />
                    <Fig label="Purchase cost" v={t.purchase} /><Fig label="Expenses" v={t.expense} /><Fig label="Net profit" v={t.net_profit} strong />
                    <Fig label="Undistributed" v={t.undistributed} /><Fig label="Withdrawn" v={t.withdrawn} /><Fig label="Capital" v={t.capital} />
                  </View>
                </Card>
                <H2>Cash flow</H2>
                <Card>
                  <Muted>Money in = capital + received. Money out = withdrawals + costs the company paid.</Muted>
                  <Row label="Money in"><Money v={t.inflow} /></Row>
                  <Row label="Money out"><Money v={t.outflow} /></Row>
                  <Row label="Cash balance"><Money v={t.cash_balance} strong /></Row>
                  {t.pending > 0 && <Text style={{ color: C.warn, marginTop: 10 }}>{t.pending} entr{t.pending === 1 ? 'y is' : 'ies are'} pending approval and not counted yet.</Text>}
                </Card>
                <SettlementCards rows={settlement.rows} />
              </>
            )}
            {tab === 'settlement' && <SettlementCards rows={settlement.rows} full />}
          </View>
          <View style={{ height: 90 }} />
        </ScrollView>
      )}
      {data.canAdd && <AddEntryFab project={p.id} types={typed ? [tab] : ['sale', 'receipt', 'purchase', 'expense', 'undistributed', 'withdrawal', 'capital']} />}
    </View>
  );
}

function SettlementCards({ rows, full }: { rows: Settle[]; full?: boolean }) {
  return (
    <>
      <H2>Partner settlement</H2>
      {rows.map((r) => (
        <Card key={r.partner_id}>
          <Text style={{ fontSize: 16, fontWeight: '700', color: C.ink, marginBottom: 4 }}>{r.partner}</Text>
          {full && (
            <>
              <Row label="Earnings (sales share)"><Money v={r.earnings} /></Row>
              <Row label="Cost share"><Money v={-r.cost_share} /></Row>
              <Row label="Net earnings"><Money v={r.net_earnings} /></Row>
              <Row label="Costs paid personally"><Money v={r.paid_personally} /></Row>
              <Row label="Capital invested"><Money v={r.capital} /></Row>
            </>
          )}
          <Row label="Total due"><Money v={r.total_due} /></Row>
          <Row label="Withdrawn"><Money v={-r.withdrawn} /></Row>
          <Row label="Balance to pay"><Money v={r.balance} strong /></Row>
          {r.undistributed > 0.004 && <Muted style={{ marginTop: 6 }}>Undistributed awaiting decision: {fmtAmt(r.undistributed)}</Muted>}
        </Card>
      ))}
    </>
  );
}

const st = StyleSheet.create({ h1: { fontSize: 22, fontWeight: '700', color: C.ink } });
