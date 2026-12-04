import 'server-only';
import pg from 'pg';
import { attachDatabasePool } from '@vercel/functions';
import { recordQuery } from './reqlog';

// NUMERIC -> JS number (amounts are kept to 6 dp in the DB; JS doubles are fine for this scale)
pg.types.setTypeParser(1700, (v) => (v === null ? null : parseFloat(v)));
// INT8 (count(*)) -> number
pg.types.setTypeParser(20, (v) => (v === null ? null : parseInt(v, 10)));
// DATE -> 'YYYY-MM-DD' string (avoid timezone shifts)
pg.types.setTypeParser(1082, (v) => v);

const g = globalThis as unknown as { __pool?: pg.Pool };
const onVercel = !!process.env.VERCEL;
export const pool: pg.Pool =
  g.__pool ??
  new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    // serverless: keep few connections per instance and release idle ones quickly (use the pooled Neon URL)
    max: Number(process.env.PG_POOL_MAX || (onVercel ? 3 : 10)),
    // keep idle connections for 30 s: a new TLS connection to the database costs several round trips (hundreds of ms
    // when the function and the database are in different regions); attachDatabasePool closes them before the
    // instance is suspended, so they are not leaked
    idleTimeoutMillis: Number(process.env.PG_IDLE_MS || 30_000),
  });
if (!g.__pool && onVercel) attachDatabasePool(pool);
g.__pool = pool;

export type Db = pg.Pool | pg.PoolClient;

/** Queries slower than this are logged (and kept in perf_log) so the slowest ones can be found and fixed. */
export const SLOW_QUERY_MS = Number(process.env.SLOW_QUERY_MS || 1000);

export async function q<T = any>(text: string, params: unknown[] = [], db: Db = pool): Promise<T[]> {
  const t0 = performance.now();
  const r = await db.query(text, params as any[]);
  const ms = performance.now() - t0;
  recordQuery(ms);
  if (ms > SLOW_QUERY_MS) logSlow('db', text.replace(/\s+/g, ' ').trim().slice(0, 200), ms);
  return r.rows as T[];
}

/** Logs a slow request or query and stores it in perf_log (best effort, never throws). */
export function logSlow(kind: string, name: string, ms: number, detail?: string, quiet = false) {
  if (!quiet) console.warn(`[slow] ${kind} ${Math.round(ms)}ms ${name}${detail ? ` (${detail})` : ''}`);
  pool.query('INSERT INTO perf_log(kind, name, ms, detail) VALUES ($1,$2,$3,$4)', [kind, name.slice(0, 300), Math.round(ms), detail?.slice(0, 300) ?? null])
    .catch(() => {});
}

export async function q1<T = any>(text: string, params: unknown[] = [], db: Db = pool): Promise<T | null> {
  const rows = await q<T>(text, params, db);
  return rows[0] ?? null;
}

export async function tx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const r = await fn(c);
    await c.query('COMMIT');
    return r;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}
