import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native';
import { api, qs } from '@/lib/api';
import { useQuery } from '@/lib/useQuery';
import { dayLabel, fmtAmt } from '@/lib/format';
import { C, S } from '@/lib/theme';
import type { Txn, TxnPage } from '@/lib/types';
import { TxnRow } from './TxnRow';
import { Empty, Notice, SkeletonList } from './ui';

/**
 * Entries from /transactions with the given filters, grouped by day, 50 at a time and more as you scroll.
 * The first page comes through the cache, so the list shows at once on a return visit.
 */
export function TxnList({ query, header, showShares, partners, empty = 'No entries match.', footerSpace = 100 }: {
  query: Record<string, string | number | undefined>; header?: React.ReactElement; showShares?: boolean;
  partners?: { id: number; short_name: string }[]; empty?: string; footerSpace?: number;
}) {
  const base = `/transactions?${qs({ ...query, shares: showShares ? 1 : undefined })}`;
  const first = useQuery<TxnPage>(`${base}&page=1`, { staleMs: 20_000 });
  const [more, setMore] = useState<{ base: string; rows: Txn[]; page: number } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const busy = useRef(false);

  const extra = more?.base === base ? more : null;
  const rows = useMemo(() => {
    const r = [...(first.data?.rows ?? [])];
    const seen = new Set(r.map((t) => t.id));
    for (const t of extra?.rows ?? []) if (!seen.has(t.id)) { r.push(t); seen.add(t.id); }
    return r;
  }, [first.data, extra]);
  const page = extra?.page ?? 1;
  const pages = first.data?.pages ?? 1;

  const loadMore = useCallback(async () => {
    if (busy.current || !first.data || page >= pages) return;
    busy.current = true; setLoadingMore(true);
    try {
      const r = await api<TxnPage>(`${base}&page=${page + 1}`);
      setMore((m) => ({ base, page: page + 1, rows: [...(m?.base === base ? m.rows : []), ...r.rows] }));
    } catch (e: any) { setErr(e.message); } finally { busy.current = false; setLoadingMore(false); }
  }, [base, first.data, page, pages]);

  // group by day, newest first as the server sorts
  const sections = useMemo(() => {
    const out: { title: string; total: number; data: Txn[] }[] = [];
    for (const t of rows) {
      const title = dayLabel(t.txn_date);
      let sec = out[out.length - 1];
      if (!sec || sec.title !== title) { sec = { title, total: 0, data: [] }; out.push(sec); }
      sec.data.push(t);
    }
    return out;
  }, [rows]);

  const meta = first.data;
  return (
    <SectionList
      sections={sections}
      keyExtractor={(t) => String(t.id)}
      renderItem={({ item }) => <TxnRow t={item} showShares={showShares} />}
      renderSectionHeader={({ section }) => <Text style={st.day}>{section.title}</Text>}
      stickySectionHeadersEnabled
      ListHeaderComponent={
        <>
          {header}
          {(first.error || err) && <View style={{ paddingHorizontal: S.lg }}><Notice kind="err" onRetry={first.refresh}>{first.error || err}</Notice></View>}
          {meta && meta.count > 0 && (
            <View style={st.summary}>
              <Text style={st.summaryText}>
                {meta.count.toLocaleString('en-US')} entr{meta.count === 1 ? 'y' : 'ies'}
                {query.type ? <> · approved total <Text style={{ color: C.ink, fontWeight: '700' }}>{fmtAmt(meta.approvedTotal)}</Text></> : null}
              </Text>
              {showShares && partners && Object.keys(meta.shareTotals).length > 0 && (
                <Text style={st.summaryText}>{partners.map((p) => `${p.short_name} ${fmtAmt(meta.shareTotals[p.id] ?? 0)}`).join('  ·  ')}</Text>
              )}
            </View>
          )}
        </>
      }
      ListEmptyComponent={first.loading ? <SkeletonList n={8} /> : <Empty icon="search-outline" title={empty} />}
      ListFooterComponent={loadingMore ? <ActivityIndicator style={{ margin: 16 }} color={C.brand} /> : <View style={{ height: footerSpace }} />}
      onEndReached={loadMore}
      onEndReachedThreshold={0.6}
      refreshControl={<RefreshControl refreshing={first.refreshing} onRefresh={() => { setMore(null); first.refresh(); }} colors={[C.brand]} />}
      keyboardShouldPersistTaps="handled"
      initialNumToRender={14}
      windowSize={9}
    />
  );
}

const st = StyleSheet.create({
  day: { backgroundColor: C.bg, color: C.muted, fontSize: 12, fontWeight: '700', letterSpacing: 0.3, paddingHorizontal: S.lg, paddingTop: 14, paddingBottom: 6, textTransform: 'uppercase' },
  summary: { paddingHorizontal: S.lg, paddingTop: 4 },
  summaryText: { color: C.muted, fontSize: 12.5 },
});
