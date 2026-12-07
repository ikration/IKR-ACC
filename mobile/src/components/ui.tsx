import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Animated, FlatList, KeyboardTypeOptions, Modal, Pressable, ScrollView, StyleProp, StyleSheet, Text, TextInput, TextStyle, View, ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { C, R, S, T, TYPE_STYLE, shadow } from '@/lib/theme';
import { fmtAmt } from '@/lib/format';

/**
 * The app's building blocks. Screens are made of these only, so the look stays consistent and is changed in one
 * place (with lib/theme.ts).
 */
export type IconName = keyof typeof Ionicons.glyphMap;
export { Ionicons };

/* ---------- layout ---------- */

/** The large title at the top of a tab screen, with optional actions on the right. */
export function ScreenTitle({ title, sub, right }: { title: string; sub?: string; right?: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.screenTitle, { paddingTop: insets.top + S.md }]}>
      <View style={{ flex: 1 }}>
        <Text style={s.title}>{title}</Text>
        {sub ? <Text style={s.sub}>{sub}</Text> : null}
      </View>
      {right}
    </View>
  );
}

export function Card({ children, style, onPress, padded = true }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; padded?: boolean }) {
  if (onPress) {
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [s.card, padded && s.cardPad, style, pressed && { opacity: 0.92, transform: [{ scale: 0.995 }] }]}>
        {children}
      </Pressable>
    );
  }
  return <View style={[s.card, padded && s.cardPad, style]}>{children}</View>;
}

/** A section heading with an optional "See all" style action. */
export function Section({ title, action, onAction, children, style }: { title: string; action?: string; onAction?: () => void; children?: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ marginTop: S.xl }, style]}>
      <View style={s.sectionHead}>
        <Text style={s.sectionTitle}>{title}</Text>
        {action && onAction ? <Pressable onPress={onAction} hitSlop={10}><Text style={s.link}>{action}</Text></Pressable> : null}
      </View>
      {children}
    </View>
  );
}

export const Divider = () => <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: C.line }} />;

/* ---------- text ---------- */

export function Muted({ children, style, lines }: { children: React.ReactNode; style?: StyleProp<TextStyle>; lines?: number }) {
  return <Text style={[s.muted, style]} numberOfLines={lines}>{children}</Text>;
}

/** An amount, red when negative. `signed` adds + / − for money in and out. */
export function Amount({ v, style, strong, signed, currency }: { v: number | null | undefined; style?: StyleProp<TextStyle>; strong?: boolean; signed?: 1 | -1 | 0; currency?: boolean }) {
  const n = Number(v ?? 0);
  const neg = signed ? signed < 0 : n < -0.004;
  const color = signed === 1 ? C.good : neg ? (signed ? C.ink : C.bad) : C.ink;
  const text = signed ? `${signed > 0 ? '+' : signed < 0 ? '−' : ''}${fmtAmt(Math.abs(n))}` : fmtAmt(n);
  return <Text style={[s.amount, { color }, strong && { fontWeight: '700' }, style]}>{currency ? `AED ${text}` : text}</Text>;
}

/* ---------- small pieces ---------- */

const STATUS: Record<string, [string, string, string]> = {
  approved: ['Approved', C.goodSoft, C.good], pending: ['Pending', C.warnSoft, C.warn], rejected: ['Rejected', C.badSoft, C.bad],
  voided: ['Voided', C.sunken, C.muted], active: ['Active', C.goodSoft, C.good], closed: ['Closed', C.sunken, C.muted],
};
export function StatusPill({ status, style }: { status: string; style?: StyleProp<ViewStyle> }) {
  const [l, bg, fg] = STATUS[status] ?? [status, C.sunken, C.muted];
  return <View style={[s.pill, { backgroundColor: bg }, style]}><Text style={[s.pillText, { color: fg }]}>{l}</Text></View>;
}

export function Tag({ children, color = C.ink2, bg = C.sunken }: { children: React.ReactNode; color?: string; bg?: string }) {
  return <View style={[s.pill, { backgroundColor: bg }]}><Text style={[s.pillText, { color }]}>{children}</Text></View>;
}

