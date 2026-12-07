import { useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useAuth } from '@/lib/auth';
import { defaultServer, getServer, setServer } from '@/lib/api';
import { C, R, S, T } from '@/lib/theme';
import { Button, Field, Input, Notice } from '@/components/ui';

export default function Login() {
  const { signIn, verify, mfaPending, signOut } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showServer, setShowServer] = useState(false);
  const [server, setSrv] = useState(getServer());

  const go = async () => {
    setError(null);
    if (!mfaPending && (!email.trim() || !password)) { setError('Enter your e-mail and password.'); return; }
    setBusy(true);
    try {
      if (showServer) await setServer(server);
      if (mfaPending) await verify(code.trim());
      else await signIn(email.trim(), password);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.night }}>
      <StatusBar style="light" />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView contentContainerStyle={st.wrap} keyboardShouldPersistTaps="handled">
          <View style={st.glow} />
          <View style={st.brand}>
            <View style={st.logoBox}><Image source={require('@/assets/images/logo.png')} style={{ width: 44, height: 44 }} /></View>
            <Text style={st.title}>IKR Accounts</Text>
            <Text style={st.sub}>Partner accounts, approvals and reports</Text>
          </View>
          <View style={st.card}>
            {error && <Notice kind="err">{error}</Notice>}
            {mfaPending ? (
              <>
                <Text style={st.h}>Two-step verification</Text>
                <Field label="6-digit code from your authenticator app" required>
                  <Input value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} autoFocus onSubmitEditing={go} icon="keypad-outline" />
                </Field>
                <Button title="Verify" onPress={go} busy={busy} size="lg" />
                <Pressable onPress={signOut} style={{ marginTop: S.lg, alignItems: 'center' }}><Text style={st.link}>Back to sign in</Text></Pressable>
              </>
            ) : (
              <>
                <Text style={st.h}>Welcome back</Text>
                <Field label="E-mail">
                  <Input value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" returnKeyType="next" icon="mail-outline" placeholder="you@company.com" />
                </Field>
                <Field label="Password">
                  <Input value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete="password" onSubmitEditing={go} returnKeyType="go" icon="lock-closed-outline" placeholder="Password" />
                </Field>
                {showServer && (
                  <Field label="Server" hint={`Leave as ${defaultServer} unless told otherwise.`}>
                    <Input value={server} onChangeText={setSrv} autoCapitalize="none" keyboardType="url" icon="server-outline" />
                  </Field>
                )}
                <Button title="Sign in" onPress={go} busy={busy} size="lg" />
                <Text style={st.note}>Forgot your password? Use “Forgot password” on the web portal, or ask an admin for a reset link.</Text>
                <Pressable onPress={() => setShowServer((x) => !x)} style={{ marginTop: S.md, alignItems: 'center' }}>
                  <Text style={[st.link, { fontSize: 12, color: C.muted }]}>{showServer ? 'Hide server setting' : 'Server setting'}</Text>
                </Pressable>
              </>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  wrap: { flexGrow: 1, justifyContent: 'center', padding: S.xl },
  glow: { position: 'absolute', top: -120, right: -120, width: 320, height: 320, borderRadius: 160, backgroundColor: C.brand, opacity: 0.18 },
  brand: { alignItems: 'center', marginBottom: S.xxl },
  logoBox: { width: 72, height: 72, borderRadius: 24, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  title: { color: '#fff', fontSize: 28, fontWeight: '800', marginTop: S.md, letterSpacing: -0.4 },
  sub: { color: C.nightMuted, fontSize: 14, marginTop: 4 },
  card: { backgroundColor: C.surface, borderRadius: R.xl, padding: S.xl },
  h: { ...T.h1, color: C.ink, marginBottom: S.lg },
  note: { color: C.muted, fontSize: 12, marginTop: S.lg, textAlign: 'center', lineHeight: 17 },
  link: { color: C.brand, fontWeight: '700' },
});
