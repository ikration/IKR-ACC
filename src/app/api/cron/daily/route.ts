import { timed } from '@/lib/reqlog';
import { runRecurring } from '@/lib/recurring';
import { audit } from '@/lib/audit';
import { invalidate, TAG } from '@/lib/cache';

// Called once a day by Vercel Cron (vercel.json). Vercel sends "Authorization: Bearer $CRON_SECRET".
// Safe to call more than once: recurring drafts are created at most once per template per month.
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  return timed('GET', '/api/cron/daily', () => handle(req), (r) => r.status);
}

async function handle(req: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) return new Response('Unauthorized', { status: 401 });
  const r = await runRecurring();
  if (r.created) invalidate(TAG.books);
  await audit({ entity: 'system', action: 'daily_cron', reason: `${r.created} recurring draft(s) created${r.errors.length ? '; ' + r.errors.join('; ') : ''}` });
  return Response.json(r);
}
