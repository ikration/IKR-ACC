import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { api } from '@/lib/api';
import { fmtAmt } from '@/lib/format';
import { C } from '@/lib/theme';
import type { Txn, TxnPage } from '@/lib/types';
import { TxnItem } from './TxnItem';
import { ErrorBox, Muted } from './ui';

/** Entries from /transactions with the given filters, 50 at a time, loading more as you scroll. */
export function TxnList({ query, header, showShares, partners, empty = 'No entries match.' }: {
  query: Record<string, string | number | undefined>; header?: React.ReactElement; showShares?: boolean;
  partners?: { id: number; short_name: string }[]; empty?: string;
}) {
  const qs = Object.entries(query).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&');
  const [rows, setRows] = useState<Txn[]>([]);
  const [meta, setMeta] = useState<Omit<TxnPage, 'rows'> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [more, setMore] = useState(false);
  const seq = useRef(0);
  const first = useRef(true);

  const load = useCallback(async (mode: 'load' | 'refresh' | 'quiet') => {
    const n = ++seq.current;
    if (mode === 'load') setLoading(true);
    if (mode === 'refresh') setRefreshing(true);
    try {
      const r = await api<TxnPage>(`/transactions?${qs}${showShares ? '&shares=1' : ''}&page=1`);
      if (n !== seq.current) return;
      setRows(r.rows);
      const { rows: _, ...m } = r;
      setMeta(m);
      setError(null);
    } catch (e: any) {
      if (n === seq.current) setError(e.message);
    } finally {
      if (n === seq.current) { setLoading(false); setRefreshing(false); }
    }
  }, [qs, showShares]);

  useEffect(() => { load('load'); }, [load]);
  useFocusEffect(useCallback(() => { if (first.current) { first.current = false; return; } load('quiet'); }, [load]));

  const loadMore = async () => {
    if (!meta || more || meta.page >= meta.pages) return;
    setMore(true);
    const n = seq.current;
    try {
      const r = await api<TxnPage>(`/transactions?${qs}${showShares ? '&shares=1' : ''}&page=${meta.page + 1}`);
      if (n !== seq.current) return;
      setRows((x) => [...x, ...r.rows.filter((t) => !x.some((y) => y.id === t.id))]);
      const { rows: _, ...m } = r;
      setMeta(m);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setMore(false);
    }
  };

  const summary = meta && (
    <View style={{ paddingHorizontal: 16, paddingVertical: 8, backgroundColor: C.bg }}>
      <Text style={{ color: C.muted, fontSize: 13 }}>
        {meta.count.toLocaleString('en-US')} entr{meta.count === 1 ? 'y' : 'ies'} · approved total <Text style={{ color: C.ink, fontWeight: '700' }}>AED {fmtAmt(meta.approvedTotal)}</Text>
      </Text>
      {showShares && partners && Object.keys(meta.shareTotals).length > 0 && (
        <Text style={{ color: C.muted, fontSize: 13 }}>{partners.map((p) => `${p.short_name} ${fmtAmt(meta.shareTotals[p.id] ?? 0)}`).join('  ·  ')}</Text>
      )}
    </View>
  );

  return (
    <FlatList
      data={rows}
      keyExtractor={(t) => String(t.id)}
      renderItem={({ item }) => <TxnItem t={item} showShares={showShares} />}
      ListHeaderComponent={<>{header}{error && <View style={{ padding: 16, paddingBottom: 0 }}><ErrorBox message={error} onRetry={() => load('load')} /></View>}{summary}</>}
      ListEmptyComponent={loading ? <ActivityIndicator style={{ marginTop: 40 }} color={C.brand} size="large" /> : <Muted style={{ padding: 24, textAlign: 'center' }}>{empty}</Muted>}
      ListFooterComponent={more ? <ActivityIndicator style={{ margin: 16 }} color={C.brand} /> : <View style={{ height: 90 }} />}
      onEndReached={loadMore}
      onEndReachedThreshold={0.5}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load('refresh')} colors={[C.brand]} />}
      keyboardShouldPersistTaps="handled"
    />
  );
}
