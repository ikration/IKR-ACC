import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useFocusEffect } from 'expo-router';
import { fetchQuery, peek, subscribe } from './store';

/**
 * Data for a screen from a GET path, through the cache (lib/store): shows the last answer at once and refreshes
 * it in the background when it is older than `staleMs`, when the screen comes back into view, or after a change.
 * `loading` is true only when there is nothing to show yet, so screens draw skeletons only on a first visit.
 */
export function useQuery<T>(path: string | null, { staleMs = 30_000 }: { staleMs?: number } = {}) {
  const key = path ?? '';
  const entry = useSyncExternalStore(
    useCallback((cb) => (path ? subscribe(key, cb) : () => {}), [key, path]),
    () => (path ? peek<T>(key) : undefined),
  );
  const [error, setError] = useState<string | null>(null);
  const [fetching, setFetching] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const seq = useRef(0);

  const load = useCallback(async (mode: 'auto' | 'pull' = 'auto') => {
    if (!path) return;
    const n = ++seq.current;
    if (mode === 'pull') setRefreshing(true);
    setFetching(true);
    try {
      await fetchQuery<T>(path);
      if (n === seq.current) setError(null);
    } catch (e: any) {
      if (n === seq.current) setError(e?.message ?? 'Something went wrong.');
    } finally {
      if (n === seq.current) { setFetching(false); setRefreshing(false); }
    }
  }, [path]);

  const stale = !entry || Date.now() - entry.at > staleMs;
  // first load, a new path, or the cache was marked stale by a change
  useEffect(() => { if (stale) load(); }, [path, entry?.at === 0]); // eslint-disable-line react-hooks/exhaustive-deps
  useFocusEffect(useCallback(() => {
    const e = path ? peek(path) : undefined;
    if (!e || Date.now() - e.at > staleMs) load();
  }, [path, staleMs, load]));

  return {
    data: (entry?.data ?? null) as T | null,
    error,
    loading: !entry && (fetching || !error),
    refreshing,
    fetching,
    refresh: () => load('pull'),
  };
}
