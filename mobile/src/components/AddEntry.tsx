import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { C } from '@/lib/theme';
import { ENTRY_TYPES } from '@/lib/format';
import { useAuth } from '@/lib/auth';
import { s } from './ui';

/** The orange "+ Add Entry" button, floating over a screen; opens the menu of entry types like the portal's. */
export function AddEntryFab({ project, types }: { project?: number; types?: string[] }) {
  const { me } = useAuth();
  const [open, setOpen] = useState(false);
  const insets = useSafeAreaInsets();
  if (!me?.can.make) return null; // an admin without the Maker role adds it on the web portal (Admin › Users)
  const list = ENTRY_TYPES.filter(([t]) => !types || types.includes(t));
  const pick = (t: string) => {
    setOpen(false);
    router.push({ pathname: '/entry/new', params: { type: t, ...(project ? { project: String(project) } : {}) } });
  };
  return (
    <>
      <Pressable style={({ pressed }) => [st.fab, pressed && { opacity: 0.9 }]} onPress={() => (list.length === 1 ? pick(list[0][0]) : setOpen(true))} accessibilityLabel="Add entry">
        <Ionicons name="add" size={22} color="#fff" />
        <Text style={st.fabText}>{list.length === 1 ? `Add ${list[0][1]}` : 'Add Entry'}</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable style={s.backdrop} onPress={() => setOpen(false)} />
        <View style={[s.sheet, { paddingBottom: insets.bottom + 8 }]}>
          <View style={s.sheetHead}>
            <Text style={s.sheetTitle}>Add entry</Text>
            <Pressable onPress={() => setOpen(false)} hitSlop={12}><Ionicons name="close" size={24} color={C.muted} /></Pressable>
          </View>
          {list.map(([t, label, desc]) => (
            <Pressable key={t} style={({ pressed }) => [s.option, pressed && { backgroundColor: C.bg }]} onPress={() => pick(t)}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15, color: C.ink, fontWeight: '600' }}>{label}</Text>
                <Text style={s.hint}>{desc}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={C.muted} />
            </Pressable>
          ))}
        </View>
      </Modal>
    </>
  );
}

const st = StyleSheet.create({
  fab: {
    position: 'absolute', right: 16, bottom: 16, backgroundColor: C.brand, borderRadius: 999, paddingHorizontal: 18, height: 50,
    flexDirection: 'row', alignItems: 'center', gap: 6, elevation: 4, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 6, shadowOffset: { width: 0, height: 2 },
  },
  fabText: { color: '#fff', fontWeight: '700', fontSize: 15 },
});