/** The round coloured badge of an entry type. */
export function TypeIcon({ type, size = 40 }: { type: string; size?: number }) {
  const t = TYPE_STYLE[type] ?? TYPE_STYLE.transfer;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2.6, backgroundColor: t.soft, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={t.icon as IconName} size={size * 0.5} color={t.color} />
    </View>
  );
}

export function IconButton({ icon, onPress, color = C.ink, bg = C.surface, size = 40, label, badge }: {
  icon: IconName; onPress: () => void; color?: string; bg?: string; size?: number; label: string; badge?: number;
}) {
  return (
    <Pressable onPress={onPress} accessibilityLabel={label} hitSlop={6}
      style={({ pressed }) => [{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }, pressed && { opacity: 0.7 }]}>
      <Ionicons name={icon} size={size * 0.5} color={color} />
      {badge ? <View style={s.dot}><Text style={s.dotText}>{badge > 99 ? '99+' : badge}</Text></View> : null}
    </Pressable>
  );
}

/* ---------- buttons ---------- */

type BtnKind = 'primary' | 'secondary' | 'ghost' | 'danger' | 'good' | 'dark';
const BTN: Record<BtnKind, [string, string, string?]> = {
  primary: [C.brand, '#fff'], secondary: [C.surface, C.ink, C.line], ghost: ['transparent', C.brand], danger: [C.badSoft, C.bad], good: [C.good, '#fff'], dark: [C.night, '#fff'],
};
export function Button({ title, onPress, kind = 'primary', busy, disabled, icon, style, size = 'md' }: {
  title: string; onPress: () => void; kind?: BtnKind; busy?: boolean; disabled?: boolean; icon?: IconName; style?: StyleProp<ViewStyle>; size?: 'sm' | 'md' | 'lg';
}) {
  const [bg, fg, border] = BTN[kind];
  const h = size === 'sm' ? 36 : size === 'lg' ? 54 : 46;
  return (
    <Pressable
      onPress={onPress} disabled={disabled || busy} accessibilityRole="button"
      style={({ pressed }) => [s.btn, { backgroundColor: bg, minHeight: h, opacity: disabled ? 0.45 : pressed ? 0.85 : 1 }, border ? { borderWidth: 1, borderColor: border } : null, size === 'sm' && { paddingHorizontal: 12 }, style]}>
      {busy ? <ActivityIndicator color={fg} /> : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {icon && <Ionicons name={icon} size={size === 'sm' ? 16 : 19} color={fg} />}
          <Text style={[s.btnText, { color: fg }, size === 'sm' && { fontSize: 13 }, size === 'lg' && { fontSize: 16 }]}>{title}</Text>
        </View>
      )}
    </Pressable>
  );
}

/* ---------- chips and segmented ---------- */

