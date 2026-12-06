import { Tabs } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { useAuth } from '@/lib/auth';
import { useQuickAdd } from '@/components/QuickAdd';
import { Ionicons, IconName } from '@/components/ui';
import { C } from '@/lib/theme';

/**
 * Bottom navigation, the pattern of mainstream finance apps: Home, Activity, a raised "+" for a new entry,
 * Approvals and Reports. Projects and the account live on the Home screen.
 */
export default function TabsLayout() {
  const { me, pending } = useAuth();
  const { open, canAdd } = useQuickAdd();
  const icon = (name: string) => ({ color, focused }: { color: any; focused: boolean }) =>
    <Ionicons name={(focused ? name : `${name}-outline`) as IconName} size={23} color={color} />;
  const approvals = !!(me?.can.check || me?.can.make);
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: C.ink, tabBarInactiveTintColor: C.faint,
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
        tabBarStyle: { backgroundColor: C.surface, borderTopColor: C.line, height: 64, paddingTop: 6 },
        sceneStyle: { backgroundColor: C.bg },
      }}>
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: icon('home') }} />
      <Tabs.Screen name="activity" options={{ title: 'Activity', tabBarIcon: icon('list') }} />
      <Tabs.Screen
        name="add"
        options={!canAdd ? { href: null } : {
          title: '',
          tabBarButton: () => (
            <View style={st.addWrap}>
              <Pressable onPress={() => open()} style={({ pressed }) => [st.add, pressed && { transform: [{ scale: 0.94 }] }]} accessibilityLabel="New entry" accessibilityRole="button">
                <Ionicons name="add" size={30} color="#fff" />
              </Pressable>
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="approvals"
        options={{
          title: 'Approvals', tabBarIcon: icon('checkmark-done-circle'), href: approvals ? undefined : null,
          tabBarBadge: me?.can.check && pending > 0 ? (pending > 99 ? '99+' : pending) : undefined,
          tabBarBadgeStyle: { backgroundColor: C.brand, fontSize: 10, fontWeight: '700' },
        }}
      />
      <Tabs.Screen name="reports" options={{ title: 'Reports', tabBarIcon: icon('pie-chart') }} />
    </Tabs>
  );
}

const st = StyleSheet.create({
  addWrap: { flex: 1, alignItems: 'center' },
  add: {
    width: 54, height: 54, borderRadius: 20, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center', marginTop: -14,
    shadowColor: C.brand, shadowOpacity: 0.35, shadowRadius: 10, shadowOffset: { width: 0, height: 6 }, elevation: 6,
  },
});
