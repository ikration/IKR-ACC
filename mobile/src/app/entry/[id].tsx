import { useState } from 'react';
import { Alert as RNAlert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import Ionicons from '@expo/vector-icons/Ionicons';
import { api, attachmentUrl, authHeaders } from '@/lib/api';
import { useApi } from '@/lib/useApi';
import { useAuth } from '@/lib/auth';
import { fmtAmt, fmtDate, TYPE_LABELS } from '@/lib/format';
import { C } from '@/lib/theme';
import type { Txn } from '@/lib/types';
import { Alert, Button, Card, ErrorBox, H2, Loading, Money, Muted, Row, Status } from '@/components/ui';
import { ReasonModal } from '@/components/ReasonModal';

type Data = {
  entry: Txn; attachments: { id: number; filename: string; mime: string; size: number }[];
  can: { edit: boolean; delete: boolean; approve: boolean; void: boolean };
};

export default function EntryScreen() {
  const { id, msg } = useLocalSearchParams<{ id: string; msg?: string }>();
  const { data, error, loading, refreshing, reload, reloadQuiet } = useApi<Data>(`/transactions/${id}`);
  const { refreshMe } = useAuth();
  const [note, setNote] = useState<{ kind: 'ok' | 'err'; text: string } | null>(msg ? { kind: 'ok', text: String(msg) } : null);
  const [busy, setBusy] = useState<string | null>(null);
  const [ask, setAsk] = useState<'reject' | 'void' | null>(null);
  if (loading && !data) return <Loading />;
  if (!data) return <View style={{ padding: 16 }}><ErrorBox message={error ?? 'Entry not found.'} onRetry={reload} /></View>;
  const t = data.entry;

  const decide = async (decision: 'approve' | 'reject' | 'void', reason?: string) => {
    setBusy(decision); setNote(null);
    try {
      const r = await api<{ message: string }>(`/transactions/${t.id}/decision`, { body: { decision, reason } });
      setNote({ kind: 'ok', text: r.message });
      setAsk(null);
      reloadQuiet(); refreshMe();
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
        try { await api(`/transactions/${t.id}`, { method: 'DELETE' }); refreshMe(); router.back(); } catch (e: any) { setNote({ kind: 'err', text: e.message }); } finally { setBusy(null); }
      },
    },
  ]);
  const openFile = async (a: Data['attachments'][number]) => {
    try {
      setBusy(`file${a.id}`);
      const dir = new Directory(Paths.cache, 'attachments');
      dir.create({ idempotent: true, intermediates: true });
      const dest = new File(dir, `${a.id}-${a.filename.replace(/[^\w.-]+/g, '_')}`);
      const f = await File.downloadFileAsync(attachmentUrl(a.id), dest, { headers: authHeaders(), idempotent: true });
      await Sharing.shareAsync(f.uri, { mimeType: a.mime, dialogTitle: a.filename });
    } catch (e: any) {
      setNote({ kind: 'err', text: `Could not open ${a.filename}: ${e.message}` });
    } finally { setBusy(null); }
  };

  const payer = t.paid_by === 'company' ? `Company · ${t.account ?? ''}` : t.paid_by === 'partner' ? `${t.partner ?? ''}${t.method ? ` · ${t.method}` : ''}` : null;
  return (
    <>
      <Stack.Screen options={{ title: `${TYPE_LABELS[t.type] ?? 'Entry'} #${t.serial_no ?? t.id}` }} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} colors={[C.brand]} />}>
        {note && <Alert kind={note.kind}>{note.text}</Alert>}
        <Card>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={st.type}>{TYPE_LABELS[t.type]} #{t.serial_no ?? t.id}</Text>
            <Status s={t.status} />
          </View>
          <Text style={st.amount}>AED {fmtAmt(t.amount)}</Text>
          {t.currency !== 'AED' && t.foreign_amount ? <Muted>{fmtAmt(t.foreign_amount)} {t.currency} × {t.exchange_rate}</Muted> : null}
          {t.particular ? <Text style={st.particular}>{t.particular}</Text> : null}
        </Card>
        {t.status === 'rejected' && t.reject_reason && <Alert kind="err">Rejected{t.rejecter ? ` by ${t.rejecter}` : ''}: {t.reject_reason}</Alert>}
        {t.status === 'voided' && <Alert kind="warn">Voided{t.voider ? ` by ${t.voider}` : ''}: {t.void_reason}</Alert>}
        {t.status === 'pending' && <Alert kind="warn">Pending: a checker must approve it before it counts in balances.</Alert>}

        <Card>
          <Row label="Date">{fmtDate(t.txn_date)}</Row>
          <Row label="Project">{t.project ?? 'Company level'}</Row>
          {t.client ? <Row label={t.type === 'sale' ? 'Customer' : 'Client'}>{t.client}</Row> : null}
          {t.head ? <Row label="Head">{t.head}</Row> : null}
          {payer ? <Row label="Paid by">{payer}</Row> : null}
          {!t.paid_by && t.partner ? <Row label="Partner">{t.partner}</Row> : null}
          {!t.paid_by && t.account ? <Row label={t.type === 'transfer' ? 'From account' : t.type === 'withdrawal' ? 'Paid from' : 'Account'}>{t.account}</Row> : null}
          {t.to_account ? <Row label="To account">{t.to_account}</Row> : null}
          {!t.paid_by && t.method ? <Row label="Method">{t.method}</Row> : null}
          {t.comments ? <Row label="Comments">{t.comments}</Row> : null}
          <Row label="Entered by">{t.creator ?? '—'}</Row>
          {t.approver ? <Row label="Approved by">{t.approver}</Row> : null}
        </Card>

        {t.shares?.length ? (
          <>
            <H2>{t.type === 'sale' ? 'Sales split' : 'Cost split'}</H2>
            <Card>
              {t.shares.map((x) => <Row key={x.partner_id} label={`${x.short_name} (${Number(x.share_pct)}%)`}><Money v={x.amount} /></Row>)}
            </Card>
          </>
        ) : null}

        {data.attachments.length > 0 && (
          <>
            <H2>Attachments</H2>
            {data.attachments.map((a) => (
              <Card key={a.id}>
                {a.mime.startsWith('image/') && (
                  <Image source={{ uri: attachmentUrl(a.id), headers: authHeaders() }} style={{ width: '100%', height: 220, borderRadius: 8, marginBottom: 8 }} contentFit="contain" />
                )}
                <Pressable onPress={() => openFile(a)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Ionicons name={a.mime === 'application/pdf' ? 'document-text-outline' : 'image-outline'} size={20} color={C.brand} />
                  <Text style={{ color: C.brand, flex: 1 }} numberOfLines={1}>{a.filename}</Text>
                  <Muted>{busy === `file${a.id}` ? 'Opening…' : `${Math.ceil(a.size / 1024)} KB`}</Muted>
                </Pressable>
              </Card>
            ))}
          </>
        )}

        <View style={{ gap: 10, marginTop: 8 }}>
          {data.can.approve && (
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button title="Approve" kind="good" icon="checkmark" style={{ flex: 1 }} busy={busy === 'approve'} onPress={() => decide('approve')} />
              <Button title="Reject" kind="danger" icon="close" style={{ flex: 1 }} busy={busy === 'reject'} onPress={() => setAsk('reject')} />
            </View>
          )}
          {data.can.edit && <Button title="Edit" kind="secondary" icon="create-outline" onPress={() => router.push({ pathname: '/entry/new', params: { edit: String(t.id) } })} />}
          {data.can.delete && <Button title="Delete" kind="secondary" icon="trash-outline" busy={busy === 'delete'} onPress={del} />}
          {data.can.void && <Button title="Void entry" kind="secondary" icon="ban-outline" busy={busy === 'void'} onPress={() => setAsk('void')} />}
        </View>
      </ScrollView>
      <ReasonModal
        visible={!!ask} title={ask === 'void' ? 'Void this approved entry' : 'Reject this entry'} action={ask === 'void' ? 'Void' : 'Reject'} danger
        onCancel={() => setAsk(null)} onSubmit={(r) => decide(ask!, r)} />
    </>
  );
}

const st = StyleSheet.create({
  type: { color: C.muted, fontSize: 14, fontWeight: '600' },
  amount: { fontSize: 30, fontWeight: '800', color: C.ink, marginVertical: 6, fontVariant: ['tabular-nums'] },
  particular: { fontSize: 16, color: C.ink, marginTop: 6 },
});
