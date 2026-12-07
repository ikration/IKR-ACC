import { createContext, useContext, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { C, S, TYPE_STYLE } from '@/lib/theme';
import { ENTRY_TYPES } from '@/lib/format';
import { useAuth } from '@/lib/auth';
import { Ionicons, IconName, Muted, Sheet } from './ui';

type Opts = { project?: number; types?: string[] };
const Ctx = createContext<{ open: (o?: Opts) => void; canAdd: boolean }>({ open: () => {}, canAdd: false });

/** The "+" menu: the eight entry types as a grid; picking one opens the quick entry form. */
export function QuickAddProvider({ children }: { children: React.ReactNode }) {
  const { me } = useAuth();
  const [opts, setOpts] = useState<Opts | null>(null);
  const canAdd = !!me?.can.make;
  const go = (type: string, o: Opts) => {
    setOpts(null);
    router.push({ pathname: '/entry/new', params: { type, ...(o.project ? { project: String(o.project) } : {}) } });
  };
  const open = (o: Opts = {}) => {
    const list = ENTRY_TYPES.filter(([t]) => !o.types || o.types.includes(t));
    if (list.length === 1) go(list[0][0], o); else setOpts(o);
  };
  const list = ENTRY_TYPES.filter(([t]) => !opts?.types || opts.types.includes(t));
  return (
    <Ctx.Provider value={{ open, canAdd }}>
      {children}
      <Sheet visible={!!opts} onClose={() => setOpts(null)} title="New entry">
        <View style={st.grid}>
          {list.map(([t, label, desc]) => {
            const ty = TYPE_STYLE[t];
            return (
              <Pressable key={t} onPress={() => go(t, opts!)} style={({ pressed }) => [st.cell, pressed && { backgroundColor: C.bg }]} accessibilityLabel={`${label}: ${desc}`}>
                <View style={[st.icon, { backgroundColor: ty.soft }]}><Ionicons name={ty.icon as IconName} size={24} color={ty.color} /></View>
                <Text style={st.label} numberOfLines={2}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
        <Muted style={{ textAlign: 'center', paddingHorizontal: S.lg, paddingTop: S.sm }}>
          {me?.can.autoApproves ? 'Your entries are approved when saved.' : 'Entries stay pending until a checker approves them.'}
        </Muted>
      </Sheet>
    </Ctx.Provider>
  );
}

export const useQuickAdd = () => useContext(Ctx);

const st = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: S.sm, paddingBottom: S.sm },
  cell: { width: '25%', alignItems: 'center', paddingVertical: S.md, borderRadius: 14 },
  icon: { width: 54, height: 54, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  label: { fontSize: 12, fontWeight: '600', color: C.ink, textAlign: 'center', paddingHorizontal: 2 },
});
