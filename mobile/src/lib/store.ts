import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import { api } from './api';

/**
 * A small stale-while-revalidate cache for GET requests, so screens open instantly:
 * - what was last loaded is shown at once (also after the app restarts: the cache is saved on the phone),
 *   then refreshed in the background when it is older than the screen allows;
 * - two screens asking for the same thing share one request;
 * - after a save, approval or delete, `invalidate()` marks the books stale and open screens reload quietly.
 * The cache is cleared on sign-out.
 */
type Entry = { data: unknown; at: number };
const mem = new Map<string, Entry>();
const subs = new Map<string, Set<() => void>>();
const inflight = new Map<string, Promise<unknown>>();
const MAX = 60;
const KEY = 'ikr-cache-v1';

let file: File | null = null;
try { if (Platform.OS !== 'web') file = new File(Paths.document, `${KEY}.json`); } catch { file = null; }

export async function loadStore() {
  try {
    let text: string | null = null;
    if (Platform.OS === 'web') text = globalThis.localStorage?.getItem(KEY) ?? null;
    else if (file?.exists) text = await file.text();
    if (!text) return;
    const obj = JSON.parse(text) as Record<string, Entry>;
    for (const [k, v] of Object.entries(obj)) if (!mem.has(k)) mem.set(k, v);
  } catch { /* a damaged cache is ignored */ }
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
function save() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const keep = [...mem.entries()].sort((a, b) => b[1].at - a[1].at).slice(0, MAX);
    const text = JSON.stringify(Object.fromEntries(keep));
    try {
      if (Platform.OS === 'web') globalThis.localStorage?.setItem(KEY, text);
      else file?.write(text);
    } catch { /* storage full or unavailable: the cache simply stays in memory */ }
  }, 800);
}

const notify = (key: string) => subs.get(key)?.forEach((f) => f());

export function subscribe(key: string, fn: () => void) {
  if (!subs.has(key)) subs.set(key, new Set());
  subs.get(key)!.add(fn);
  return () => { subs.get(key)?.delete(fn); };
}

export const peek = <T,>(key: string) => mem.get(key) as { data: T; at: number } | undefined;

export function put(key: string, data: unknown) {
  mem.set(key, { data, at: Date.now() });
  notify(key);
  save();
}

/** Loads a GET path through the cache; concurrent calls share one request. */
export function fetchQuery<T>(path: string): Promise<T> {
  const running = inflight.get(path);
  if (running) return running as Promise<T>;
  const p = api<T>(path)
    .then((data) => { put(path, data); return data; })
    .finally(() => inflight.delete(path));
  inflight.set(path, p);
  return p;
}

/** Marks cached answers stale (all of them, or those whose path starts with one of the prefixes) and tells open screens. */
export function invalidate(...prefixes: string[]) {
  for (const [k, v] of mem) {
    if (prefixes.length && !prefixes.some((p) => k.startsWith(p))) continue;
    mem.set(k, { ...v, at: 0 }); // a new object, so subscribed screens see the change
    notify(k);
  }
}

/** After any change to the books: everything except the lookups (projects, heads, partners...) is stale. */
export const booksChanged = () => {
  for (const [k, v] of mem) if (k.startsWith('/') && !k.startsWith('/lookups')) { mem.set(k, { ...v, at: 0 }); notify(k); }
};

export function clearStore() {
  mem.clear();
  try {
    if (Platform.OS === 'web') globalThis.localStorage?.removeItem(KEY);
    else if (file?.exists) file.delete();
  } catch { /* nothing to clear */ }
}

/** Small key/value preferences kept with the cache (e.g. the last project used for each entry type). */
export const getPref = <T,>(k: string, d: T): T => (peek<T>(`pref:${k}`)?.data ?? d);
export const setPref = (k: string, v: unknown) => put(`pref:${k}`, v);
