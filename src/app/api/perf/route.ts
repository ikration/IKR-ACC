import { getUser } from '@/lib/auth';
import { logSlow } from '@/lib/db';

/** The browser reports any request that took over 1 second (page load, action, API call). Signed-in users only. */
export async function POST(req: Request) {
  const u = await getUser();
  if (!u) return new Response(null, { status: 204 });
  try {
    const b = await req.json();
    const ms = Number(b.ms);
    const kind = ['page', 'action', 'api'].includes(b.kind) ? b.kind : 'api';
    if (Number.isFinite(ms) && ms > 1000 && ms < 600_000 && typeof b.name === 'string') {
      logSlow(`browser:${kind}`, b.name.slice(0, 200), ms, typeof b.label === 'string' ? `${b.label.slice(0, 60)} · user ${u.id}` : `user ${u.id}`);
    }
  } catch { /* ignore malformed reports */ }
  return new Response(null, { status: 204 });
}
