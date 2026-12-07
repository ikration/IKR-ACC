import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { TxnList } from '@/components/TxnList';
import { Button, Chips, IconButton, Input, ScreenTitle, Segmented, Sheet } from '@/components/ui';
import { TYPE_LABELS } from '@/lib/format';
import { PERIODS, periodRange } from '@/lib/period';
import { C, S, T } from '@/lib/theme';

const TYPES = [{ value: '', label: 'All' }, ...Object.entries(TYPE_LABELS).map(([value, label]) => ({ value, label: label.replace(' Exp', '') }))];
const STATUSES: [string, string][] = [['', 'All'], ['pending', 'Pending'], ['approved', 'Approved'], ['rejected', 'Rejected']];

/** Every entry, newest first, grouped by day: search, type chips, and status / period in the filter sheet. */
export default function Activity() {
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const [period, setPeriod] = useState('all');
  const [mine, setMine] = useState<'' | '1'>('');
  const [open, setOpen] = useState(false);
  useEffect(() => { const t = setTimeout(() => setQ(text.trim()), 350); return () => clearTimeout(t); }, [text]);
  const range = periodRange(period) ?? {};
  const active = [status, period !== 'all', mine].filter(Boolean).length;
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScreenTitle title="Activity" right={<IconButton icon="options-outline" label="Filters" onPress={() => setOpen(true)} badge={active || undefined} />} />
      <View style={{ paddingHorizontal: S.lg, paddingBottom: S.sm }}>
        <Input value={text} onChangeText={setText} placeholder="Search text, client, project, #no, date" autoCapitalize="none" returnKeyType="search" icon="search" clear style={{ backgroundColor: C.surface }} />
      </View>
      <Chips value={type} options={TYPES} onChange={setType} style={{ paddingBottom: S.sm }} dense />
      <TxnList query={{ text: q, type, status, sort: 'date', dir: 'desc', from: range.from, to: range.to, mine: mine || undefined }} />
      <Sheet visible={open} onClose={() => setOpen(false)} title="Filters">
        <View style={{ paddingHorizontal: S.lg, gap: S.lg }}>
          <View>
            <Text style={[T.small, { color: C.ink2, fontWeight: '700', marginBottom: 8 }]}>Status</Text>
            <Segmented value={status} options={STATUSES} onChange={setStatus} />
          </View>
          <View>
            <Text style={[T.small, { color: C.ink2, fontWeight: '700', marginBottom: 8 }]}>Period</Text>
            <View style={{ marginHorizontal: -S.lg }}>
              <Chips value={period} options={PERIODS.map(([value, label]) => ({ value, label }))} onChange={setPeriod} />
            </View>
          </View>
          <View>
            <Text style={[T.small, { color: C.ink2, fontWeight: '700', marginBottom: 8 }]}>Entered by</Text>
            <Segmented value={mine} options={[['', 'Anyone'], ['1', 'Only me']]} onChange={setMine} />
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button title="Reset" kind="secondary" style={{ flex: 1 }} onPress={() => { setStatus(''); setPeriod('all'); setMine(''); }} />
            <Button title="Show results" style={{ flex: 2 }} onPress={() => setOpen(false)} />
          </View>
        </View>
      </Sheet>
    </View>
  );
}
