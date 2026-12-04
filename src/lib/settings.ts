import 'server-only';
import { q, q1, Db, pool } from './db';
import { cached, invalidate, TAG } from './cache';

export const DEFAULT_SETTINGS = {
  company_name: 'IKR Software Services',
  base_currency: 'AED',
  exchange_rates: { AED: 1, USD: 3.6725, INR: 0.0436, EUR: 3.98, GBP: 4.65, SAR: 0.9793 } as Record<string, number>,
  session_idle_minutes: 30,
  session_max_hours: 12,
  lockout_threshold: 5,
  lockout_minutes: 15,
  methods: ['Enbd CC', 'Mashreq CC', 'RAK', 'Transfer', 'Cash', 'Bank'],
};
export type Settings = typeof DEFAULT_SETTINGS;

async function readSettings(db: Db = pool): Promise<Settings> {
  const rows = await q<{ key: string; value: any }>('SELECT key, value FROM settings', [], db);
  const s: any = { ...DEFAULT_SETTINGS };
  for (const r of rows) s[r.key] = r.value;
  return s;
}

const cachedSettings = cached(() => readSettings(), 'settings', [TAG.settings]);

/** Settings are read on every request (session timeouts), so they come from the cache unless a transaction client is given. */
export async function getSettings(db?: Db): Promise<Settings> {
  return db ? readSettings(db) : cachedSettings();
}

export async function setSetting(key: string, value: unknown, db: Db = pool) {
  await q(
    'INSERT INTO settings(key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value',
    [key, JSON.stringify(value)],
    db,
  );
  invalidate(TAG.settings);
}

export async function getSetting<K extends keyof Settings>(key: K): Promise<Settings[K]> {
  const r = await q1<{ value: any }>('SELECT value FROM settings WHERE key=$1', [key]);
  return (r?.value ?? DEFAULT_SETTINGS[key]) as Settings[K];
}