/** A horizontal, scrolling row of choice chips. */
export function Chips<V extends string | number>({ value, options, onChange, style, dense }: {
  value: V | null | undefined; options: { value: V; label: string; icon?: IconName }[]; onChange: (v: V) => void; style?: StyleProp<ViewStyle>; dense?: boolean;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ flexGrow: 0, flexShrink: 0 }} contentContainerStyle={[{ gap: 8, paddingHorizontal: S.lg, alignItems: 'center' }, style]}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={String(o.value)} onPress={() => onChange(o.value)} style={[s.chip, dense && { paddingVertical: 6 }, on && s.chipOn]}>
            {o.icon && <Ionicons name={o.icon} size={15} color={on ? '#fff' : C.ink2} />}
            <Text style={[s.chipText, on && { color: '#fff' }]} numberOfLines={1}>{o.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** A pill-shaped switch between two to four options. */
export function Segmented<V extends string>({ value, options, onChange, style }: { value: V; options: [V, string][]; onChange: (v: V) => void; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[s.seg, style]}>
      {options.map(([v, l]) => (
        <Pressable key={v} onPress={() => onChange(v)} style={[s.segItem, value === v && s.segOn]}>
          <Text style={[s.segText, value === v && { color: C.ink, fontWeight: '700' }]} numberOfLines={1}>{l}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/* ---------- form fields ---------- */

export function Field({ label, required, hint, children, style }: { label: string; required?: boolean; hint?: string; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ marginBottom: S.lg }, style]}>
      <Text style={s.label}>{label}{required ? <Text style={{ color: C.brand }}> *</Text> : null}</Text>
      {children}
      {hint ? <Text style={s.hint}>{hint}</Text> : null}
    </View>
  );
}

export function Input(p: {
  value: string; onChangeText: (v: string) => void; placeholder?: string; keyboardType?: KeyboardTypeOptions; multiline?: boolean;
  secureTextEntry?: boolean; autoCapitalize?: 'none' | 'sentences'; autoComplete?: any; editable?: boolean; onSubmitEditing?: () => void; autoFocus?: boolean;
  returnKeyType?: any; maxLength?: number; icon?: IconName; style?: StyleProp<ViewStyle>; clear?: boolean;
}) {
  const { icon, style, clear, ...rest } = p;
  return (
    <View style={[s.input, p.multiline && { alignItems: 'flex-start', paddingVertical: 10 }, p.editable === false && { opacity: 0.6 }, style]}>
      {icon && <Ionicons name={icon} size={18} color={C.muted} style={{ marginRight: 8 }} />}
      <TextInput
        {...rest}
        placeholderTextColor={C.faint}
        style={[{ flex: 1, fontSize: 15, color: C.ink, paddingVertical: 0 }, p.multiline && { minHeight: 64, textAlignVertical: 'top' }]}
      />
      {clear && p.value ? <Pressable onPress={() => p.onChangeText('')} hitSlop={10}><Ionicons name="close-circle" size={18} color={C.faint} /></Pressable> : null}
    </View>
  );
}

/** A bottom sheet over the screen. */
export function Sheet({ visible, onClose, title, children, full }: { visible: boolean; onClose: () => void; title?: string; children: React.ReactNode; full?: boolean }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={s.backdrop} onPress={onClose} />
      <View style={[s.sheet, { paddingBottom: insets.bottom + S.md }, full && { height: '85%' }]}>
        <View style={s.grabber} />
        {title ? (
          <View style={s.sheetHead}>
            <Text style={s.sheetTitle}>{title}</Text>
            <IconButton icon="close" label="Close" onPress={onClose} bg={C.sunken} size={34} />
          </View>
        ) : null}
        {children}
      </View>
    </Modal>
  );
}

/** A select box that opens a searchable list in a sheet. */
export function Select<V extends string | number>({ value, options, onChange, placeholder = 'Choose…', title, allowEmpty, icon }: {
  value: V | null | undefined; options: { value: V; label: string; sub?: string }[]; onChange: (v: V | null) => void;
  placeholder?: string; title?: string; allowEmpty?: string; icon?: IconName;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const cur = options.find((o) => o.value === value);
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? options.filter((o) => o.label.toLowerCase().includes(t) || o.sub?.toLowerCase().includes(t)) : options;
  }, [q, options]);
  const rows: { value: V | null; label: string; sub?: string }[] = allowEmpty ? [{ value: null, label: allowEmpty }, ...list] : list;
  return (
    <>
      <Pressable style={s.input} onPress={() => { setQ(''); setOpen(true); }} accessibilityRole="button">
        {icon && <Ionicons name={icon} size={18} color={C.muted} style={{ marginRight: 8 }} />}
        <Text style={{ color: cur ? C.ink : C.faint, flex: 1, fontSize: 15 }} numberOfLines={1}>{cur?.label ?? (value == null && allowEmpty ? allowEmpty : placeholder)}</Text>
        <Ionicons name="chevron-down" size={18} color={C.muted} />
      </Pressable>
      <Sheet visible={open} onClose={() => setOpen(false)} title={title ?? placeholder}>
        {options.length > 7 && (
          <View style={{ paddingHorizontal: S.lg, paddingBottom: S.sm }}>
            <Input value={q} onChangeText={setQ} placeholder="Search…" autoCapitalize="none" icon="search" clear />
          </View>
        )}
        <FlatList
          keyboardShouldPersistTaps="handled" style={{ maxHeight: 460 }}
          data={rows}
          keyExtractor={(o) => String(o.value)}
          renderItem={({ item }) => {
            const on = item.value === (value ?? null);
            return (
              <Pressable style={({ pressed }) => [s.option, pressed && { backgroundColor: C.bg }]} onPress={() => { onChange(item.value); setOpen(false); }}>
                <View style={{ flex: 1 }}>
                  <Text style={[{ fontSize: 15, color: C.ink }, on && { color: C.brand, fontWeight: '700' }]}>{item.label}</Text>
                  {item.sub ? <Text style={s.hint}>{item.sub}</Text> : null}
                </View>
                {on && <Ionicons name="checkmark-circle" size={22} color={C.brand} />}
              </Pressable>
            );
          }}
          ListEmptyComponent={<Muted style={{ padding: S.lg }}>Nothing matches.</Muted>}
        />
      </Sheet>
    </>
  );
}

