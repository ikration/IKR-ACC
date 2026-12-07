import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { C, S, TYPE_STYLE } from '@/lib/theme';
import { fmtAmt, TYPE_LABELS } from '@/lib/format';
import type { Txn } from '@/lib/types';
import { Ionicons, StatusPill, TypeIcon } from './ui';

/** Who or what an entry is with: the client, the partner, the paying account, or the two accounts of a transfer. */
export const partyOf = (t: Txn) =>
  t.type === 'transfer' ? `${t.account ?? '?'} → ${t.to_account ?? '?'}` : t.client ?? t.partner ?? (t.paid_by === 'company' ? t.account : null) ?? t.account;

/** One entry in a list: type badge, what it is, project and party, signed amount, and its status when not approved. */
export const TxnRow = memo(function TxnRow({ t, selected, onSelect, showShares }: { t: Txn; selected?: boolean; onSelect?: () => void; showShares?: boolean }) {
  const ty = TYPE_STYLE[t.type] ?? TYPE_STYLE.transfer;
  const voided = t.status === 'voided';
  const sub = [t.project, partyOf(t)].filter(Boolean).join(' · ') || 'Company';
  return (
    <Pressable
      onPress={() => router.push(`/entry/${t.id}`)} onLongPress={onSelect}
      style={({ pressed }) => [st.row, pressed && { backgroundColor: C.bg }, selected && { backgroundColor: C.brandSoft }]}>
      {onSelect ? (
        <Pressable onPress={onSelect} hitSlop={10} accessibilityRole="checkbox" accessibilityState={{ checked: !!selected }}
          style={[st.check, selected && { backgroundColor: C.brand, borderColor: C.brand }]}>
          {selected && <Ionicons name="checkmark" size={16} color="#fff" />}
        </Pressable>
      ) : <TypeIcon type={t.type} />}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[st.title, voided && st.strike]} numberOfLines={1}>{t.particular || TYPE_LABELS[t.type]}</Text>
        <Text style={st.sub} numberOfLines={1}>{TYPE_LABELS[t.type]} · {sub}</Text>
        {showShares && t.shares?.length ? (
          <Text style={st.sub} numberOfLines={1}>{t.shares.map((x) => `${x.short_name} ${fmtAmt(x.amount)}`).join('  ·  ')}</Text>
        ) : null}
      </View>
      <View style={{ alignItems: 'flex-end', gap: 4 }}>
        <Text style={[st.amt, ty.sign > 0 && { color: C.good }, voided && st.strike]}>
          {ty.sign > 0 ? '+' : ty.sign < 0 ? '−' : ''}{fmtAmt(t.amount)}
        </Text>
        {t.status !== 'approved' ? <StatusPill status={t.status} /> : <Text style={st.no}>#{t.serial_no ?? t.id}</Text>}
      </View>
    </Pressable>
  );
});

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: S.lg, paddingVertical: 11, backgroundColor: C.surface },
  check: { width: 26, height: 26, borderRadius: 8, borderWidth: 2, borderColor: C.faint, alignItems: 'center', justifyContent: 'center', marginHorizontal: 7 },
  title: { color: C.ink, fontSize: 15, fontWeight: '600' },
  sub: { color: C.muted, fontSize: 12.5, marginTop: 2 },
  amt: { color: C.ink, fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  no: { color: C.faint, fontSize: 11 },
  strike: { textDecorationLine: 'line-through', color: C.faint },
});
