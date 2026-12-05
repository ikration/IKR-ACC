import 'server-only';
import pg from 'pg';
import { pool } from './db';

/** Nearest Vercel function region for each AWS region Neon runs in. */
const NEAREST: Record<string, string> = {
  'us-east-1': 'iad1', 'us-east-2': 'cle1', 'us-west-2': 'pdx1', 'eu-central-1': 'fra1', 'eu-west-1': 'dub1', 'eu-west-2': 'lhr1',
  'eu-west-3': 'cdg1', 'eu-north-1': 'arn1', 'ap-south-1': 'bom1', 'ap-southeast-1': 'sin1', 'ap-southeast-2': 'syd1', 'ap-northeast-1': 'hnd1',
  'ap-northeast-2': 'icn1', 'ap-east-1': 'hkg1', 'sa-east-1': 'gru1', 'ca-central-1': 'yul1', 'af-south-1': 'cpt1', 'me-central-1': 'dxb1',
};

export type Diagnosis = {
  functionRegion: string; dbRegion: string | null; pooled: boolean; recommended: string | null; mismatch: boolean;
  instanceAgeSec: number; pingMs: number[]; newConnectionMs: number | null; problems: string[];
};

/** Measures where the time goes between this server and the database. Shows no host names or credentials. */
export async function diagnose(): Promise<Diagnosis> {
  const url = process.env.DATABASE_URL || '';
  let host = '';
  try { host = new URL(url).hostname; } catch { /* not a URL */ }
  const m = host.match(/\.([a-z]{2}-[a-z]+-\d)\.aws\.neon\.tech$/);
  const dbRegion = m ? m[1] : null;
  const functionRegion = process.env.VERCEL_REGION || (process.env.VERCEL ? 'unknown' : 'local');
  const recommended = dbRegion ? NEAREST[dbRegion] ?? null : null;
  const mismatch = !!(recommended && process.env.VERCEL_REGION && process.env.VERCEL_REGION !== recommended);
  const pooled = host.includes('-pooler');

  const pingMs: number[] = [];
  for (let i = 0; i < 5; i++) {
    const t0 = performance.now();
    await pool.query('SELECT 1');
    pingMs.push(Math.round(performance.now() - t0));
  }
  let newConnectionMs: number | null = null;
  try {
    const t0 = performance.now();
    const c = new pg.Client({ connectionString: url });
    await c.connect();
    await c.query('SELECT 1');
    newConnectionMs = Math.round(performance.now() - t0);
    await c.end();
  } catch { /* leave null */ }

  const problems: string[] = [];
  const typical = [...pingMs].sort((a, b) => a - b)[2];
  if (mismatch) problems.push(`The app runs in ${process.env.VERCEL_REGION} but the database is in ${dbRegion}. Every query crosses regions. In Vercel: Settings → Functions → Function Region → ${recommended}, then redeploy.`);
  if (typical > 40) problems.push(`One database round trip takes about ${typical} ms. A page needs 2 to 4 of them, so pages cannot be faster than about ${typical * 3} ms until the app and database are in the same region.`);
  if (dbRegion && !pooled) problems.push('DATABASE_URL is not the pooled Neon address (host with "-pooler"). Use the pooled URL for the app.');
  if (newConnectionMs != null && newConnectionMs > 300) problems.push(`Opening a new database connection takes ${newConnectionMs} ms. This is paid after the app has been idle. If the Neon compute is set to suspend when idle, the first request after a pause also waits for it to wake (Neon: Settings → Compute → scale to zero).`);
  return { functionRegion, dbRegion, pooled, recommended, mismatch, instanceAgeSec: Math.round(process.uptime()), pingMs, newConnectionMs, problems };
}
