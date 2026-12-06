import { Tabs } from 'expo-router';
import { Image, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAuth } from '@/lib/auth';
import { C } from '@/lib/theme';

function Brand() {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Image source={require('@/assets/images/logo.png')} style={{ width: 26, height: 26 }} />
      <Text style={{ color: '#fff', fontSize: 18, fontWeight: '700' }}>IKR Accounts</Text>
    </View>
  );
}

export default function TabsLayout() {
  const { me, pending } = useAuth();
  const icon = (name: keyof typeof Ionicons.glyphMap) => ({ color, size }: { color: any; size: number }) => <Ionicons name={name} size={size} color={color} />;
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: C.side }, headerTintColor: '#fff', headerTitle: () => <Brand />,
        tabBarActiveTintColor: C.brand, tabBarInactiveTintColor: C.muted, tabBarLabelStyle: { fontSize: 11 },
        sceneStyle: { backgroundColor: C.bg },
      }}>
      <Tabs.Screen name="index" options={{ title: 'Dashboard', tabBarIcon: icon('grid-outline') }} />
      <Tabs.Screen name="transactions" options={{ title: 'Transactions', tabBarIcon: icon('swap-vertical-outline') }} />
      <Tabs.Screen
        name="approvals"
        options={{
          title: 'Approvals', tabBarIcon: icon('checkmark-circle-outline'),
          tabBarBadge: me?.can.check && pending > 0 ? (pending > 99 ? '99+' : pending) : undefined,
          tabBarBadgeStyle: { backgroundColor: C.brand },
        }}
      />
      <Tabs.Screen name="projects" options={{ title: 'Projects', tabBarIcon: icon('folder-outline') }} />
      <Tabs.Screen name="more" options={{ title: 'More', tabBarIcon: icon('person-circle-outline') }} />
    </Tabs>
  );
}
