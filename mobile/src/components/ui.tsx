import { useMemo, useState } from 'react';
import {
  ActivityIndicator, FlatList, KeyboardTypeOptions, Modal, Pressable, StyleProp, StyleSheet, Text, TextInput, View, ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { C, R } from '@/lib/theme';
import { fmtAmt } from '@/lib/format';

export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function H2({ children }: { children: React.ReactNode }) {
  return <Text style={s.h2}>{children}</Text>;
}

export function Muted({ children, style }: { children: React.ReactNode; style?: any }) {
  return <Text style={[s.muted, style]}>{children}</Text>;
}

export function Money({ v, strong, style }: { v: number | null | undefined; strong?: boolean; style?: any }) {
  return <Text style={[{ color: (v ?? 0) < -0.004 ? C.bad : C.ink, fontVariant: ['tabular-nums'] }, strong && { fontWeight: '700' }, style]}>{fmtAmt(v)}</Text>;
}

export function Stat({ label, value, children, onPress }: { label: string; value: React.ReactNode; children?: React.ReactNode; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => [s.card, pressed && { opacity: 0.85 }]}>
      <Text style={s.statLabel}>{label.toUpperCase()}</Text>
      {typeof value === 'string' || typeof value === 'number' ? <Text style={s.statValue}>{value}</Text> : value}
      {children}
    </Pressable>
  );
}

const STATUS: Record<string, [string, string, string]> = {
  approved: ['Approved', C.goodSoft, C.good], pending: ['Pending', C.warnSoft, C.warn], rejected: ['Rejected', C.badSoft, C.bad], voided: ['Voided', '#f2f4f7', C.muted],
  active: ['Active', C.goodSoft, C.good], closed: ['Closed', '#f2f4f7', C.muted],
};
export function Status({ s: st }: { s: string }) {
  const [l, bg, fg] = STATUS[st] ?? [st, '#f2f4f7', C.muted];
  return <Text style={[s.badge, { backgroundColor: bg, color: fg }]}>{l}</Text>;
}
export function Badge({ children, color = C.brand }: { children: React.ReactNode; color?: string }) {
  return <Text style={[s.badge, { backgroundColor: color, color: '#fff' }]}>{children}</Text>;
}

export function Button({ title, onPress, kind = 'primary', busy, disabled, icon, style }: {
  title: string; onPress: () => void; kind?: 'primary' | 'secondary' | 'danger' | 'good'; busy?: boolean; disabled?: boolean; icon?: keyof typeof Ionicons.glyphMap; style?: StyleProp<ViewStyle>;
}) {
  const bg = kind === 'primary' ? C.brand : kind === 'danger' ? C.bad : kind === 'good' ? C.good : C.panel;
  const fg = kind === 'secondary' ? C.ink : '#fff';
  return (
    <Pressable
      onPress={onPress} disabled={disabled || busy}
      style={({ pressed }) => [s.btn, { backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.85 : 1 }, kind === 'secondary' && { borderWidth: 1, borderColor: C.line }, style]}
      accessibilityRole="button">
      {busy ? <ActivityIndicator color={fg} /> : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {icon && <Ionicons name={icon} size={18} color={fg} />}
          <Text style={[s.btnText, { color: fg }]}>{title}</Text>
        </View>
      )}
    </Pressable>
  );
}

export function Label({ children, required }: { children: React.ReactNode; required?: boolean }) {
  return <Text style={s.label}>{children}{required ? <Text style={{ color: C.bad }}> *</Text> : null}</Text>;
}

export function Field({ label, required, hint, children }: { label: string; required?: boolean; hint?: string; children: React.ReactNode }) {
  return (
    <View style={{ marginBottom: 14 }}>
      <Label required={required}>{label}</Label>
      {children}
      {hint ? <Text style={s.hint}>{hint}</Text> : null}
    </View>
  );
}

