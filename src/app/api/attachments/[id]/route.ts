import { timed } from '@/lib/reqlog';
import { getUser } from '@/lib/auth';
import { q1 } from '@/lib/db';
import { canSeeCompany, canSeeProject } from '@/lib/perms';

export async function GET(_: Request, ctx: { params: Promise<{ id: string }> }) {
  return timed('GET', '/api/attachments', () => handle(_, ctx), (r) => r.status);
}

async function handle(_: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const u = await getUser();
  if (!u) return new Response('Sign in first', { status: 401 });
  const { id } = await ctx.params;
  const a = await q1<any>('SELECT a.*, t.project_id FROM attachments a JOIN transactions t ON t.id=a.transaction_id WHERE a.id=$1', [Number(id)]);
  if (!a) return new Response('Not found', { status: 404 });
  if (!(a.project_id == null ? canSeeCompany(u) : canSeeProject(u, a.project_id))) return new Response('Forbidden', { status: 403 });
  return new Response(a.data, {
    headers: {
      'Content-Type': a.mime,
      'Content-Disposition': `inline; filename="${encodeURIComponent(a.filename)}"`,
      'Cache-Control': 'private, no-store',
      'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
