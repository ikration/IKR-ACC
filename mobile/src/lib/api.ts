import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

/**
 * Talks to the IKR Accounts portal's JSON API (/api/mobile/*). The session token is kept in the phone's secure
 * storage (Android Keystore) and sent as a Bearer token. The server applies the same rules as the web portal:
 * sessions end after the idle timeout, and then every call answers 401 and the app shows the sign-in screen.
 */
const DEFAULT_URL: string = (Constants.expoConfig?.extra as any)?.apiUrl ?? 'https://ikracc.vercel.app';
const TOKEN = 'ikr.token';
const SERVER = 'ikr.server';

let token: string | null = null;
let server: string = DEFAULT_URL;
let onExpired: (() => void) | null = null;

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const secure = {
  get: (k: string) => (Platform.OS === 'web' ? Promise.resolve(globalThis.localStorage?.getItem(k) ?? null) : SecureStore.getItemAsync(k)),
  set: (k: string, v: string) => (Platform.OS === 'web' ? Promise.resolve(globalThis.localStorage?.setItem(k, v)) : SecureStore.setItemAsync(k, v)),
  del: (k: string) => (Platform.OS === 'web' ? Promise.resolve(globalThis.localStorage?.removeItem(k)) : SecureStore.deleteItemAsync(k)),
};

export async function loadSession() {
  [token, server] = await Promise.all([secure.get(TOKEN), secure.get(SERVER).then((s) => s || DEFAULT_URL)]);
  return { token, server };
}
export const getServer = () => server;
export const defaultServer = DEFAULT_URL;
export async function setServer(url: string) {
  server = (url.trim() || DEFAULT_URL).replace(/\/+$/, '');
  if (!/^https?:\/\//.test(server)) server = `https://${server}`;
  await secure.set(SERVER, server);
}
export async function setToken(t: string | null) {
  token = t;
  if (t) await secure.set(TOKEN, t);
  else await secure.del(TOKEN);
}
export const getToken = () => token;
export function onSessionExpired(fn: (() => void) | null) { onExpired = fn; }

type Opts = { method?: string; body?: unknown; form?: FormData; auth?: boolean };

export async function api<T = any>(path: string, opts: Opts = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  let body: any;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(opts.body); }
  let res: Response;
  try {
    res = await fetch(`${server}/api/mobile${path}`, { method: opts.method ?? (body ? 'POST' : 'GET'), headers, body });
  } catch {
    throw new ApiError(0, 'Cannot reach the server. Check your internet connection and try again.');
  }
  let data: any = null;
  try { data = await res.json(); } catch { /* not JSON */ }
  if (!res.ok) {
    if (res.status === 401 && opts.auth !== false && token) { await setToken(null); onExpired?.(); }
    throw new ApiError(res.status, data?.error || (res.status === 404 ? 'Not found. The server may need updating.' : `The server answered ${res.status}.`));
  }
  return data as T;
}

export const attachmentUrl = (id: number) => `${server}/api/attachments/${id}`;
export const authHeaders = (): Record<string, string> => (token ? { Authorization: `Bearer ${token}` } : {});

/** Builds a query string from the set values. */
export const qs = (o: Record<string, string | number | null | undefined | false>) =>
  Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '' && v !== false).map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&');

/**
 * Downloads a file from the portal with the session token (an attachment, or a report as PDF / Excel) into the
 * app's cache and opens Android's share sheet, so it can be viewed, saved to Files, or sent on WhatsApp / e-mail.
 */
export async function downloadAndShare(path: string, filename: string, mime: string) {
  const url = `${server}${path}`;
  if (Platform.OS === 'web') { globalThis.open?.(url, '_blank'); return; }
  const dir = new Directory(Paths.cache, 'downloads');
  dir.create({ idempotent: true, intermediates: true });
  const dest = new File(dir, filename.replace(/[^\w.-]+/g, '_'));
  if (dest.exists) dest.delete();
  const f = await File.downloadFileAsync(url, dest, { headers: authHeaders(), idempotent: true });
  await Sharing.shareAsync(f.uri, { mimeType: mime, dialogTitle: filename });
}