export function Input(p: {
  value: string; onChangeText: (v: string) => void; placeholder?: string; keyboardType?: KeyboardTypeOptions; multiline?: boolean;
  secureTextEntry?: boolean; autoCapitalize?: 'none' | 'sentences'; autoComplete?: any; editable?: boolean; onSubmitEditing?: () => void; autoFocus?: boolean;
  returnKeyType?: any; maxLength?: number;
}) {
  return (
    <TextInput
      {...p}
      placeholderTextColor="#98a2b3"
      style={[s.input, p.multiline && { minHeight: 80, textAlignVertical: 'top' }, p.editable === false && { backgroundColor: '#f2f4f7', color: C.muted }]}
    />
  );
}

/** A select box: opens a searchable list of options in a sheet. */
export function Select<T extends string | number>({ value, options, onChange, placeholder = 'Choose…', title, allowEmpty }: {
  value: T | null | undefined; options: { value: T; label: string; sub?: string }[]; onChange: (v: T | null) => void;
  placeholder?: string; title?: string; allowEmpty?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const insets = useSafeAreaInsets();
  const cur = options.find((o) => o.value === value);
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? options.filter((o) => o.label.toLowerCase().includes(t) || o.sub?.toLowerCase().includes(t)) : options;
  }, [q, options]);
  return (
    <>
      <Pressable style={[s.input, s.select]} onPress={() => { setQ(''); setOpen(true); }} accessibilityRole="button">
        <Text style={{ color: cur ? C.ink : '#98a2b3', flex: 1, fontSize: 15 }} numberOfLines={1}>{cur?.label ?? (value == null && allowEmpty ? allowEmpty : placeholder)}</Text>
        <Ionicons name="chevron-down" size={18} color={C.muted} />
      </Pressable>
      <Modal visible={open} animationType="slide" transparent onRequestClose={() => setOpen(false)}>
        <Pressable style={s.backdrop} onPress={() => setOpen(false)} />
        <View style={[s.sheet, { paddingBottom: insets.bottom + 8 }]}>
          <View style={s.sheetHead}>
            <Text style={s.sheetTitle}>{title ?? placeholder}</Text>
            <Pressable onPress={() => setOpen(false)} hitSlop={12}><Ionicons name="close" size={24} color={C.muted} /></Pressable>
          </View>
          {options.length > 8 && (
            <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
              <Input value={q} onChangeText={setQ} placeholder="Search…" autoCapitalize="none" />
            </View>
          )}
          <FlatList
            keyboardShouldPersistTaps="handled"
            data={allowEmpty ? [{ value: null as any, label: allowEmpty }, ...list] : list}
            keyExtractor={(o) => String(o.value)}
            renderItem={({ item }) => (
              <Pressable style={({ pressed }) => [s.option, pressed && { backgroundColor: C.bg }]} onPress={() => { onChange(item.value); setOpen(false); }}>
                <View style={{ flex: 1 }}>
                  <Text style={[{ fontSize: 15, color: C.ink }, item.value === value && { color: C.brand, fontWeight: '600' }]}>{item.label}</Text>
                  {'sub' in item && item.sub ? <Text style={s.hint}>{item.sub}</Text> : null}
                </View>
                {item.value === value && <Ionicons name="checkmark" size={20} color={C.brand} />}
              </Pressable>
            )}
            ListEmptyComponent={<Text style={[s.muted, { padding: 16 }]}>Nothing matches.</Text>}
          />
        </View>
      </Modal>
    </>
  );
}

/** Two to four options side by side. */
export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
      {options.map(([v, l]) => (
        <Pressable key={v} onPress={() => onChange(v)} style={[s.choice, value === v && s.choiceOn]}>
          <Ionicons name={value === v ? 'radio-button-on' : 'radio-button-off'} size={18} color={value === v ? C.brand : C.muted} />
          <Text style={[{ color: C.ink, fontSize: 14 }, value === v && { color: C.brand, fontWeight: '600' }]}>{l}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function Chips<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <FlatList
      horizontal showsHorizontalScrollIndicator={false} data={options} keyExtractor={(o) => o[0]}
      contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingVertical: 10 }}
      renderItem={({ item: [v, l] }) => (
        <Pressable onPress={() => onChange(v)} style={[s.chip, value === v && s.chipOn]}>
          <Text style={[{ color: C.ink, fontSize: 13 }, value === v && { color: C.brand, fontWeight: '600' }]}>{l}</Text>
        </Pressable>
      )}
    />
  );
}

