import { useState } from 'react';
import { Alert as RNAlert, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { api } from '@/lib/api';
import { useQuery } from '@/lib/useQuery';
import { useAuth } from '@/lib/auth';
import { booksChanged } from '@/lib/store';
import { fmtAmt } from '@/lib/format';
import { C, S, shadow } from '@/lib/theme';
import type { Txn } from '@/lib/types';
import { TxnRow } from '@/components/TxnRow';
import { Button, Empty, Notice, ScreenTitle, Segmented, SkeletonList } from '@/components/ui';

type Data = { canCheck: boolean; canMake: boolean; queue: Txn[]; waiting: number; page: number; pages: number; mine: Txn[] };

/** Checkers approve entries in bulk (select, then Approve); makers follow their pending and rejected entries. */
export default function Approvals() {
  const { data, error, loading, refreshing, refresh } = useQuery<Data>('/approvals', { staleMs: 10_000 });
  const { refreshMe } = useAuth();
  const [tab, setTab] = useState<'queue' | 'mine'>('queue');
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const showQueue = data ? (data.canCheck && (tab === 'queue' || !data.canMake)) : tab === 'queue';
  const list = (showQueue ? data?.queue : data?.mine) ?? [];
  const allOn = list.length > 0 && list.every((t) => sel.has(t.id));
  const selTotal = list.filter((t) => sel.has(t.id)).reduce((x, t) => x + Number(t.amount), 0);
  const toggle = (id: number) => setSel((x) => { const n = new Set(x); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const approve = () => {
    const ids = [...sel];
    RNAlert.alert('Approve entries', `Approve ${ids.length} entr${ids.length === 1 ? 'y' : 'ies'} (AED ${fmtAmt(selTotal)})? They count in the balances at once.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Approve', onPress: async () => {
          setBusy(true); setMsg(null);
          try {
            const r = await api<{ approved: number[]; failed: { id: number; error: string }[] }>('/approvals', { body: { ids } });
            setSel(new Set());
            setMsg(r.failed.length
              ? { kind: 'err', text: `${r.approved.length} approved. ${r.failed.length} could not be approved: ${r.failed[0].error}` }
              : { kind: 'ok', text: `${r.approved.length} entr${r.approved.length === 1 ? 'y' : 'ies'} approved.` });
            booksChanged(); refreshMe();
          } catch (e: any) { setMsg({ kind: 'err', text: e.message }); } finally { setBusy(false); }
        },
      },
    ]);
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScreenTitle title="Approvals" sub={data?.canCheck ? `${data.waiting} waiting for a checker` : 'Your entries that are not approved yet'} />
      {data?.canCheck && data.canMake && (
        <Segmented style={{ marginHorizontal: S.lg, marginBottom: S.sm }} value={tab} onChange={(v) => { setTab(v); setSel(new Set()); }}
          options={[['queue', `To check (${data.waiting})`], ['mine', `My entries (${data.mine.length})`]]} />
      )}
      <FlatList
        data={list}
        keyExtractor={(t) => String(t.id)}
        renderItem={({ item }) => showQueue
          ? <TxnRow t={item} selected={sel.has(item.id)} onSelect={() => toggle(item.id)} />
          : (
            <View>
              <TxnRow t={item} />
              {item.status === 'rejected' && item.reject_reason ? <Text style={st.reason}>Rejected: {item.reject_reason}</Text> : null}
            </View>
          )}
        ItemSeparatorComponent={() => <View style={st.sep} />}
        ListHeaderComponent={
          <View style={{ paddingHorizontal: S.lg }}>
            {error && <Notice kind="err" onRetry={refresh}>{error}</Notice>}
            {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
            {data && !data.canCheck && !data.canMake && <Notice>Your role does not take part in approvals.</Notice>}
            {showQueue && list.length > 0 && (
              <View style={st.bar0}>
                <Text style={st.hint}>Tap an entry to open it; tick to approve in bulk.</Text>
                <Pressable onPress={() => setSel(allOn ? new Set() : new Set(list.map((t) => t.id)))} hitSlop={8}>
                  <Text style={st.link}>{allOn ? 'Clear' : 'Select all'}</Text>
                </Pressable>
              </View>
            )}
          </View>
        }
        ListEmptyComponent={loading ? <SkeletonList /> : showQueue
          ? <Empty icon="checkmark-done-circle-outline" title="All caught up" text="Nothing is waiting for your check." />
          : <Empty icon="document-text-outline" title="No open entries" text="Your pending and rejected entries show here." />}
        ListFooterComponent={showQueue && data && data.pages > 1 ? <Text style={[st.hint, { padding: S.lg }]}>Showing the oldest 50 of {data.waiting}. Approve these to see the next ones.</Text> : <View style={{ height: 110 }} />}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { refresh(); refreshMe(); }} colors={[C.brand]} />}
      />
      {sel.size > 0 && (
        <View style={st.bar}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: C.ink, fontWeight: '800' }}>{sel.size} selected</Text>
            <Text style={st.hint}>AED {fmtAmt(selTotal)}</Text>
          </View>
          <Button title="Approve" kind="good" icon="checkmark-done" onPress={approve} busy={busy} />
        </View>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: C.line, marginLeft: 68 },
  reason: { backgroundColor: C.badSoft, color: C.bad, paddingHorizontal: S.lg, paddingVertical: 8, fontSize: 13 },
  bar0: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: S.sm },
  hint: { color: C.muted, fontSize: 12.5 },
  link: { color: C.brand, fontWeight: '700' },
  bar: { position: 'absolute', left: S.md, right: S.md, bottom: S.md, backgroundColor: C.surface, borderRadius: 18, padding: S.md, flexDirection: 'row', alignItems: 'center', gap: 12, ...shadow, elevation: 8 },
});
