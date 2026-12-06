import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, loadSession, onSessionExpired, setToken } from './api';
import { clearStore, fetchQuery, loadStore, peek, put } from './store';
import type { Me } from './types';

type State = { ready: boolean; me: Me | null; mfaPending: boolean; pending: number };
type Ctx = State & {
  signIn: (email: string, password: string) => Promise<void>;
  verify: (code: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshMe: () => Promise<void>;
};

const AuthCtx = createContext<Ctx | null>(null);
type MeRes = { user: Me; pending: number };

/** Warms the cache with what the first screens need, so they open with data instead of a spinner. */
const prefetch = () => { for (const p of ['/dashboard', '/lookups', '/approvals', '/reports']) fetchQuery(p).catch(() => {}); };

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [s, setS] = useState<State>({ ready: false, me: null, mfaPending: false, pending: 0 });

  const refreshMe = useCallback(async () => {
    try {
      const r = await api<MeRes>('/me');
      put('/me', r);
      setS({ ready: true, me: r.user, mfaPending: false, pending: r.pending });
    } catch (e: any) {
      // offline with a saved session: keep the cached user; a 401 has already signed out (onSessionExpired)
      setS((x) => ({ ...x, ready: true, me: e?.status === 0 ? x.me : null }));
    }
  }, []);

  useEffect(() => {
    onSessionExpired(() => { clearStore(); setS({ ready: true, me: null, mfaPending: false, pending: 0 }); });
    (async () => {
      const [{ token }] = await Promise.all([loadSession(), loadStore()]);
      if (!token) { setS((x) => ({ ...x, ready: true })); return; }
      // start at once with the user saved last time, and check the session in the background
      const cached = peek<MeRes>('/me')?.data;
      if (cached) setS({ ready: true, me: cached.user, mfaPending: false, pending: cached.pending });
      prefetch();
      await refreshMe();
    })();
    return () => onSessionExpired(null);
  }, [refreshMe]);

  const signIn = async (email: string, password: string) => {
    const r = await api<{ token: string; mfa: boolean }>('/login', { body: { email, password }, auth: false });
    clearStore();
    await setToken(r.token);
    if (r.mfa) setS((x) => ({ ...x, mfaPending: true }));
    else { prefetch(); await refreshMe(); }
  };
  const verify = async (code: string) => {
    await api('/2fa', { body: { code } });
    prefetch();
    await refreshMe();
  };
  const signOut = async () => {
    try { await api('/logout', { method: 'POST', auth: false }); } catch { /* signed out on the phone anyway */ }
    await setToken(null);
    clearStore();
    setS({ ready: true, me: null, mfaPending: false, pending: 0 });
  };
  return <AuthCtx.Provider value={{ ...s, signIn, verify, signOut, refreshMe }}>{children}</AuthCtx.Provider>;
}

export function useAuth() {
  const c = useContext(AuthCtx);
  if (!c) throw new Error('useAuth outside AuthProvider');
  return c;
}
