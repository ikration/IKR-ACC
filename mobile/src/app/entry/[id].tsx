import { useState } from 'react';
import { Alert as RNAlert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { api, attachmentUrl, authHeaders, downloadAndShare } from '@/lib/api';
import { useQuery } from '@/lib/useQuery';
import { useAuth } from '@/lib/auth';
import { booksChanged } from '@/lib/store';
import { fmtAmt, fmtDate, TYPE_LABELS } from '@/lib/format';
import { C, R, S, TYPE_STYLE } from '@/lib/theme';
import type { Txn } from '@/lib/types';
import { Amount, Button, Card, Ionicons, Muted, Notice, Row, Section, Skeleton, StatusPill, TypeIcon } from '@/components/ui';
import { ReasonModal } from '@/components/ReasonModal';

type Data = {
  entry: Txn; attachments: { id: number; filename: string; mime: string; size: number }[];
  can: { edit: boolean; delete: boolean; approve: boolean; void: boolean };
};

/** One entry: amount and status first, then details, split and receipts; Approve / Reject stay at the bottom. */
export default function EntryScreen() {
  const { id, msg } = useLocalSearchParams<{ id: string; msg?: string }>();
  const { data, error, loading, refreshing, refresh } = useQuery<Data>(`/transactions/${id}`, { staleMs: 5_000 });
  const { refreshMe } = useAuth();
  const insets = useSafeAreaInsets();
  const [note, setNote] = useState<{ kind: 'ok' | 'err'; text: string } | null>(msg ? { kind: 'ok', text: String(msg) } : null);
  const [busy, setBusy] = useState<string | null>(null);
  const [ask, setAsk] = useState<'reject' | 'void' | null>(null);

  if (loading && !data) return <View style={{ padding: S.lg, gap: 14 }}><Skeleton h={150} r={16} /><Skeleton h={220} r={16} /></View>;
  if (!data) return <View style={{ padding: S.lg }}><Notice kind="err" onRetry={refresh}>{error ?? 'Entry not found.'}</Notice></View>;
  const t = data.entry;
  const ty = TYPE_STYLE[t.type] ?? TYPE_STYLE.transfer;

  const decide = async (decision: 'approve' | 'reject' | 'void', reason?: string) => {
    setBusy(decision); setNote(null);
    try {
      const r = await api<{ message: string }>(`/transactions/${t.id}/decision`, { body: { decision, reason } });
      setNote({ kind: 'ok', text: r.message });
      setAsk(null);
      booksChanged(); refreshMe();
    } catch (e: any) {
      setNote({ kind: 'err', text: e.message });
      setAsk(null);
    } finally { setBusy(null); }
  };
  const del = () => RNAlert.alert('Delete entry', 'Delete this entry? This cannot be undone.', [
    { text: 'Cancel', style: 'cancel' },
    {
      text: 'Delete', style: 'destructive', onPress: async () => {
        setBusy('delete');
        try { await api(`/transactions/${t.id}`, { method: 'DELETE' }); booksChanged(); refreshMe(); router.back(); } catch (e: any) { setNote({ kind: 'err', text: e.message }); } finally { setBusy(null); }
      },
    },
  ]);
  const openFile = async (a: Data['attachments'][number]) => {
    setBusy(`file${a.id}`);
    try { await downloadAndShare(`/api/attachments/${a.id}`, `${a.id}-${a.filename}`, a.mime); }
    catch (e: any) { setNote({ kind: 'err', text: `Could not open ${a.filename}: ${e.message}` }); }
    finally { setBusy(null); }
  };

  const payer = t.paid_by === 'company' ? `Company · ${t.account ?? ''}` : t.paid_by === 'partner' ? `${t.partner ?? ''}${t.method ? ` · ${t.method}` : ''}` : null;
  const actions = data.can.approve;
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Stack.Screen options={{ title: `${TYPE_LABELS[t.type] ?? 'Entry'} #${t.serial_no ?? t.id}` }} />
      <ScrollView contentContainerStyle={{ padding: S.lg, paddingBottom: actions ? 110 : 40 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[C.brand]} />}>
        {note && <Notice kind={note.kind}>{note.text}</Notice>}

        <Card style={{ alignItems: 'center', paddingVertical: S.xl }}>
          <TypeIcon type={t.type} size={52} />
          <Text style={st.typeLabel}>{TYPE_LABELS[t.type]}</Text>
          <Text style={[st.amount, ty.sign > 0 && { color: C.good }, t.status === 'voided' && st.strike]}>
            {ty.sign > 0 ? '+' : ty.sign < 0 ? '−' : ''}AED {fmtAmt(t.amount)}
          </Text>
          {t.currency !== 'AED' && t.foreign_amount ? <Muted>{fmtAmt(t.foreign_amount)} {t.currency} × {t.exchange_rate}</Muted> : null}
          {t.particular ? <Text style={st.particular}>{t.particular}</Text> : null}
          <StatusPill status={t.status} style={{ alignSelf: 'center', marginTop: S.md }} />
        </Card>

        {t.status === 'rejected' && t.reject_reason && <Notice kind="err" style={{ marginTop: S.md }}>Rejected{t.rejecter ? ` by ${t.rejecter}` : ''}: {t.reject_reason}</Notice>}
        {t.status === 'voided' && <Notice kind="warn" style={{ marginTop: S.md }}>Voided{t.voider ? ` by ${t.voider}` : ''}: {t.void_reason}</Notice>}
        {t.status === 'pending' && <Notice kind="warn" style={{ marginTop: S.md }}>Pending: it counts in the balances once a checker approves it.</Notice>}

        <Section title="Details" style={{ marginTop: S.lg }}>
          <Card style={{ paddingVertical: S.xs }}>
            <Row label="Date" icon="calendar-outline">{fmtDate(t.txn_date)}</Row>
            <Row label="Project" icon="folder-outline">{t.project ?? 'Company level'}</Row>
            {t.client ? <Row label={t.type === 'sale' ? 'Customer' : 'Client'} icon="person-outline">{t.client}</Row> : null}
            {t.head ? <Row label="Head" icon="pricetag-outline">{t.head}</Row> : null}
            {payer ? <Row label="Paid by" icon="wallet-outline">{payer}</Row> : null}
            {!t.paid_by && t.partner ? <Row label="Partner" icon="person-circle-outline">{t.partner}</Row> : null}
            {!t.paid_by && t.account ? <Row label={t.type === 'transfer' ? 'From account' : t.type === 'withdrawal' ? 'Paid from' : 'Account'} icon="business-outline">{t.account}</Row> : null}
            {t.to_account ? <Row label="To account" icon="business-outline">{t.to_account}</Row> : null}
            {!t.paid_by && t.method ? <Row label="Method" icon="card-outline">{t.method}</Row> : null}
            {t.comments ? <Row label="Comments" icon="chatbubble-outline">{t.comments}</Row> : null}
            <Row label="Entered by" icon="create-outline">{t.creator ?? '—'}</Row>
            {t.approver ? <Row label="Approved by" icon="checkmark-done-outline">{t.approver}</Row> : null}
          </Card>
        </Section>

        {t.shares?.length ? (
          <Section title={t.type === 'sale' ? 'Sales split' : 'Cost split'}>
            <Card style={{ paddingVertical: S.xs }}>
              {t.shares.map((x) => <Row key={x.partner_id} label={`${x.short_name} · ${Number(x.share_pct)}%`}><Amount v={x.amount} strong /></Row>)}
            </Card>
          </Section>
        ) : null}

        {data.attachments.length > 0 && (
          <Section title={`Receipts (${data.attachments.length})`}>
            {data.attachments.map((a) => (
              <Card key={a.id} style={{ marginBottom: S.md }} onPress={() => openFile(a)}>
                {a.mime.startsWith('image/') && (
                  <Image source={{ uri: attachmentUrl(a.id), headers: authHeaders() }} style={st.img} contentFit="contain" transition={150} />
                )}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Ionicons name={a.mime === 'application/pdf' ? 'document-text-outline' : 'image-outline'} size={20} color={C.ink2} />
                  <Text style={{ color: C.ink, flex: 1, fontWeight: '600' }} numberOfLines={1}>{a.filename}</Text>
                  <Muted>{busy === `file${a.id}` ? 'Opening…' : `${Math.ceil(a.size / 1024)} KB`}</Muted>
                  <Ionicons name="share-outline" size={18} color={C.muted} />
                </View>
              </Card>
            ))}
          </Section>
        )}

        <View style={{ gap: 10, marginTop: S.lg }}>
          {data.can.edit && <Button title="Edit entry" kind="secondary" icon="create-outline" onPress={() => router.push({ pathname: '/entry/new', params: { edit: String(t.id) } })} />}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {data.can.delete && <Button title="Delete" kind="danger" icon="trash-outline" busy={busy === 'delete'} onPress={del} style={{ flex: 1 }} />}
            {data.can.void && <Button title="Void" kind="danger" icon="ban-outline" busy={busy === 'void'} onPress={() => setAsk('void')} style={{ flex: 1 }} />}
          </View>
        </View>
      </ScrollView>

      {actions && (
        <View style={[st.bar, { paddingBottom: S.md + insets.bottom }]}>
          <Button title="Reject" kind="danger" icon="close" style={{ flex: 1 }} busy={busy === 'reject'} onPress={() => setAsk('reject')} />
          <Button title="Approve" kind="good" icon="checkmark" style={{ flex: 1.6 }} busy={busy === 'approve'} onPress={() => decide('approve')} />
        </View>
      )}
      <ReasonModal
        visible={!!ask} title={ask === 'void' ? 'Void this approved entry' : 'Reject this entry'} action={ask === 'void' ? 'Void' : 'Reject'} danger
        onCancel={() => setAsk(null)} onSubmit={(r) => decide(ask!, r)} />
    </View>
  );
}

const st = StyleSheet.create({
  typeLabel: { color: C.muted, fontSize: 13, fontWeight: '700', marginTop: S.sm, textTransform: 'uppercase', letterSpacing: 0.5 },
  amount: { fontSize: 32, fontWeight: '800', color: C.ink, marginTop: 4, fontVariant: ['tabular-nums'] },
  particular: { fontSize: 16, color: C.ink2, marginTop: 6, textAlign: 'center' },
  strike: { textDecorationLine: 'line-through', color: C.faint },
  img: { width: '100%', height: 240, borderRadius: R.md, marginBottom: S.md, backgroundColor: C.sunken },
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', gap: 10, paddingHorizontal: S.lg, paddingTop: S.md, backgroundColor: C.surface, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
});
