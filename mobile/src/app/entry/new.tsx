import { useEffect, useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import Ionicons from '@expo/vector-icons/Ionicons';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtAmt, fmtDate, isoDate, r2, TYPE_LABELS } from '@/lib/format';
import { C } from '@/lib/theme';
import type { Lookups, Txn } from '@/lib/types';
import { Alert, Button, Card, ErrorBox, Field, Input, Label, Loading, Muted, Segmented, Select } from '@/components/ui';

const TYPES = Object.entries(TYPE_LABELS).map(([value, label]) => ({ value, label }));
const PROJECT_TYPES = ['sale', 'receipt', 'purchase', 'expense', 'undistributed'];
const COST_TYPES = ['purchase', 'expense', 'undistributed'];
const SPLIT_TYPES = ['sale', 'purchase', 'expense'];
type Att = { uri: string; name: string; type: string };
const newKey = () => `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
const str = (v: number | null | undefined) => (v == null ? '' : String(v));

/** Add or edit an entry: the same fields and rules as the portal's entry form; the server checks everything again. */
export default function EntryForm() {
  const params = useLocalSearchParams<{ type?: string; project?: string; edit?: string }>();
  const editId = params.edit ? Number(params.edit) : null;
  const { me, refreshMe } = useAuth();
  const [lk, setLk] = useState<Lookups | null>(null);
  const [initial, setInitial] = useState<Partial<Txn> | null>(editId ? null : {});
  const [loadErr, setLoadErr] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      api<Lookups>('/lookups'),
      editId ? api<{ entry: Txn }>(`/transactions/${editId}`).then((r) => r.entry) : Promise.resolve(null),
    ]).then(([l, e]) => { setLk(l); if (e) setInitial(e); }).catch((e) => setLoadErr(e.message));
  }, [editId]);

  if (loadErr) return <View style={{ padding: 16 }}><ErrorBox message={loadErr} /></View>;
  if (!lk || !initial) return <Loading />;
  return <Form lk={lk} initial={initial} editId={editId} startType={params.type} startProject={params.project ? Number(params.project) : null}
    autoApprove={!!me?.can.autoApproves} onSaved={refreshMe} />;
}

function Form({ lk, initial, editId, startType, startProject, autoApprove, onSaved }: {
  lk: Lookups; initial: Partial<Txn>; editId: number | null; startType?: string; startProject: number | null; autoApprove: boolean; onSaved: () => void;
}) {
  const requestKey = useRef(newKey());
  const initProject = initial.project_id ?? startProject ?? null;
  const [type, setType] = useState<string>(initial.type ?? (startType && TYPE_LABELS[startType] ? startType : 'purchase'));
  const [date, setDate] = useState<string>(initial.txn_date ?? lk.today);
  const [projectId, setProjectId] = useState<number | null>(initProject);
  const [particular, setParticular] = useState(initial.particular ?? '');
  const [clientId, setClientId] = useState<number | null>(initial.client_id ?? lk.projects.find((p) => p.id === initProject)?.client_id ?? null);
  const [headId, setHeadId] = useState<number | null>(initial.head_id ?? null);
  const [paidBy, setPaidBy] = useState<'partner' | 'company'>((initial.paid_by as any) ?? 'partner');
  const [partnerId, setPartnerId] = useState<number | null>(initial.partner_id ?? null);
  const [accountId, setAccountId] = useState<number | null>(initial.account_id ?? null);
  const [toAccountId, setToAccountId] = useState<number | null>(initial.to_account_id ?? null);
  const [method, setMethod] = useState(initial.method ?? '');
  const [currency, setCurrency] = useState(initial.currency ?? 'AED');
  const [amount, setAmount] = useState(initial.currency && initial.currency !== 'AED' ? '' : str(initial.amount));
  const [foreign, setForeign] = useState(str(initial.foreign_amount));
  const [rate, setRate] = useState(str(initial.exchange_rate));
  const [comments, setComments] = useState(initial.comments ?? '');
  const [files, setFiles] = useState<Att[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scroll = useRef<any>(null);

  // partner split: Equal (default) or Custom %, starting from the project's default split as on the web
  const defaultShares = (pid: number | null, t: string) => {
    const m: Record<number, string> = {};
    for (const s of lk.shares.filter((x) => x.project_id === pid)) m[s.partner_id] = String(Number(t === 'sale' ? s.sales_pct : s.cost_pct));
    return m;
  };
  const isEqual = (m: Record<number, string>) => {
    const v = lk.partners.map((p) => Number(m[p.id]) || 0);
    return v.every((x) => Math.abs(x - v[0]) < 0.01);
  };
  const [shares, setShares] = useState<Record<number, string>>(() => {
    if (initial.shares?.length) return Object.fromEntries(initial.shares.map((s) => [s.partner_id, String(Number(s.share_pct))]));
    return defaultShares(initProject, type);
  });
  const [sharesTouched, setSharesTouched] = useState(!!initial.shares?.length);
  const [splitMode, setSplitMode] = useState<'equal' | 'custom'>(() => (Object.keys(shares).length && !isEqual(shares) ? 'custom' : 'equal'));
  const equalShares = useMemo(() => {
    const n = lk.partners.length || 1;
    const each = Math.floor(1000000 / n) / 10000;
    return Object.fromEntries(lk.partners.map((p, k) => [p.id, String(k === n - 1 ? Math.round((100 - each * (n - 1)) * 10000) / 10000 : each)]));
  }, [lk.partners]);
  const resetShares = (pid: number | null, t: string) => {
    if (sharesTouched) return;
    const d = defaultShares(pid, t);
    setShares(d);
    setSplitMode(Object.keys(d).length && !isEqual(d) ? 'custom' : 'equal');
  };

  const needsProject = PROJECT_TYPES.includes(type);
  const isCost = COST_TYPES.includes(type);
  const hasSplit = SPLIT_TYPES.includes(type);
  const aed = currency === 'AED' ? Number(amount.replace(/,/g, '')) || 0 : r2((Number(foreign) || 0) * (Number(rate) || 0));
  const used = splitMode === 'equal' ? equalShares : shares;
  const splitTotal = lk.partners.reduce((s, p) => s + (Number(used[p.id]) || 0), 0);

  const heads = lk.heads.filter((h) => h.active !== false && (type === 'sale' ? h.category === 'sale' : h.category === 'cost'));
  const accounts = lk.accounts.filter((a) => a.active !== false).map((a) => ({ value: a.id, label: a.name, sub: a.kind === 'cash' ? 'Cash' : 'Bank' }));
  const partners = lk.partners.filter((p) => p.active !== false).map((p) => ({ value: p.id, label: p.name }));
  const projects = lk.projects.filter((p) => p.status !== 'closed' || p.id === initProject).map((p) => ({ value: p.id, label: p.name, sub: p.status === 'closed' ? 'Closed' : p.code }));

  const onType = (t: string | null) => { if (!t) return; setType(t); setHeadId(null); resetShares(projectId, t); };
  const onProject = (pid: number | null) => {
    setProjectId(pid);
    const p = lk.projects.find((x) => x.id === pid);
    if (p?.client_id) setClientId(p.client_id);
    resetShares(pid, type);
  };
  const onCurrency = (c: string | null) => { if (!c) return; setCurrency(c); if (c !== 'AED') setRate(String(lk.rates[c] ?? '')); };
  const pickDate = () => {
    const [y, m, d] = date.split('-').map(Number);
    DateTimePickerAndroid.open({ value: new Date(y, m - 1, d), mode: 'date', onChange: (e, v) => { if (e.type === 'set' && v) setDate(isoDate(v)); } });
  };

  const addPhoto = async (camera: boolean) => {
    const perm = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) { setError(camera ? 'Allow camera access to photograph a receipt.' : 'Allow photo access to attach a receipt.'); return; }
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.6, allowsMultipleSelection: !camera, selectionLimit: 5 };
    const r = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (r.canceled) return;
    setFiles((f) => [...f, ...r.assets.map((a, i) => ({
      uri: a.uri, name: a.fileName || `receipt-${Date.now()}-${i}.jpg`, type: a.mimeType || 'image/jpeg',
    }))].slice(0, 5));
  };
  const addPdf = async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'], multiple: true, copyToCacheDirectory: true });
    if (r.canceled) return;
    setFiles((f) => [...f, ...r.assets.map((a) => ({ uri: a.uri, name: a.name, type: a.mimeType || 'application/pdf' }))].slice(0, 5));
  };

  const save = async () => {
    setError(null);
    // the quick checks the web form's required fields make; the server checks everything again
    const miss = (m: string) => { setError(m); scroll.current?.scrollTo({ y: 0, animated: true }); return true; };
    if (needsProject && !projectId && miss('Choose a project.')) return;
    if ((type === 'sale' || type === 'receipt') && !clientId && miss('Choose the client.')) return;
    if (type !== 'sale' && isCost && !headId && miss('Choose a head.')) return;
    if (!(aed > 0) && miss('Amount must be more than zero.')) return;
    if (hasSplit && Math.abs(splitTotal - 100) > 0.0001 && miss(`The partner split must add up to 100% (it is ${splitTotal}%).`)) return;

    const fd = new FormData();
    const put = (k: string, v: string | number | null | undefined) => { if (v !== null && v !== undefined && v !== '') fd.append(k, String(v)); };
    put('request_key', requestKey.current);
    put('type', type); put('txn_date', date); put('particular', particular.trim());
    if (type !== 'transfer') put('project_id', projectId);
    if (type === 'sale' || type === 'receipt') put('client_id', clientId);
    if (type === 'sale' || isCost) put('head_id', headId);
    if (isCost) {
      const pb = type === 'undistributed' ? 'partner' : paidBy;
      put('paid_by', pb);
      if (pb === 'partner') put('partner_id', partnerId); else put('account_id', accountId);
    }
    if (type === 'withdrawal' || type === 'capital') { put('partner_id', partnerId); put('account_id', accountId); }
    if (type === 'receipt') put('account_id', accountId);
    if (type === 'transfer') { put('account_id', accountId); put('to_account_id', toAccountId); }
    if (isCost || type === 'withdrawal' || type === 'capital') put('method', method.trim());
    put('currency', currency);
    if (currency === 'AED') put('amount', amount.replace(/,/g, ''));
    else { put('foreign_amount', foreign); put('exchange_rate', rate); }
    if (hasSplit) for (const p of lk.partners) put(`share_${p.id}`, used[p.id] ?? '0');
    put('comments', comments.trim());
    for (const f of files) fd.append('files', { uri: f.uri, name: f.name, type: f.type } as any);

    setBusy(true);
    try {
      const r = await api<{ id: number; message: string }>(editId ? `/transactions/${editId}` : '/transactions', { method: editId ? 'PUT' : 'POST', form: fd });
      onSaved();
      if (editId) router.back();
      router.replace({ pathname: '/entry/[id]', params: { id: String(r.id), msg: r.message } });
    } catch (e: any) {
      miss(e.message);
    } finally { setBusy(false); }
  };

  return (
    <>
      <Stack.Screen options={{ title: editId ? 'Edit entry' : `Add ${TYPE_LABELS[type] ?? 'entry'}` }} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="height">
        <ScrollView ref={scroll} contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
          {error && <Alert kind="err">{error}</Alert>}
          <Card>
            <Field label="Transaction type"><Select value={type} options={TYPES} onChange={onType} title="Transaction type" /></Field>
            <Field label="Date" required>
              <Pressable onPress={pickDate} style={st.date}><Text style={{ fontSize: 15, color: C.ink, flex: 1 }}>{fmtDate(date)}</Text><Ionicons name="calendar-outline" size={20} color={C.muted} /></Pressable>
            </Field>
            {type !== 'transfer' && (
              <Field label={needsProject ? 'Project' : 'Project (optional)'} required={needsProject}>
                <Select value={projectId} options={projects} onChange={onProject} title="Project" allowEmpty={needsProject ? undefined : '— Company level —'} />
              </Field>
            )}
            <Field label="Particular"><Input value={particular} onChangeText={setParticular} placeholder="What is this entry for?" /></Field>
            {(type === 'sale' || type === 'receipt') && (
              <Field label={type === 'sale' ? 'Customer' : 'Received from (client)'} required>
                <Select value={clientId} options={lk.clients.filter((c) => c.active !== false || c.id === clientId).map((c) => ({ value: c.id, label: c.name }))} onChange={setClientId} title="Client" />
              </Field>
            )}
            {(type === 'sale' || isCost) && (
              <Field label="Head" required={type !== 'sale'}>
                <Select value={headId} options={heads.map((h) => ({ value: h.id, label: h.name }))} onChange={setHeadId} title="Head" allowEmpty={type === 'sale' ? '— None —' : undefined} />
              </Field>
            )}
          </Card>

          {isCost && (
            <Card style={{ backgroundColor: '#fafafa' }}>
              <Label>Paid by</Label>
              {type !== 'undistributed' && (
                <Segmented value={paidBy} onChange={setPaidBy} options={[['partner', 'A partner (personal card / cash)'], ['company', 'The company (bank / cash account)']]} />
              )}
              {paidBy === 'partner' || type === 'undistributed'
                ? <Field label="Partner who paid" required><Select value={partnerId} options={partners} onChange={setPartnerId} title="Partner who paid" /></Field>
                : <Field label="Company account" required><Select value={accountId} options={accounts} onChange={setAccountId} title="Company account" /></Field>}
              <Field label="Payment method">
                <Input value={method} onChangeText={setMethod} placeholder="Enbd CC, Mashreq CC, RAK, Transfer…" />
                <MethodChips methods={lk.methods} onPick={setMethod} />
              </Field>
              {type === 'undistributed' && <Muted>Undistributed expenses are kept out of the partner settlement until they are moved into Purchase or Expense.</Muted>}
            </Card>
          )}

          {(type === 'withdrawal' || type === 'capital' || type === 'receipt' || type === 'transfer') && (
            <Card>
              {(type === 'withdrawal' || type === 'capital') && (
                <Field label={type === 'withdrawal' ? 'Paid to partner' : 'Invested by partner'} required>
                  <Select value={partnerId} options={partners} onChange={setPartnerId} title="Partner" />
                </Field>
              )}
              <Field label={{ withdrawal: 'Paid from account', capital: 'Paid into account', receipt: 'Received into account', transfer: 'From account' }[type]!} required>
                <Select value={accountId} options={accounts} onChange={setAccountId} title="Account" />
              </Field>
              {type === 'transfer' && <Field label="To account" required><Select value={toAccountId} options={accounts} onChange={setToAccountId} title="To account" /></Field>}
              {(type === 'withdrawal' || type === 'capital') && (
                <Field label="Payment method">
                  <Input value={method} onChangeText={setMethod} placeholder="Transfer, Cash, Cheque…" />
                  <MethodChips methods={lk.methods} onPick={setMethod} />
                </Field>
              )}
            </Card>
          )}

          <Card>
            <Field label="Currency">
              <Select value={currency} options={Object.keys(lk.rates).map((c) => ({ value: c, label: c }))} onChange={onCurrency} title="Currency" />
            </Field>
            {currency === 'AED' ? (
              <Field label="Amount (AED)" required><Input value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0.00" /></Field>
            ) : (
              <>
                <Field label={`Amount in ${currency}`} required><Input value={foreign} onChangeText={setForeign} keyboardType="decimal-pad" /></Field>
                <Field label={`Rate (1 ${currency} = ? AED)`} required hint={`= AED ${fmtAmt(aed)}`}><Input value={rate} onChangeText={setRate} keyboardType="decimal-pad" /></Field>
              </>
            )}
          </Card>

          {hasSplit && (
            <Card style={{ backgroundColor: '#fafafa' }}>
              <Label>{type === 'sale' ? 'Sales split (earnings)' : 'Cost split'}</Label>
              <Segmented value={splitMode} onChange={(m) => { setSplitMode(m); if (m === 'custom' && !Object.values(shares).some((v) => Number(v))) setShares(equalShares); }}
                options={[['equal', 'Equal'], ['custom', 'Custom %']]} />
              {splitMode === 'equal' ? (
                <Muted>{lk.partners.map((p) => `${p.name} ${Number(equalShares[p.id])}% = AED ${fmtAmt((aed * Number(equalShares[p.id])) / 100)}`).join('\n')}</Muted>
              ) : (
                <>
                  {lk.partners.map((p) => (
                    <Field key={p.id} label={`${p.name} %`} hint={`= AED ${fmtAmt((aed * (Number(shares[p.id]) || 0)) / 100)}`}>
                      <Input value={shares[p.id] ?? ''} keyboardType="decimal-pad" onChangeText={(v) => { setSharesTouched(true); setShares({ ...shares, [p.id]: v }); }} />
                    </Field>
                  ))}
                  <Text style={{ color: Math.abs(splitTotal - 100) > 0.0001 ? C.bad : C.muted }}>Total {splitTotal}%{Math.abs(splitTotal - 100) > 0.0001 ? ' — must be 100%' : ''}</Text>
                </>
              )}
            </Card>
          )}

          <Card>
            <Field label="Comments"><Input value={comments} onChangeText={setComments} placeholder="Cheque no., invoice no., notes" multiline /></Field>
            <Label>Receipt / invoice (photo or PDF, up to 5)</Label>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
              <Button title="Camera" kind="secondary" icon="camera-outline" onPress={() => addPhoto(true)} />
              <Button title="Photos" kind="secondary" icon="images-outline" onPress={() => addPhoto(false)} />
              <Button title="PDF / file" kind="secondary" icon="document-attach-outline" onPress={addPdf} />
            </View>
            {files.map((f, i) => (
              <View key={f.uri + i} style={st.file}>
                <Ionicons name={f.type === 'application/pdf' ? 'document-text-outline' : 'image-outline'} size={18} color={C.muted} />
                <Text style={{ flex: 1, color: C.ink }} numberOfLines={1}>{f.name}</Text>
                <Pressable onPress={() => setFiles(files.filter((_, k) => k !== i))} hitSlop={10}><Ionicons name="close-circle" size={20} color={C.muted} /></Pressable>
              </View>
            ))}
          </Card>

          <Button title={busy ? 'Saving…' : autoApprove ? 'Save' : 'Save as pending'} onPress={save} busy={busy} />
          <Muted style={{ marginTop: 8, textAlign: 'center' }}>
            {autoApprove ? 'You are an admin: your entries are approved as soon as you save them.' : 'Saved entries are PENDING until a checker approves them.'}
          </Muted>
        </ScrollView>
      </KeyboardAvoidingView>
    </>
  );
}

function MethodChips({ methods, onPick }: { methods: string[]; onPick: (m: string) => void }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
      {methods.map((m) => (
        <Pressable key={m} onPress={() => onPick(m)} style={st.mchip}><Text style={{ fontSize: 12, color: C.ink }}>{m}</Text></Pressable>
      ))}
    </View>
  );
}

const st = StyleSheet.create({
  date: { borderWidth: 1, borderColor: '#d0d5dd', borderRadius: 8, paddingHorizontal: 12, minHeight: 46, flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff' },
  file: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  mchip: { borderWidth: 1, borderColor: C.line, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: '#fff' },
});
