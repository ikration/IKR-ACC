import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useEffect } from 'react';
import { useQuery } from '@/lib/useQuery';
import { useAuth } from '@/lib/auth';
import { fmtAmt, fmtWhole, pctChange } from '@/lib/format';
import { C, R, S, T, shadow } from '@/lib/theme';
import type { Dashboard } from '@/lib/types';
import { Amount, Card, IconButton, Ionicons, IconName, Muted, Notice, Section, Skeleton, StatusPill } from '@/components/ui';
import { Columns } from '@/components/charts';
import { TxnRow } from '@/components/TxnRow';

const hello = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };

export default function Home() {
  const { data, error, loading, refreshing, refresh } = useQuery<Dashboard>('/dashboard');
  const { me, pending, refreshMe } = useAuth();
  const insets = useSafeAreaInsets();
  useEffect(() => { if (data && data.pending !== pending) refreshMe(); }, [data?.pending]); // eslint-disable-line react-hooks/exhaustive-deps
  const first = me?.name.split(/\s+/)[0] ?? '';
  const initials = (me?.name ?? '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: C.bg }}
      contentContainerStyle={{ paddingBottom: 32 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { refresh(); refreshMe(); }} colors={[C.brand]} progressViewOffset={insets.top} />}>
      {/* dark header with the company balance */}
      <View style={[st.top, { paddingTop: insets.top + S.md }]}>
        <View style={st.topRow}>
          <View style={{ flex: 1 }}>
            <Text style={st.hello}>{hello()}{first ? `, ${first}` : ''}</Text>
            <Text style={st.helloSub}>All figures in AED · approved entries</Text>
          </View>
          <IconButton icon="folder-open-outline" label="Projects" onPress={() => router.push('/projects')} color="#fff" bg="rgba(255,255,255,0.1)" />
          <Pressable onPress={() => router.push('/account')} style={st.avatar} accessibilityLabel="Account">
            <Text style={st.avatarText}>{initials}</Text>
          </Pressable>
        </View>
        {loading ? (
          <View style={{ gap: 10, marginTop: S.xl }}><Skeleton w={120} h={12} style={st.skDark} /><Skeleton w={220} h={36} style={st.skDark} /></View>
        ) : data?.company ? (
          <>
            <Text style={st.heroLabel}>Cash & bank balance</Text>
            <Text style={st.heroValue} adjustsFontSizeToFit numberOfLines={1}>{fmtAmt(data.company.total)}</Text>
            <View style={st.accts}>
              {data.company.accounts.map((a) => (
                <View key={a.id} style={st.acct}>
                  <Ionicons name={a.kind === 'cash' ? 'cash-outline' : 'business-outline'} size={14} color={C.nightMuted} />
                  <Text style={st.acctText}>{a.name}</Text>
                  <Text style={[st.acctText, { color: '#fff', fontWeight: '700' }]}>{fmtAmt(a.balance)}</Text>
                </View>
              ))}
            </View>
          </>
        ) : data ? (
          <>
            <Text style={st.heroLabel}>Receivables outstanding</Text>
            <Text style={st.heroValue}>{fmtAmt(data.receivables.outstanding)}</Text>
            <Text style={st.acctText}>You see selected projects only, so company balances are hidden.</Text>
          </>
        ) : null}
      </View>

      <View style={{ paddingHorizontal: S.lg, marginTop: -28 }}>
        {me?.mustChangePassword && <Notice kind="warn">Please change your temporary password on the web portal (Profile).</Notice>}
        {error && !data && <Notice kind="err" onRetry={refresh}>{error}</Notice>}

        {/* this month at a glance */}
        <Card>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: S.md }}>
            <Text style={[T.h3, { color: C.ink }]}>This month</Text>
            <Pressable onPress={() => router.push({ pathname: '/report/[name]', params: { name: 'profit-loss', period: 'this-month' } })} hitSlop={8}>
              <Text style={st.link}>P&L ›</Text>
            </Pressable>
          </View>
          {loading || !data?.month ? (
            <View style={{ flexDirection: 'row', gap: S.md }}>{[0, 1, 2].map((i) => <View key={i} style={{ flex: 1, gap: 6 }}><Skeleton w="60%" h={10} /><Skeleton w="90%" h={20} /></View>)}</View>
          ) : (
            <View style={{ flexDirection: 'row' }}>
              <Kpi label="Income" v={data.month.sales} prev={data.month.prevSales} good="up" />
              <Kpi label="Costs" v={data.month.costs} prev={data.month.prevCosts} good="down" />
              <Kpi label="Net profit" v={data.month.net} prev={data.month.prevNet} good="up" />
            </View>
          )}
        </Card>

        {/* needs attention */}
        {data && (data.pending > 0 || data.receivables.outstanding > 0.004) && (
          <View style={{ flexDirection: 'row', gap: S.md, marginTop: S.md }}>
            {data.pending > 0 && (me?.can.check || me?.can.make) && (
              <Tile icon="checkmark-done-circle" color={C.warn} bg={C.warnSoft} label="Waiting approval" value={String(data.pending)} onPress={() => router.navigate('/approvals')} />
            )}
            {data.receivables.outstanding > 0.004 && (
              <Tile icon="time" color={C.info} bg={C.infoSoft} label={`To collect · ${data.receivables.owing} client${data.receivables.owing === 1 ? '' : 's'}`} value={fmtWhole(data.receivables.outstanding)}
                onPress={() => router.push({ pathname: '/report/[name]', params: { name: 'receivables' } })} />
            )}
          </View>
        )}

        {/* 6-month trend */}
        <Section title="Last 6 months" action="Monthly trend" onAction={() => router.push({ pathname: '/report/[name]', params: { name: 'monthly-summary', period: 'last-12' } })}>
          <Card>
            {data?.trend ? (
              <Columns height={130} chart={{
                title: 'Income vs costs', kind: 'bar', labels: data.trend.map((m) => m.label.slice(0, 3)),
                series: [{ name: 'Income', values: data.trend.map((m) => m.sales) }, { name: 'Costs', values: data.trend.map((m) => m.costs) }],
              }} />
            ) : <Skeleton h={150} />}
          </Card>
        </Section>

        {/* partners */}
        {!!data?.partners.length && (
          <Section title="Partner balances" action="Settlement" onAction={() => router.push({ pathname: '/report/[name]', params: { name: 'partner-settlement' } })}>
            <View style={{ flexDirection: 'row', gap: S.md }}>
              {data.partners.map((p) => (
                <Card key={p.id} style={{ flex: 1 }}>
                  <Muted lines={1}>{p.name}</Muted>
                  <Amount v={p.balance} strong style={{ fontSize: 19, marginTop: 4 }} />
                  <Text style={st.small}>to pay · withdrawn {fmtWhole(p.withdrawn)}</Text>
                  {p.undistributed > 0.004 && <Text style={[st.small, { color: C.warn }]}>{fmtWhole(p.undistributed)} undistributed</Text>}
                </Card>
              ))}
            </View>
          </Section>
        )}

        {/* projects */}
        <Section title="Projects" action="See all" onAction={() => router.push('/projects')}>
          <Card padded={false}>
            {loading && <View style={{ padding: S.lg, gap: 12 }}><Skeleton /><Skeleton w="70%" /><Skeleton w="80%" /></View>}
            {data?.projects.filter((p) => p.status === 'active').slice(0, 4).map((p, i) => {
              const margin = p.sales ? (p.net / p.sales) * 100 : null;
              return (
                <Pressable key={p.id} onPress={() => router.push(`/project/${p.id}`)} style={({ pressed }) => [st.proj, i > 0 && st.sep, pressed && { backgroundColor: C.bg }]}>
                  <View style={st.projIcon}><Text style={st.projIconText}>{p.name.slice(0, 1)}</Text></View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={st.projName} numberOfLines={1}>{p.name}</Text>
                    <Text style={st.small} numberOfLines={1}>{p.client ?? 'No client'}{p.outstanding > 0.004 ? ` · ${fmtWhole(p.outstanding)} to collect` : ''}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Amount v={p.net} strong />
                    <Text style={st.small}>{margin == null ? 'net profit' : `${margin.toFixed(0)}% margin`}</Text>
                  </View>
                  {p.pending > 0 && <View style={st.pendDot} />}
                </Pressable>
              );
            })}
          </Card>
        </Section>

        {/* latest entries */}
        {!!data?.recent?.length && (
          <Section title="Recent activity" action="See all" onAction={() => router.navigate('/activity')}>
            <Card padded={false} style={{ overflow: 'hidden', paddingVertical: 4 }}>
              {data.recent.slice(0, 5).map((t) => <TxnRow key={t.id} t={t} />)}
            </Card>
          </Section>
        )}
      </View>
    </ScrollView>
  );
}

