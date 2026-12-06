import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, loadSession, onSessionExpired, setToken } from './api';
import type { Me } from './types';

type State = { ready: boolean; me: Me | null; mfaPending: boolean; pending: number };
type Ctx = State & {
  signIn: (email: string, password: string) => Promise<void>;
  verify: (code: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshMe: () => Promise<void>;
};

const AuthCtx = createContext<Ctx | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [s, setS] = useState<State>({ ready: false, me: null, mfaPending: false, pending: 0 });

  const refreshMe = useCallback(async () => {
    try {
      const r = await api<{ user: Me; pending: number }>('/me');
      setS({ ready: true, me: r.user, mfaPending: false, pending: r.pending });
    } catch {
      setS((x) => ({ ...x, ready: true, me: null }));
    }
  }, []);

  useEffect(() => {
    onSessionExpired(() => setS({ ready: true, me: null, mfaPending: false, pending: 0 }));
    loadSession().then(({ token }) => (token ? refreshMe() : setS((x) => ({ ...x, ready: true }))));
    return () => onSessionExpired(null);
  }, [refreshMe]);

  const signIn = async (email: string, password: string) => {
    const r = await api<{ token: string; mfa: boolean }>('/login', { body: { email, password }, auth: false });
    await setToken(r.token);
    if (r.mfa) setS((x) => ({ ...x, mfaPending: true }));
    else await refreshMe();
  };
  const verify = async (code: string) => {
    await api('/2fa', { body: { code } });
    await refreshMe();
  };
  const signOut = async () => {
    try { await api('/logout', { method: 'POST', auth: false }); } catch { /* signed out on the phone anyway */ }
    await setToken(null);
    setS({ ready: true, me: null, mfaPending: false, pending: 0 });
  };
  return <AuthCtx.Provider value={{ ...s, signIn, verify, signOut, refreshMe }}>{children}</AuthCtx.Provider>;
}

export function useAuth() {
  const c = useContext(AuthCtx);
  if (!c) throw new Error('useAuth outside AuthProvider');
  return c;
}
