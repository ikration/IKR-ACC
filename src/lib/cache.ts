import 'server-only';
import { revalidateTag, unstable_cache } from 'next/cache';

/**
 * Master data (projects, clients, partners, accounts, heads, splits, settings) changes rarely, so it is read once and
 * kept in the Next.js data cache, shared by all users and requests. Admin changes call `invalidate()` so the next
 * request reads it fresh. The key includes the deployment, so a deploy (which re-runs the seed) starts clean, and an
 * hourly expiry covers changes made outside the portal (command-line imports).
 */
export const TAG = { master: 'master-data', settings: 'settings', books: 'books' } as const;

const deployment = process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_GIT_COMMIT_SHA || 'local';

export function cached<A extends unknown[], R>(fn: (...a: A) => Promise<R>, key: string, tags: string[]): (...a: A) => Promise<R> {
  const c = unstable_cache(fn, [key, deployment], { tags, revalidate: 3600 });
  // command-line scripts (seed, import, recurring) run outside Next.js and have no cache: call straight through
  return (...a: A) => (process.env.NEXT_RUNTIME ? c(...a) : fn(...a));
}

/** Marks cached master data as changed. Safe to call anywhere (it does nothing outside a Next.js request). */
export function invalidate(...tags: string[]) {
  for (const t of tags) {
    try {
      revalidateTag(t, { expire: 0 });
    } catch {
      /* not inside a request (CLI script) */
    }
  }
}

/**
 * Totals, balances and lists computed from the transactions ("the books") are cached too, per access scope, and
 * marked changed by every server action (see act() and the entry actions), so a page after a save or an approval is
 * always fresh, and a page with nothing new since the last visit needs no database work for its figures.
 */
export function booksScope<U extends { restrictProjects: boolean; projectIds: number[] }>(u: U): U {
  // only the fields the queries read: everyone with access to all projects shares one cache entry
  return { id: 0, email: '', name: '', roles: [], totpEnabled: false, mustChangePassword: false,
    restrictProjects: u.restrictProjects, projectIds: u.restrictProjects ? [...u.projectIds].sort((a, b) => a - b) : [] } as unknown as U;
}