/** A figure with its change against last month; green when the change is good (more income, fewer costs). */
function Kpi({ label, v, prev, good }: { label: string; v: number; prev: number; good: 'up' | 'down' }) {
  const ch = pctChange(v, prev);
  const up = ch != null && ch > 0;
  const ok = ch == null || Math.abs(ch) < 0.5 ? null : (up === (good === 'up'));
  return (
    <View style={{ flex: 1 }}>
      <Text style={st.kLabel}>{label}</Text>
      <Text style={[st.kValue, v < -0.004 && { color: C.bad }]} adjustsFontSizeToFit numberOfLines={1}>{fmtWhole(v)}</Text>
      {ch != null ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
          <Ionicons name={up ? 'arrow-up' : 'arrow-down'} size={12} color={ok == null ? C.muted : ok ? C.good : C.bad} />
          <Text style={[st.kDelta, { color: ok == null ? C.muted : ok ? C.good : C.bad }]}>{Math.abs(ch).toFixed(0)}%</Text>
        </View>
      ) : <Text style={[st.kDelta, { color: C.faint }]}>vs same days last month</Text>}
    </View>
  );
}

function Tile({ icon, color, bg, label, value, onPress }: { icon: IconName; color: string; bg: string; label: string; value: string; onPress: () => void }) {
  return (
    <Card onPress={onPress} style={{ flex: 1 }}>
      <View style={[st.tileIcon, { backgroundColor: bg }]}><Ionicons name={icon} size={20} color={color} /></View>
      <Text style={st.tileValue}>{value}</Text>
      <Text style={st.small} numberOfLines={1}>{label}</Text>
    </Card>
  );
}