export function Loading() {
  return <View style={s.center}><ActivityIndicator size="large" color={C.brand} /></View>;
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={[s.alert, { backgroundColor: C.badSoft }]}>
      <Text style={{ color: C.bad }}>{message}</Text>
      {onRetry && <Pressable onPress={onRetry} style={{ marginTop: 8 }}><Text style={{ color: C.brand, fontWeight: '600' }}>Try again</Text></Pressable>}
    </View>
  );
}

export function Alert({ kind = 'info', children }: { kind?: 'info' | 'ok' | 'warn' | 'err'; children: React.ReactNode }) {
  const bg = { info: C.infoSoft, ok: C.goodSoft, warn: C.warnSoft, err: C.badSoft }[kind];
  const fg = { info: C.ink, ok: C.good, warn: C.warn, err: C.bad }[kind];
  return <View style={[s.alert, { backgroundColor: bg }]}><Text style={{ color: fg }}>{children}</Text></View>;
}

export function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={s.kv}>
      <Text style={s.kvLabel}>{label}</Text>
      <View style={{ flex: 1.4, alignItems: 'flex-end' }}>{typeof children === 'string' || typeof children === 'number' ? <Text style={s.kvValue}>{children}</Text> : children}</View>
    </View>
  );
}

/** A small labelled figure, three to a row. */
export function Fig({ label, v, strong }: { label: string; v: number; strong?: boolean }) {
  return (
    <View style={{ width: '33.3%', paddingVertical: 4 }}>
      <Text style={{ color: C.muted, fontSize: 11 }}>{label}</Text>
      <Money v={v} strong={strong} style={{ fontSize: 14 }} />
    </View>
  );
}

export const s = StyleSheet.create({
  card: { backgroundColor: C.panel, borderRadius: R, borderWidth: 1, borderColor: C.line, padding: 16, marginBottom: 12 },
  h2: { fontSize: 18, fontWeight: '700', color: C.ink, marginTop: 8, marginBottom: 10 },
  muted: { color: C.muted, fontSize: 13 },
  statLabel: { color: C.muted, fontSize: 12, letterSpacing: 0.4, marginBottom: 4 },
  statValue: { fontSize: 24, fontWeight: '700', color: C.ink },
  badge: { fontSize: 12, fontWeight: '600', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, overflow: 'hidden', alignSelf: 'flex-start' },
  btn: { borderRadius: R, paddingHorizontal: 16, minHeight: 46, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontSize: 15, fontWeight: '600' },
  label: { fontSize: 14, fontWeight: '600', color: C.ink, marginBottom: 6 },
  hint: { fontSize: 12, color: C.muted, marginTop: 4 },
  input: { borderWidth: 1, borderColor: '#d0d5dd', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: C.ink, backgroundColor: '#fff', minHeight: 46 },
  select: { flexDirection: 'row', alignItems: 'center' },
  backdrop: { flex: 1, backgroundColor: 'rgba(16,24,40,0.45)' },
  sheet: { backgroundColor: '#fff', borderTopLeftRadius: 16, borderTopRightRadius: 16, maxHeight: '75%' },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16 },
  sheetTitle: { fontSize: 17, fontWeight: '700', color: C.ink },
  option: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: C.line, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: '#fff' },
  choiceOn: { borderColor: C.brand, backgroundColor: C.brandSoft },
  chip: { borderWidth: 1, borderColor: C.line, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7, backgroundColor: '#fff' },
  chipOn: { borderColor: C.brand, backgroundColor: C.brandSoft },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  alert: { borderRadius: 8, padding: 12, marginBottom: 12 },
  kv: { flexDirection: 'row', alignItems: 'center', paddingVertical: 9, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line, gap: 12 },
  kvLabel: { flex: 1, color: C.muted, fontSize: 14 },
  kvValue: { color: C.ink, fontSize: 14, textAlign: 'right' },
});
