import 'server-only';
import { AsyncLocalStorage } from 'node:async_hooks';
import crypto from 'node:crypto';
import { headers } from 'next/headers';

/**
 * Request performance log. `timed()` wraps a server action or API route: it gives the request an ID, counts the
 * database time spent inside it (see q() in lib/db), and writes one line per request:
 *   [req] {"rid":"…","method":"POST","path":"/approvals","status":200,"ms":182,"db_ms":64,"db_queries":5}
 * Requests over 1 second are flagged ("slow":true) and kept in perf_log for Admin → Performance.
 * Nothing from the request body is logged (no passwords, tokens or amounts).
 */
type Ctx = { rid: string; dbMs: number; dbN: number };
const als = new AsyncLocalStorage<Ctx>();

export function recordQuery(ms: number) {
  const c = als.getStore();
  if (c) { c.dbMs += ms; c.dbN += 1; }
}

async function requestId(): Promise<string> {
  try {
    const h = await headers();
    return (h.get('x-request-id') || h.get('x-vercel-id') || '').slice(0, 80) || crypto.randomUUID();
  } catch {
    return crypto.randomUUID();
  }
}

export async function timed<T>(method: string, path: string, fn: () => Promise<T>, statusOf?: (r: T) => number): Promise<T> {
  const ctx: Ctx = { rid: await requestId(), dbMs: 0, dbN: 0 };
  const t0 = performance.now();
  let status = 200;
  try {
    const r = await als.run(ctx, fn);
    if (statusOf) status = statusOf(r);
    return r;
  } catch (e: any) {
    // Next.js redirects are thrown; they are a normal end of a server action
    const digest = String(e?.digest ?? '');
    status = digest.startsWith('NEXT_REDIRECT') ? 303 : digest.startsWith('NEXT_HTTP_ERROR_FALLBACK') ? 404 : 500;
    throw e;
  } finally {
    const ms = Math.round(performance.now() - t0);
    const slow = ms > 1000;
    const line = { rid: ctx.rid, method, path, status, ms, db_ms: Math.round(ctx.dbMs), db_queries: ctx.dbN, ...(slow ? { slow: true } : {}) };
    (slow ? console.warn : console.log)('[req]', JSON.stringify(line));
    if (slow) {
      // imported lazily to avoid a cycle (db imports this module)
      void import('./db').then(({ logSlow }) => logSlow(method === 'GET' ? 'api' : 'action', path, ms, `status ${status} · db ${line.db_ms}ms/${ctx.dbN} queries · ${ctx.rid}`, true));
    }
  }
}
