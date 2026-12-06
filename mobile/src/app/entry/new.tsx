import { useEffect, useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { Image } from 'expo-image';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { booksChanged, fetchQuery, getPref, peek, setPref } from '@/lib/store';
import { fmtAmt, fmtDate, isoDate, r2, TYPE_LABELS } from '@/lib/format';
import { C, R, S, TYPE_STYLE } from '@/lib/theme';
import type { Lookups, Txn } from '@/lib/types';
import { Button, Chips, Field, Input, Ionicons, IconName, Muted, Notice, Segmented, Select, Skeleton } from '@/components/ui';

const TYPES = Object.keys(TYPE_LABELS);
const PROJECT_TYPES = ['sale', 'receipt', 'purchase', 'expense', 'undistributed'];
const COST_TYPES = ['purchase', 'expense', 'undistributed'];
const SPLIT_TYPES = ['sale', 'purchase', 'expense'];
type Att = { uri: string; name: string; type: string };
type Defaults = { project?: number | null; head?: number | null; paidBy?: 'partner' | 'company'; partner?: number | null; account?: number | null; toAccount?: number | null; method?: string };
const newKey = () => `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
const str = (v: number | null | undefined) => (v == null ? '' : String(v));

/**
 * The quick entry form. Amount first, then only the fields the type needs, pre-filled with what was used last time
 * for this type (project, head, who paid, account); currency, split and comments fold under "More options".
 * The server checks everything again with the same rules as the web portal.
 */
export default function EntryForm() {
  const params = useLocalSearchParams<{ type?: string; project?: string; edit?: string }>();
  const editId = params.edit ? Number(params.edit) : null;
  const { me, refreshMe } = useAuth();
  // the lookups come from the cache when possible, so the form opens at once
  const [lk, setLk] = useState<Lookups | null>(() => peek<Lookups>('/lookups')?.data ?? null);
  const [initial, setInitial] = useState<Partial<Txn> | null>(editId ? null : {});
  const [loadErr, setLoadErr] = useState<string | null>(null);

  useEffect(() => {
    const stale = !peek('/lookups') || Date.now() - peek('/lookups')!.at > 5 * 60_000;
    Promise.all([
      stale ? fetchQuery<Lookups>('/lookups') : Promise.resolve(peek<Lookups>('/lookups')!.data),
      editId ? api<{ entry: Txn }>(`/transactions/${editId}`).then((r) => r.entry) : Promise.resolve(null),
    ]).then(([l, e]) => { setLk(l); if (e) setInitial(e); }).catch((e) => { if (!lk) setLoadErr(e.message); });
  }, [editId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loadErr) return <View style={{ padding: S.lg }}><Notice kind="err">{loadErr}</Notice></View>;
  if (!lk || !initial) return <View style={{ padding: S.lg, gap: 14 }}><Skeleton h={90} r={16} /><Skeleton h={48} r={12} /><Skeleton h={48} r={12} /><Skeleton h={48} r={12} /></View>;
  return <Form lk={lk} initial={initial} editId={editId} startType={params.type} startProject={params.project ? Number(params.project) : null}
    autoApprove={!!me?.can.autoApproves} onSaved={refreshMe} />;
}

function Form({ lk, initial, editId, startType, startProject, autoApprove, onSaved }: {
  lk: Lookups; initial: Partial<Txn>; editId: number | null; startType?: string; startProject: number | null; autoApprove: boolean; onSaved: () => void;
}) {
  const insets = useSafeAreaInsets();
  const requestKey = useRef(newKey());
  const firstType = initial.type ?? (startType && TYPE_LABELS[startType] ? startType : 'expense');
  const remembered = (t: string): Defaults => (editId ? {} : getPref<Defaults>(`entry:${t}`, {}));
  const d0 = remembered(firstType);
  const initProject = initial.project_id ?? startProject ?? d0.project ?? null;

  const [type, setType] = useState<string>(firstType);
  const [date, setDate] = useState<string>(initial.txn_date ?? isoDate(new Date()));
  const [projectId, setProjectId] = useState<number | null>(initProject);
  const [particular, setParticular] = useState(initial.particular ?? '');
  const [clientId, setClientId] = useState<number | null>(initial.client_id ?? lk.projects.find((p) => p.id === initProject)?.client_id ?? null);
  const [headId, setHeadId] = useState<number | null>(initial.head_id ?? d0.head ?? null);
  const [paidBy, setPaidBy] = useState<'partner' | 'company'>((initial.paid_by as any) ?? d0.paidBy ?? 'partner');
  const [partnerId, setPartnerId] = useState<number | null>(initial.partner_id ?? d0.partner ?? null);
  const [accountId, setAccountId] = useState<number | null>(initial.account_id ?? d0.account ?? null);
  const [toAccountId, setToAccountId] = useState<number | null>(initial.to_account_id ?? d0.toAccount ?? null);
  const [method, setMethod] = useState(initial.method ?? d0.method ?? '');
  const [currency, setCurrency] = useState(initial.currency ?? 'AED');
  const [amount, setAmount] = useState(initial.currency && initial.currency !== 'AED' ? '' : str(initial.amount));
  const [foreign, setForeign] = useState(str(initial.foreign_amount));
  const [rate, setRate] = useState(str(initial.exchange_rate));
  const [comments, setComments] = useState(initial.comments ?? '');
  const [files, setFiles] = useState<Att[]>([]);
  const [more, setMore] = useState(!!editId && (initial.currency !== 'AED' || !!initial.comments));
  const [busy, setBusy] = useState<null | 'save' | 'again'>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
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
  const ty = TYPE_STYLE[type];

  const heads = lk.heads.filter((h) => h.active !== false && (type === 'sale' ? h.category === 'sale' : h.category === 'cost'));
  const accounts = lk.accounts.filter((a) => a.active !== false).map((a) => ({ value: a.id as number, label: a.name, sub: a.kind === 'cash' ? 'Cash' : 'Bank' }));
  const partners = lk.partners.filter((p) => p.active !== false).map((p) => ({ value: p.id as number, label: p.name }));
  const projects = lk.projects.filter((p) => p.status !== 'closed' || p.id === initProject).map((p) => ({ value: p.id as number, label: p.name, sub: p.status === 'closed' ? 'Closed' : p.code }));
  // recently used heads first, as quick chips
  const recentHeads: number[] = getPref('entry:recentHeads', []);
  const headChips = [...heads].sort((a, b) => (recentHeads.indexOf(a.id) + 1 || 99) - (recentHeads.indexOf(b.id) + 1 || 99)).slice(0, 6);

  const onType = (t: string) => {
    setType(t); setError(null);
    const d = remembered(t);
    const keepHead = lk.heads.find((h) => h.id === headId)?.category === (t === 'sale' ? 'sale' : 'cost');
    if (!keepHead) setHeadId(d.head ?? null);
    if (d.paidBy) setPaidBy(d.paidBy);
    resetShares(projectId, t);
  };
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
  const today = isoDate(new Date());
  const yesterday = isoDate(new Date(Date.now() - 86400000));

  const addPhoto = async (camera: boolean) => {
    const perm = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) { setError(camera ? 'Allow camera access to photograph a receipt.' : 'Allow photo access to attach a receipt.'); return; }
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.6, allowsMultipleSelection: !camera, selectionLimit: 5 };
    const r = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (r.canceled) return;
    setFiles((f) => [...f, ...r.assets.map((a, i) => ({ uri: a.uri, name: a.fileName || `receipt-${Date.now()}-${i}.jpg`, type: a.mimeType || 'image/jpeg' }))].slice(0, 5));
  };
  const addPdf = async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'], multiple: true, copyToCacheDirectory: true });
    if (r.canceled) return;
    setFiles((f) => [...f, ...r.assets.map((a) => ({ uri: a.uri, name: a.name, type: a.mimeType || 'application/pdf' }))].slice(0, 5));
  };

  const save = async (again: boolean) => {
    setError(null); setSaved(null);
    const miss = (m: string) => { setError(m); scroll.current?.scrollTo({ y: 0, animated: true }); return true; };
    if (!(aed > 0) && miss('Enter the amount.')) return;
    if (needsProject && !projectId && miss('Choose a project.')) return;
    if ((type === 'sale' || type === 'receipt') && !clientId && miss('Choose the client.')) return;
    if (type !== 'sale' && isCost && !headId && miss('Choose a head (what kind of cost).')) return;
    if (isCost && (paidBy === 'partner' || type === 'undistributed') && !partnerId && miss('Choose the partner who paid.')) return;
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

    setBusy(again ? 'again' : 'save');
    try {
      const r = await api<{ id: number; message: string }>(editId ? `/transactions/${editId}` : '/transactions', { method: editId ? 'PUT' : 'POST', form: fd });
      // remember the choices for next time
      setPref(`entry:${type}`, { project: projectId, head: headId, paidBy, partner: partnerId, account: accountId, toAccount: toAccountId, method } satisfies Defaults);
      if (headId) setPref('entry:recentHeads', [headId, ...recentHeads.filter((h) => h !== headId)].slice(0, 10));
      booksChanged(); onSaved();
      if (again) {
        // keep project, date, head and payer; clear what differs per receipt
        requestKey.current = newKey();
        setAmount(''); setForeign(''); setParticular(''); setComments(''); setFiles([]);
        setSaved(`${TYPE_LABELS[type]} of AED ${fmtAmt(aed)} saved${autoApprove ? '' : ' as pending'}. Add the next one.`);
        scroll.current?.scrollTo({ y: 0, animated: true });
        return;
      }
      if (editId) router.back();
      router.replace({ pathname: '/entry/[id]', params: { id: String(r.id), msg: r.message } });
    } catch (e: any) {
      miss(e.message);
    } finally { setBusy(null); }
  };

  return (
    <>
      <Stack.Screen options={{ title: editId ? 'Edit entry' : `New ${TYPE_LABELS[type]?.toLowerCase() ?? 'entry'}` }} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView ref={scroll} contentContainerStyle={{ paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
          {/* type switcher */}
          <Chips value={type} onChange={onType} dense style={{ paddingVertical: S.sm }}
            options={TYPES.map((t) => ({ value: t, label: TYPE_LABELS[t].replace(' Exp', '').replace('Bank/Cash ', ''), icon: TYPE_STYLE[t].icon as IconName }))} />

          <View style={{ paddingHorizontal: S.lg }}>
            {error && <Notice kind="err">{error}</Notice>}
            {saved && <Notice kind="ok">{saved}</Notice>}

            {/* amount first, big */}
            <View style={[st.amountCard, { borderColor: ty.soft }]}>
              <Pressable onPress={() => setMore(true)} style={[st.cur, { backgroundColor: ty.soft }]}>
                <Text style={[st.curText, { color: ty.color }]}>{currency}</Text>
              </Pressable>
              <TextInput
                value={currency === 'AED' ? amount : foreign} onChangeText={currency === 'AED' ? setAmount : setForeign}
                placeholder="0.00" placeholderTextColor={C.faint} keyboardType="decimal-pad" autoFocus={!editId && Platform.OS !== 'web'}
                style={st.amountInput} accessibilityLabel="Amount" />
            </View>
            {currency !== 'AED' && <Muted style={{ marginTop: -6, marginBottom: S.md, textAlign: 'center' }}>= AED {fmtAmt(aed)} at {rate || '?'}</Muted>}

            <Field label="What for?">
              <Input value={particular} onChangeText={setParticular} placeholder={type === 'sale' ? 'e.g. Invoice 12 – December' : 'e.g. AWS hosting, taxi to client'} icon="create-outline" />
            </Field>

            <Field label="Date">
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Choice on={date === today} label="Today" onPress={() => setDate(today)} />
                <Choice on={date === yesterday} label="Yesterday" onPress={() => setDate(yesterday)} />
                <Choice on={date !== today && date !== yesterday} label={date !== today && date !== yesterday ? fmtDate(date) : 'Pick date'} icon="calendar-outline" onPress={pickDate} />
              </View>
            </Field>

            {type !== 'transfer' && (
              <Field label={needsProject ? 'Project' : 'Project (optional)'} required={needsProject}>
                <Select value={projectId} options={projects} onChange={onProject} title="Project" icon="folder-outline" allowEmpty={needsProject ? undefined : 'Company level (no project)'} />
              </Field>
            )}

            {(type === 'sale' || type === 'receipt') && (
              <Field label={type === 'sale' ? 'Customer' : 'Received from'} required>
                <Select value={clientId} options={lk.clients.filter((c) => c.active !== false || c.id === clientId).map((c) => ({ value: c.id as number, label: c.name }))} onChange={setClientId} title="Client" icon="person-outline" />
              </Field>
            )}

            {(type === 'sale' || isCost) && (
              <Field label={type === 'sale' ? 'Income head (optional)' : 'Head'} required={type !== 'sale'}>
                <View style={st.wrapChips}>
                  {headChips.map((h) => <Choice key={h.id} on={headId === h.id} label={h.name} onPress={() => setHeadId(headId === h.id && type === 'sale' ? null : h.id)} />)}
                </View>
                {heads.length > headChips.length && (
                  <Select value={headChips.some((h) => h.id === headId) ? null : headId} options={heads.map((h) => ({ value: h.id as number, label: h.name }))} onChange={setHeadId} title="Head" placeholder="Other head…" icon="pricetags-outline" />
                )}
              </Field>
            )}

            {isCost && (
              <Field label="Paid by" required>
                {type !== 'undistributed' && (
                  <Segmented value={paidBy} onChange={setPaidBy} options={[['partner', 'A partner'], ['company', 'Company account']]} style={{ marginBottom: 10 }} />
                )}
                <View style={st.wrapChips}>
                  {(paidBy === 'partner' || type === 'undistributed' ? partners : accounts).map((o) => {
                    const sel = paidBy === 'partner' || type === 'undistributed' ? partnerId : accountId;
                    const set = paidBy === 'partner' || type === 'undistributed' ? setPartnerId : setAccountId;
                    return <Choice key={o.value} on={sel === o.value} label={o.label} icon={paidBy === 'partner' || type === 'undistributed' ? 'person-circle-outline' : 'business-outline'} onPress={() => set(o.value)} />;
                  })}
                </View>
                {type === 'undistributed' && <Muted style={{ marginTop: 6 }}>Kept out of the partner settlement until it is moved into Purchase or Expense.</Muted>}
              </Field>
            )}

            {(type === 'withdrawal' || type === 'capital') && (
              <Field label={type === 'withdrawal' ? 'Paid to partner' : 'Invested by partner'} required>
                <View style={st.wrapChips}>{partners.map((o) => <Choice key={o.value} on={partnerId === o.value} label={o.label} icon="person-circle-outline" onPress={() => setPartnerId(o.value)} />)}</View>
              </Field>
            )}
            {(type === 'withdrawal' || type === 'capital' || type === 'receipt' || type === 'transfer') && (
              <Field label={{ withdrawal: 'Paid from account', capital: 'Paid into account', receipt: 'Received into account', transfer: 'From account' }[type]!} required>
                <View style={st.wrapChips}>{accounts.map((o) => <Choice key={o.value} on={accountId === o.value} label={o.label} icon={o.sub === 'Cash' ? 'cash-outline' : 'business-outline'} onPress={() => setAccountId(o.value)} />)}</View>
              </Field>
            )}
            {type === 'transfer' && (
              <Field label="To account" required>
                <View style={st.wrapChips}>{accounts.filter((o) => o.value !== accountId).map((o) => <Choice key={o.value} on={toAccountId === o.value} label={o.label} icon={o.sub === 'Cash' ? 'cash-outline' : 'business-outline'} onPress={() => setToAccountId(o.value)} />)}</View>
              </Field>
            )}

            {/* receipt */}
            <Field label={`Receipt / invoice${files.length ? ` (${files.length}/5)` : ''}`}>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Attach icon="camera" label="Camera" onPress={() => addPhoto(true)} />
                <Attach icon="images" label="Gallery" onPress={() => addPhoto(false)} />
                <Attach icon="document-attach" label="PDF / file" onPress={addPdf} />
              </View>
              {files.length > 0 && (
                <ScrollView horizontal style={{ marginTop: 10 }} contentContainerStyle={{ gap: 8 }}>
                  {files.map((f, i) => (
                    <View key={f.uri + i} style={st.thumb}>
                      {f.type.startsWith('image/')
                        ? <Image source={{ uri: f.uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                        : <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="document-text" size={28} color={C.muted} /><Text style={{ fontSize: 10, color: C.muted }} numberOfLines={1}>{f.name}</Text></View>}
                      <Pressable onPress={() => setFiles(files.filter((_, k) => k !== i))} style={st.thumbX} hitSlop={8}><Ionicons name="close" size={14} color="#fff" /></Pressable>
                    </View>
                  ))}
                </ScrollView>
              )}
            </Field>

            {/* the rest folds away */}
            <Pressable onPress={() => setMore(!more)} style={st.moreBtn}>
              <Text style={st.moreText}>More options</Text>
              <Text style={st.moreSub} numberOfLines={1}>{[currency !== 'AED' && currency, hasSplit && (splitMode === 'equal' ? 'Equal split' : 'Custom split'), method, comments && 'Comment'].filter(Boolean).join(' · ') || 'Currency, partner split, method, comments'}</Text>
              <Ionicons name={more ? 'chevron-up' : 'chevron-down'} size={18} color={C.muted} />
            </Pressable>
            {more && (
              <View style={{ marginTop: S.md }}>
                <Field label="Currency">
                  <Select value={currency} options={Object.keys(lk.rates).map((c) => ({ value: c, label: c }))} onChange={onCurrency} title="Currency" icon="cash-outline" />
                </Field>
                {currency !== 'AED' && (
                  <Field label={`Rate (1 ${currency} = ? AED)`} required hint={`= AED ${fmtAmt(aed)}`}><Input value={rate} onChangeText={setRate} keyboardType="decimal-pad" /></Field>
                )}
                {hasSplit && (
                  <Field label={type === 'sale' ? 'Sales split (earnings)' : 'Cost split'}>
                    <Segmented value={splitMode} onChange={(m) => { setSplitMode(m); if (m === 'custom' && !Object.values(shares).some((v) => Number(v))) setShares(equalShares); }}
                      options={[['equal', 'Equal'], ['custom', 'Custom %']]} style={{ marginBottom: 10 }} />
                    {lk.partners.map((p) => (
                      <View key={p.id} style={st.splitRow}>
                        <Text style={{ flex: 1, color: C.ink }}>{p.name}</Text>
                        {splitMode === 'custom'
                          ? <Input value={shares[p.id] ?? ''} keyboardType="decimal-pad" onChangeText={(v) => { setSharesTouched(true); setShares({ ...shares, [p.id]: v }); }} style={{ width: 84, minHeight: 40 }} />
                          : <Text style={{ color: C.muted, width: 64, textAlign: 'right' }}>{Number(equalShares[p.id])}%</Text>}
                        <Text style={{ width: 100, textAlign: 'right', color: C.ink, fontVariant: ['tabular-nums'] }}>{fmtAmt((aed * (Number(used[p.id]) || 0)) / 100)}</Text>
                      </View>
                    ))}
                    {splitMode === 'custom' && <Text style={{ color: Math.abs(splitTotal - 100) > 0.0001 ? C.bad : C.muted, marginTop: 6 }}>Total {splitTotal}%{Math.abs(splitTotal - 100) > 0.0001 ? ' — must be 100%' : ''}</Text>}
                  </Field>
                )}
                {(isCost || type === 'withdrawal' || type === 'capital') && (
                  <Field label="Payment method">
                    <Input value={method} onChangeText={setMethod} placeholder="Card, transfer, cash…" icon="card-outline" />
                    <View style={[st.wrapChips, { marginTop: 8 }]}>{lk.methods.slice(0, 8).map((m) => <Choice key={m} on={method === m} label={m} small onPress={() => setMethod(m)} />)}</View>
                  </Field>
                )}
                <Field label="Comments"><Input value={comments} onChangeText={setComments} placeholder="Cheque no., invoice no., notes" multiline /></Field>
              </View>
            )}
          </View>
        </ScrollView>

        {/* sticky save bar */}
        <View style={[st.bar, { paddingBottom: S.md + insets.bottom }]}>
          {!editId && <Button title="Save & new" kind="secondary" onPress={() => save(true)} busy={busy === 'again'} disabled={!!busy} style={{ flex: 1 }} />}
          <Button title={autoApprove ? `Save ${aed > 0 ? fmtAmt(aed) : ''}`.trim() : 'Save as pending'} onPress={() => save(false)} busy={busy === 'save'} disabled={!!busy} style={{ flex: 1.4 }} icon="checkmark" />
        </View>
      </KeyboardAvoidingView>
    </>
  );
}

function Choice({ on, label, onPress, icon, small }: { on: boolean; label: string; onPress: () => void; icon?: IconName; small?: boolean }) {
  return (
    <Pressable onPress={onPress} style={[st.choice, small && { paddingVertical: 5, paddingHorizontal: 10 }, on && st.choiceOn]}>
      {icon && <Ionicons name={icon} size={16} color={on ? C.brand : C.muted} />}
      <Text style={[st.choiceText, small && { fontSize: 12 }, on && { color: C.brandDark, fontWeight: '700' }]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

function Attach({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [st.attach, pressed && { backgroundColor: C.sunken }]}>
      <Ionicons name={icon} size={22} color={C.ink2} />
      <Text style={{ fontSize: 12, color: C.ink2, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  amountCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.surface, borderRadius: R.lg, paddingHorizontal: S.lg, paddingVertical: S.md, marginBottom: S.lg, borderWidth: 2 },
  cur: { borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6 },
  curText: { fontWeight: '800', fontSize: 14 },
  amountInput: { flex: 1, fontSize: 36, fontWeight: '800', color: C.ink, paddingVertical: 4, fontVariant: ['tabular-nums'] },
  wrapChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: R.pill, paddingHorizontal: 14, paddingVertical: 9, backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, maxWidth: '100%' },
  choiceOn: { backgroundColor: C.brandSoft, borderColor: C.brand },
  choiceText: { color: C.ink2, fontSize: 14, fontWeight: '500' },
  attach: { flex: 1, alignItems: 'center', gap: 4, paddingVertical: 12, borderRadius: R.md, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.faint, backgroundColor: C.surface },
  thumb: { width: 72, height: 72, borderRadius: 12, overflow: 'hidden', backgroundColor: C.sunken },
  thumbX: { position: 'absolute', top: 4, right: 4, width: 20, height: 20, borderRadius: 10, backgroundColor: 'rgba(15,23,42,0.7)', alignItems: 'center', justifyContent: 'center' },
  moreBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.surface, borderRadius: R.md, padding: S.md },
  moreText: { color: C.ink, fontWeight: '700' },
  moreSub: { flex: 1, color: C.muted, fontSize: 12, textAlign: 'right' },
  splitRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  bar: { flexDirection: 'row', gap: 10, paddingHorizontal: S.lg, paddingTop: S.md, backgroundColor: C.surface, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
});
