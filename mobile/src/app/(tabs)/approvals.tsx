import { useState } from 'react';
import { Alert as RNAlert, Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '@/lib/api';
import { useApi } from '@/lib/useApi';
import { useAuth } from '@/lib/auth';
import { C } from '@/lib/theme';
import type { Txn } from '@/lib/types';
import { TxnItem } from '@/components/TxnItem';
import { Alert, Button, ErrorBox, Loading, Muted } from '@/components/ui';

type Data = { canCheck: boolean; canMake: boolean; queue: Txn[]; waiting: number; page: number; pages: number; mine: Txn[] };

export default function Approvals() {
  const { data, error, loading, refreshing, reload, reloadQuiet } = useApi<Data>('/approvals');
  const { refreshMe } = useAuth();
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const insets = useSafeAreaInsets();
  if (loading && !data) return <Loading />;

  const toggle = (id: number) => setSel((x) => { const n = new Set(x); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const all = data?.queue ?? [];
  const allOn = all.length > 0 && all.every((t) => sel.has(t.id));

  const approve = () => {
    const ids = [...sel];
    RNAlert.alert('Approve entries', `Approve ${ids.length} selected entr${ids.length === 1 ? 'y' : 'ies'}? They count in the balances at once.`, [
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
            reloadQuiet(); refreshMe();
          } catch (e: any) {
            setMsg({ kind: 'err', text: e.message });
          } finally { setBusy(false); }
        },
      },
    ]);
  };

  const sections = [
    ...(data?.canCheck ? [{ key: 'queue', title: `Waiting for your check (${data.waiting})`, data: data.queue }] : []),
    ...(data?.canMake ? [{ key: 'mine', title: `My pending and rejected entries (${data.mine.length})`, data: data.mine }] : []),
  ];

  return (
    <View style={{ flex: 1 }}>
      <SectionList
        sections={sections}
        keyExtractor={(t, i) => `${t.id}:${i}`}
        stickySectionHeadersEnabled={false}
        ListHeaderComponent={
          <View style={{ padding: 16, paddingBottom: 0 }}>
            <Muted>Checkers approve or reject entries made by makers. A maker cannot approve their own entry. Entries made by an admin are approved when saved.</Muted>
            {error && <View style={{ marginTop: 12 }}><ErrorBox message={error} onRetry={reload} /></View>}
            {msg && <View style={{ marginTop: 12 }}><Alert kind={msg.kind}>{msg.text}</Alert></View>}
            {data && !data.canCheck && !data.canMake && <View style={{ marginTop: 12 }}><Alert>Your role does not take part in approvals.</Alert></View>}
          </View>
        }
        renderSectionHeader={({ section }) => (
          <View style={st.secHead}>
            <Text style={st.secTitle}>{section.title}</Text>
            {section.key === 'queue' && all.length > 0 && (
              <Pressable onPress={() => setSel(allOn ? new Set() : new Set(all.map((t) => t.id)))} hitSlop={8}>
                <Text style={{ color: C.brand, fontWeight: '600' }}>{allOn ? 'Clear' : 'Select all'}</Text>
              </Pressable>
            )}
          </View>
        )}
        renderItem={({ item, section }) => section.key === 'queue'
          ? <TxnItem t={item} selected={sel.has(item.id)} onSelect={() => toggle(item.id)} />
          : (
            <View>
              <TxnItem t={item} />
              {item.status === 'rejected' && item.reject_reason ? <Text style={st.reason}>Rejected: {item.reject_reason}</Text> : null}
            </View>
          )}
        renderSectionFooter={({ section }) => section.data.length === 0
          ? <Muted style={{ paddingHorizontal: 16, paddingVertical: 12 }}>{section.key === 'queue' ? 'Nothing to check. 🎉' : 'None.'}</Muted>
          : section.key === 'queue' && data && data.pages > 1 ? <Muted style={{ padding: 16 }}>Showing the oldest 50 of {data.waiting}. Approve these to see the next ones.</Muted> : null}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { reload(); refreshMe(); }} colors={[C.brand]} />}
        contentContainerStyle={{ paddingBottom: sel.size ? 90 : 24 }}
      />
      {sel.size > 0 && (
        <View style={[st.bar, { paddingBottom: 12 + insets.bottom * 0 }]}>
          <Text style={{ flex: 1, color: C.ink, fontWeight: '600' }}>{sel.size} selected</Text>
          <Button title={`Approve selected (${sel.size})`} kind="good" icon="checkmark" onPress={approve} busy={busy} />
        </View>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  secHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 18, paddingBottom: 8 },
  secTitle: { fontSize: 17, fontWeight: '700', color: C.ink, flex: 1 },
  reason: { backgroundColor: C.badSoft, color: C.bad, paddingHorizontal: 16, paddingVertical: 6, fontSize: 13 },
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: C.line, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
});