const st = StyleSheet.create({
  top: { backgroundColor: C.night, paddingHorizontal: S.lg, paddingBottom: 48, borderBottomLeftRadius: 28, borderBottomRightRadius: 28 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  hello: { color: '#fff', fontSize: 18, fontWeight: '700' },
  helloSub: { color: C.nightMuted, fontSize: 12, marginTop: 2 },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontWeight: '800' },
  heroLabel: { color: C.nightMuted, fontSize: 13, marginTop: S.xl, fontWeight: '600' },
  heroValue: { ...T.display, color: '#fff', fontSize: 38, marginTop: 4, fontVariant: ['tabular-nums'] },
  accts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: S.md },
  acct: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: R.pill, paddingHorizontal: 10, paddingVertical: 6 },
  acctText: { color: C.nightMuted, fontSize: 12.5 },
  skDark: { backgroundColor: 'rgba(255,255,255,0.15)' },
  link: { color: C.brand, fontWeight: '700', fontSize: 13 },
  kLabel: { color: C.muted, fontSize: 12, fontWeight: '600' },
  kValue: { color: C.ink, fontSize: 20, fontWeight: '800', marginVertical: 3, fontVariant: ['tabular-nums'] },
  kDelta: { fontSize: 12, fontWeight: '700' },
  tileIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  tileValue: { color: C.ink, fontSize: 20, fontWeight: '800', fontVariant: ['tabular-nums'] },
  small: { color: C.muted, fontSize: 12, marginTop: 2 },
  proj: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: S.lg },
  sep: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  projIcon: { width: 40, height: 40, borderRadius: 14, backgroundColor: C.brandSoft, alignItems: 'center', justifyContent: 'center' },
  projIconText: { color: C.brand, fontWeight: '800', fontSize: 16 },
  projName: { color: C.ink, fontSize: 15, fontWeight: '700' },
  pendDot: { position: 'absolute', left: 46, top: 14, width: 9, height: 9, borderRadius: 5, backgroundColor: C.warn, borderWidth: 2, borderColor: '#fff' },
});
