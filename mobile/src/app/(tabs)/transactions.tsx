import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { TxnList } from '@/components/TxnList';
import { Chips, Input } from '@/components/ui';
import { AddEntryFab } from '@/components/AddEntry';
import { TYPE_LABELS } from '@/lib/format';

const TYPES: [string, string][] = [['', 'All types'], ...Object.entries(TYPE_LABELS)];
const STATUSES: [string, string][] = [['', 'Open + approved'], ['pending', 'Pending'], ['approved', 'Approved'], ['rejected', 'Rejected'], ['voided', 'Voided']];

export default function Transactions() {
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  // search after a short pause in typing
  useEffect(() => { const t = setTimeout(() => setQ(text), 400); return () => clearTimeout(t); }, [text]);
  return (
    <View style={{ flex: 1 }}>
      <View style={{ backgroundColor: '#fff' }}>
        <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
          <Input value={text} onChangeText={setText} placeholder="Search: text, client, project, #no, date" autoCapitalize="none" returnKeyType="search" />
        </View>
        <Chips value={type} options={TYPES} onChange={setType} />
        <View style={{ marginTop: -8 }}><Chips value={status} options={STATUSES} onChange={setStatus} /></View>
      </View>
      <TxnList query={{ text: q, type, status, sort: 'date', dir: 'desc' }} />
      <AddEntryFab />
    </View>
  );
}