/* ---------- feedback ---------- */

/** A grey placeholder block that pulses while data loads. */
export function Skeleton({ w = '100%', h = 14, r = 6, style }: { w?: number | `${number}%`; h?: number; r?: number; style?: StyleProp<ViewStyle> }) {
  const a = useRef(new Animated.Value(0.5)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(a, { toValue: 1, duration: 700, useNativeDriver: true }),
      Animated.timing(a, { toValue: 0.5, duration: 700, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [a]);
  return <Animated.View style={[{ width: w, height: h, borderRadius: r, backgroundColor: '#E3E7ED', opacity: a }, style]} />;
}

/** Skeleton rows like the transaction list. */
export function SkeletonList({ n = 6 }: { n?: number }) {
  return (
    <View style={{ paddingHorizontal: S.lg }}>
      {Array.from({ length: n }, (_, i) => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 }}>
          <Skeleton w={40} h={40} r={14} />
          <View style={{ flex: 1, gap: 6 }}><Skeleton w="60%" /><Skeleton w="35%" h={11} /></View>
          <Skeleton w={70} />
        </View>
      ))}
    </View>
  );
}

export function Empty({ icon = 'file-tray-outline', title, text, action, onAction }: { icon?: IconName; title: string; text?: string; action?: string; onAction?: () => void }) {
  return (
    <View style={{ alignItems: 'center', padding: S.xxl }}>
      <View style={{ width: 64, height: 64, borderRadius: 22, backgroundColor: C.sunken, alignItems: 'center', justifyContent: 'center', marginBottom: S.md }}>
        <Ionicons name={icon} size={30} color={C.muted} />
      </View>
      <Text style={[T.h3, { color: C.ink, textAlign: 'center' }]}>{title}</Text>
      {text ? <Muted style={{ textAlign: 'center', marginTop: 4 }}>{text}</Muted> : null}
      {action && onAction ? <Button title={action} onPress={onAction} kind="secondary" size="sm" style={{ marginTop: S.md }} /> : null}
    </View>
  );
}

export function Notice({ kind = 'info', children, onRetry, style }: { kind?: 'info' | 'ok' | 'warn' | 'err'; children: React.ReactNode; onRetry?: () => void; style?: StyleProp<ViewStyle> }) {
  const [bg, fg, icon] = ({
    info: [C.infoSoft, C.info, 'information-circle'], ok: [C.goodSoft, C.good, 'checkmark-circle'], warn: [C.warnSoft, C.warn, 'alert-circle'], err: [C.badSoft, C.bad, 'close-circle'],
  } as const)[kind];
  return (
    <View style={[s.notice, { backgroundColor: bg }, style]}>
      <Ionicons name={icon} size={20} color={fg} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: C.ink, fontSize: 14, lineHeight: 20 }}>{children}</Text>
        {onRetry && <Pressable onPress={onRetry} style={{ marginTop: 6 }}><Text style={[s.link, { color: fg }]}>Try again</Text></Pressable>}
      </View>
    </View>
  );
}

