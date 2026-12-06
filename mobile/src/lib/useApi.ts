import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { api } from './api';

/** Loads a GET endpoint; reloads when the screen comes back into view (after an entry is saved or approved elsewhere). */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!path);
  const [refreshing, setRefreshing] = useState(false);
  const first = useRef(true);
  const seq = useRef(0);

  const load = useCallback(async (mode: 'load' | 'refresh' | 'quiet' = 'load') => {
    if (!path) return;
    const n = ++seq.current;
    if (mode === 'load') setLoading(true);
    if (mode === 'refresh') setRefreshing(true);
    try {
      const r = await api<T>(path);
      if (n === seq.current) { setData(r); setError(null); }
    } catch (e: any) {
      if (n === seq.current) setError(e?.message ?? 'Something went wrong.');
    } finally {
      if (n === seq.current) { setLoading(false); setRefreshing(false); }
    }
  }, [path]);

  useEffect(() => { load('load'); }, [load]);
  useFocusEffect(useCallback(() => {
    if (first.current) { first.current = false; return; }
    load('quiet');
  }, [load]));

  return { data, error, loading, refreshing, reload: () => load('refresh'), reloadQuiet: () => load('quiet'), setData };
}
