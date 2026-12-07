import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import Constants from 'expo-constants';
import { useAuth } from '@/lib/auth';
import { getServer } from '@/lib/api';
import { clearStore } from '@/lib/store';
import { C, R, S, T } from '@/lib/theme';
import { Button, Card, Ionicons, IconName, Muted, Row, Section } from '@/components/ui';

const ROLE: Record<string, string> = { admin: 'Admin', checker: 'Checker', maker: 'Maker', viewer: 'Viewer' };

/** Who is signed in, what they can do, shortcuts, the web portal, and sign out. */
export default function Account() {
  const { me, signOut, refreshMe } = useAuth();
  if (!me) return null;
  const initials = me.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');
  return (
    <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={{ padding: S.lg, paddingBottom: 40 }}>
      <Card style={{ alignItems: 'center', paddingVertical: S.xl }}>
        <View style={st.avatar}><Text style={st.avatarText}>{initials}</Text></View>
        <Text style={[T.h2, { color: C.ink, marginTop: S.md }]}>{me.name}</Text>
        <Muted>{me.email}</Muted>
        <View style={{ flexDirection: 'row', gap: 6, marginTop: S.md }}>
          {me.roles.map((r) => <View key={r} style={st.role}><Text style={st.roleText}>{ROLE[r] ?? r}</Text></View>)}
        </View>
      </Card>

      <Section title="Access">
        <Card style={{ paddingVertical: S.xs }}>
          <Row label="Projects" icon="folder-outline">{me.can.company ? 'All projects' : 'Selected projects'}</Row>
          <Row label="Your entries" icon="create-outline">{me.can.autoApproves ? 'Approved when saved' : me.can.make ? 'Pending until checked' : 'Read only'}</Row>
          <Row label="Approvals" icon="checkmark-done-outline">{me.can.check ? 'You can approve' : 'No'}</Row>
        </Card>
      </Section>

      <Section title="Shortcuts">
        <Card padded={false}>
          <Link icon="folder-open-outline" label="Projects" onPress={() => router.push('/projects')} />
          <Link icon="people-outline" label="Partner settlement" onPress={() => router.push({ pathname: '/report/[name]', params: { name: 'partner-settlement' } })} />
          <Link icon="time-outline" label="Receivables & ageing" onPress={() => router.push({ pathname: '/report/[name]', params: { name: 'receivables' } })} />
          <Link icon="globe-outline" label="Open the web portal" sub="Settings, users, imports and reconciliation" onPress={() => Linking.openURL(getServer())} />
          <Link icon="refresh-outline" label="Reload all data" sub="Clears the saved copy on this phone" onPress={() => { clearStore(); refreshMe(); router.navigate('/'); }} />
        </Card>
      </Section>

      <Button title="Sign out" kind="danger" icon="log-out-outline" onPress={signOut} style={{ marginTop: S.xl }} />
      <Muted style={{ textAlign: 'center', marginTop: S.lg }}>IKR Accounts {Constants.expoConfig?.version} · {getServer().replace(/^https?:\/\//, '')}</Muted>
    </ScrollView>
  );
}

function Link({ icon, label, sub, onPress }: { icon: IconName; label: string; sub?: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [st.link, pressed && { backgroundColor: C.bg }]}>
      <View style={st.linkIcon}><Ionicons name={icon} size={19} color={C.ink2} /></View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: C.ink, fontWeight: '600', fontSize: 15 }}>{label}</Text>
        {sub ? <Muted>{sub}</Muted> : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={C.faint} />
    </Pressable>
  );
}

const st = StyleSheet.create({
  avatar: { width: 72, height: 72, borderRadius: 26, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontSize: 26, fontWeight: '800' },
  role: { backgroundColor: C.sunken, borderRadius: R.pill, paddingHorizontal: 10, paddingVertical: 4 },
  roleText: { color: C.ink2, fontSize: 12, fontWeight: '700' },
  link: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: S.lg, paddingVertical: 13 },
  linkIcon: { width: 36, height: 36, borderRadius: 12, backgroundColor: C.sunken, alignItems: 'center', justifyContent: 'center' },
});