/** A label and value on one line, for detail cards. */
export function Row({ label, children, icon }: { label: string; children: React.ReactNode; icon?: IconName }) {
  return (
    <View style={s.kv}>
      {icon && <Ionicons name={icon} size={17} color={C.muted} />}
      <Text style={s.kvLabel}>{label}</Text>
      <View style={{ flex: 1.5, alignItems: 'flex-end' }}>{typeof children === 'string' || typeof children === 'number' ? <Text style={s.kvValue}>{children}</Text> : children}</View>
    </View>
  );
}

/** A small labelled figure for grids of numbers. */
export function Figure({ label, v, strong, width = '33.3%' }: { label: string; v: number; strong?: boolean; width?: `${number}%` }) {
  return (
    <View style={{ width, paddingVertical: 6 }}>
      <Text style={s.figLabel}>{label}</Text>
      <Amount v={v} strong={strong} style={{ fontSize: 15 }} />
    </View>
  );
}

export const s = StyleSheet.create({
  screenTitle: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: S.lg, paddingBottom: S.md, backgroundColor: C.bg, gap: S.sm },
  title: { ...T.h1, color: C.ink },
  sub: { color: C.muted, fontSize: 13, marginTop: 2 },
  card: { backgroundColor: C.surface, borderRadius: R.lg, ...shadow },
  cardPad: { padding: S.lg },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: S.sm, paddingHorizontal: 2 },
  sectionTitle: { ...T.h2, color: C.ink },
  link: { color: C.brand, fontWeight: '700', fontSize: 14 },
  muted: { color: C.muted, fontSize: 13 },
  amount: { color: C.ink, fontVariant: ['tabular-nums'], fontSize: 15 },
  pill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: R.pill, alignSelf: 'flex-start' },
  pillText: { fontSize: 11, fontWeight: '700', letterSpacing: 0.2 },
  dot: { position: 'absolute', top: -2, right: -4, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, borderWidth: 2, borderColor: C.bg },
  dotText: { color: '#fff', fontSize: 10, fontWeight: '800' },
  btn: { borderRadius: R.md, paddingHorizontal: S.lg, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontSize: 15, fontWeight: '700' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: R.pill, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: C.surface, borderWidth: 1, borderColor: C.line },
  chipOn: { backgroundColor: C.night, borderColor: C.night },
  chipText: { color: C.ink2, fontSize: 13, fontWeight: '600' },
  seg: { flexDirection: 'row', backgroundColor: C.sunken, borderRadius: R.md, padding: 3 },
  segItem: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 9, borderRadius: 10, paddingHorizontal: 6 },
  segOn: { backgroundColor: C.surface, ...shadow },
  segText: { color: C.muted, fontSize: 13, fontWeight: '600' },
  label: { fontSize: 13, fontWeight: '700', color: C.ink2, marginBottom: 6 },
  hint: { fontSize: 12, color: C.muted, marginTop: 4 },
  input: { flexDirection: 'row', alignItems: 'center', borderRadius: R.md, paddingHorizontal: 14, minHeight: 48, backgroundColor: C.sunken },
  backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)' },
  sheet: { backgroundColor: C.surface, borderTopLeftRadius: R.xl, borderTopRightRadius: R.xl, maxHeight: '88%' },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: C.line, marginTop: 8 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: S.lg, paddingVertical: S.md },
  sheetTitle: { ...T.h2, color: C.ink },
  option: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: S.lg, paddingVertical: 14 },
  notice: { flexDirection: 'row', gap: 10, borderRadius: R.md, padding: S.md, marginBottom: S.md, alignItems: 'flex-start' },
  kv: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line, gap: 10 },
  kvLabel: { flex: 1, color: C.muted, fontSize: 14 },
  kvValue: { color: C.ink, fontSize: 14, textAlign: 'right', fontWeight: '500' },
  figLabel: { color: C.muted, fontSize: 11, fontWeight: '600', marginBottom: 2 },
});
