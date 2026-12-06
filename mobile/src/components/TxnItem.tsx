import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { C } from '@/lib/theme';
import { fmtAmt, fmtDate, TYPE_LABELS } from '@/lib/format';
import type { Txn } from '@/lib/types';
import { Status } from './ui';

/** One entry in a list: number, date, type, particular, project / party, amount, partner shares and status. */
export function TxnItem({ t, selected, onSelect, showShares }: { t: Txn; selected?: boolean; onSelect?: () => void; showShares?: boolean }) {
  const party = t.client ?? t.partner ?? (t.paid_by === 'company' ? t.account : null) ?? (t.type === 'transfer' ? `${t.account} → ${t.to_account}` : null);
  return (
    <Pressable onPress={() => router.push(`/entry/${t.id}`)} onLongPress={onSelect} style={({ pressed }) => [st.row, pressed && { backgroundColor: C.bg }, selected && { backgroundColor: C.brandSoft }]}>
      {onSelect && (
        <Pressable onPress={onSelect} hitSlop={10} style={{ paddingRight: 10, justifyContent: 'center' }} accessibilityRole="checkbox" accessibilityState={{ checked: !!selected }}>
          <Ionicons name={selected ? 'checkbox' : 'square-outline'} size={24} color={selected ? C.brand : C.muted} />
        </Pressable>
      )}
      <View style={{ flex: 1 }}>
        <View style={st.line}>
          <Text style={st.meta}>#{t.serial_no ?? t.id} · {fmtDate(t.txn_date)} · {TYPE_LABELS[t.type] ?? t.type}</Text>
          <Text style={[st.amt, t.status === 'voided' && { textDecorationLine: 'line-through', color: C.muted }]}>{fmtAmt(t.amount)}</Text>
        </View>
        <Text style={st.title} numberOfLines={2}>{t.particular || TYPE_LABELS[t.type]}</Text>
        <View style={st.line}>
          <Text style={st.sub} numberOfLines={1}>{[t.project, party, t.head].filter(Boolean).join(' · ') || 'Company level'}</Text>
          <Status s={t.status} />
        </View>
        {showShares && t.shares?.length ? (
          <Text style={st.sub}>{t.shares.map((x) => `${x.short_name} ${fmtAmt(x.amount)} (${Number(x.share_pct)}%)`).join('  ·  ')}</Text>
        ) : null}
        {t.currency && t.currency !== 'AED' && t.foreign_amount ? <Text style={st.sub}>{fmtAmt(t.foreign_amount)} {t.currency}</Text> : null}
      </View>
    </Pressable>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', backgroundColor: '#fff', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  meta: { color: C.muted, fontSize: 12, flex: 1 },
  amt: { color: C.ink, fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  title: { color: C.brand, fontSize: 15, fontWeight: '500', marginVertical: 3 },
  sub: { color: C.muted, fontSize: 13, flex: 1, marginTop: 2 },
});
