import { useState } from 'react';
import { Image, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '@/lib/auth';
import { defaultServer, getServer, setServer } from '@/lib/api';
import { C } from '@/lib/theme';
import { Alert, Button, Card, Field, Input } from '@/components/ui';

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
    <SafeAreaView style={{ flex: 1, backgroundColor: C.side }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="height">
        <ScrollView contentContainerStyle={st.wrap} keyboardShouldPersistTaps="handled">
          <View style={st.brand}>
            <Image source={require('@/assets/images/logo.png')} style={{ width: 56, height: 56 }} />
            <Text style={st.title}>IKR Accounts</Text>
            <Text style={st.sub}>Partner portal</Text>
          </View>
          <Card style={{ padding: 20 }}>
            {error && <Alert kind="err">{error}</Alert>}
            {mfaPending ? (
              <>
                <Text style={st.h}>Two-step verification</Text>
                <Field label="6-digit code from your authenticator app" required>
                  <Input value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} autoFocus onSubmitEditing={go} />
                </Field>
                <Button title="Verify" onPress={go} busy={busy} />
                <Pressable onPress={signOut} style={{ marginTop: 14, alignItems: 'center' }}><Text style={st.link}>Back to sign in</Text></Pressable>
              </>
            ) : (
              <>
                <Text style={st.h}>Sign in</Text>
                <Field label="E-mail" required>
                  <Input value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" returnKeyType="next" />
                </Field>
                <Field label="Password" required>
                  <Input value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete="password" onSubmitEditing={go} returnKeyType="go" />
                </Field>
                {showServer && (
                  <Field label="Server" hint={`Leave as ${defaultServer} unless told otherwise.`}>
                    <Input value={server} onChangeText={setSrv} autoCapitalize="none" keyboardType="url" />
                  </Field>
                )}
                <Button title="Sign in" onPress={go} busy={busy} />
                <Text style={st.note}>Forgot your password? Use “Forgot password” on the web portal, or ask an admin for a reset link.</Text>
                <Pressable onPress={() => setShowServer((x) => !x)} style={{ marginTop: 10, alignItems: 'center' }}>
                  <Text style={[st.link, { fontSize: 12 }]}>{showServer ? 'Hide server setting' : 'Server setting'}</Text>
                </Pressable>
              </>
            )}
          </Card>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  wrap: { flexGrow: 1, justifyContent: 'center', padding: 20 },
  brand: { alignItems: 'center', marginBottom: 24 },
  title: { color: '#fff', fontSize: 26, fontWeight: '700', marginTop: 10 },
  sub: { color: C.sideInk, fontSize: 14, marginTop: 2, opacity: 0.8 },
  h: { fontSize: 20, fontWeight: '700', color: C.ink, marginBottom: 16 },
  note: { color: C.muted, fontSize: 12, marginTop: 14, textAlign: 'center' },
  link: { color: C.brand, fontWeight: '600' },
});
