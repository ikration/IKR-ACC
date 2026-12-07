import { useEffect } from 'react';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '@/lib/auth';
import { QuickAddProvider } from '@/components/QuickAdd';
import { C } from '@/lib/theme';

SplashScreen.preventAutoHideAsync();

/** Light headers with dark text over the grey app background: the stack screens' look. */
export const stackOptions = {
  headerStyle: { backgroundColor: C.bg },
  headerTintColor: C.ink,
  headerTitleStyle: { fontWeight: '700' as const, fontSize: 17 },
  headerShadowVisible: false,
  contentStyle: { backgroundColor: C.bg },
  animation: 'slide_from_right' as const,
};

function Root() {
  const { ready, me } = useAuth();
  useEffect(() => { if (ready) SplashScreen.hideAsync(); }, [ready]);
  if (!ready) return null;
  return (
    <QuickAddProvider>
      <Stack screenOptions={stackOptions}>
        <Stack.Protected guard={!!me}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="entry/[id]" options={{ title: 'Entry' }} />
          <Stack.Screen name="entry/new" options={{ title: 'New entry', animation: 'slide_from_bottom' }} />
          <Stack.Screen name="project/[id]" options={{ title: 'Project' }} />
          <Stack.Screen name="projects" options={{ title: 'Projects' }} />
          <Stack.Screen name="report/[name]" options={{ title: 'Report' }} />
          <Stack.Screen name="account" options={{ title: 'Account' }} />
        </Stack.Protected>
        <Stack.Protected guard={!me}>
          <Stack.Screen name="login" options={{ headerShown: false }} />
        </Stack.Protected>
      </Stack>
    </QuickAddProvider>
  );
}

export default function Layout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <StatusBar style="dark" />
        <Root />
      </AuthProvider>
    </SafeAreaProvider>
  );
}
