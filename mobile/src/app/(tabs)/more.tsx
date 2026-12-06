import { Linking, ScrollView, Text } from 'react-native';
import Constants from 'expo-constants';
import { useAuth } from '@/lib/auth';
import { getServer } from '@/lib/api';
import { C } from '@/lib/theme';
import { Button, Card, H2, Muted, Row } from '@/components/ui';

const ROLE: Record<string, string> = { admin: 'Admin', checker: 'Checker', maker: 'Maker', viewer: 'Viewer' };

export default function More() {
  const { me, signOut } = useAuth();
  if (!me) return null;
  return (
    <ScrollView contentContainerStyle={{ padding: 16 }}>
      <Card>
        <Text style={{ fontSize: 20, fontWeight: '700', color: C.ink }}>{me.name}</Text>
        <Muted>{me.email}</Muted>
        <Row label="Roles">{me.roles.map((r) => ROLE[r] ?? r).join(', ') || '—'}</Row>
        <Row label="Access">{me.can.company ? 'All projects' : 'Selected projects'}</Row>
        <Row label="Your entries">{me.can.autoApproves ? 'Approved when saved' : me.can.make ? 'Pending until checked' : 'Read only'}</Row>
      </Card>
      <H2>Web portal</H2>
      <Card>
        <Muted style={{ marginBottom: 12 }}>Reports, bank reconciliation, clients, settings, imports and user management are on the web portal.</Muted>
        <Button title="Open the web portal" kind="secondary" icon="open-outline" onPress={() => Linking.openURL(getServer())} />
      </Card>
      <Button title="Sign out" kind="danger" icon="log-out-outline" onPress={signOut} style={{ marginTop: 8 }} />
      <Muted style={{ textAlign: 'center', marginTop: 16 }}>IKR Accounts {Constants.expoConfig?.version} · {getServer().replace(/^https?:\/\//, '')}</Muted>
    </ScrollView>
  );
}
