import 'server-only';
import pg from 'pg';

// NUMERIC -> JS number (amounts are kept to 6 dp in the DB; JS doubles are fine for this scale)
pg.types.setTypeParser(1700, (v) => (v === null ? null : parseFloat(v)));
// INT8 (count(*)) -> number
pg.types.setTypeParser(20, (v) => (v === null ? null : parseInt(v, 10)));
// DATE -> 'YYYY-MM-DD' string (avoid timezone shifts)
pg.types.setTypeParser(1082, (v) => v);

const g = globalThis as unknown as { __pool?: pg.Pool };
export const pool: pg.Pool =
  g.__pool ?? new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 10 });
g.__pool = pool;

export type Db = pg.Pool | pg.PoolClient;

export async function q<T = any>(text: string, params: unknown[] = [], db: Db = pool): Promise<T[]> {
  const r = await db.query(text, params as any[]);
  return r.rows as T[];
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
