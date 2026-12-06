import { invalidate, TAG } from '@/lib/cache';
import { q } from '@/lib/db';
import { txnSelect } from '@/lib/queries';
import { approveEntry } from '@/lib/txn';
import { canCheck, canMake, projectFilter } from '@/lib/perms';
import { PermissionError, ValidationError } from '@/lib/errors';
import { errorMessage } from '@/lib/actionkit';
import { body, intParam, mobileUser, route } from '@/lib/mobileapi';

/** The approval queue (entries by others waiting for this checker, oldest first) and this maker's open entries. */
export const GET = route('approvals', async (req) => {
  const u = await mobileUser();
  const page = intParam(new URL(req.url).searchParams.get('page')) ?? 1;
  const params: unknown[] = [];
  const pf = projectFilter(u, 't.project_id', params);
  params.push(u.id);
  const waitingWhere = `t.status='pending' AND t.created_by IS DISTINCT FROM $${params.length} AND ${pf}`;
  const [queue, waiting, mine] = await Promise.all([
    canCheck(u) ? q<any>(`${txnSelect(`(SELECT t.* FROM transactions t WHERE ${waitingWhere} ORDER BY t.created_at, t.id LIMIT 50 OFFSET ${(page - 1) * 50})`)} ORDER BY t.created_at, t.id`, params) : Promise.resolve([]),
    canCheck(u) ? q<{ n: number }>(`SELECT COUNT(*)::int AS n FROM transactions t WHERE ${waitingWhere}`, params) : Promise.resolve([{ n: 0 }]),
    canMake(u) ? q<any>(`${txnSelect(`(SELECT t.* FROM transactions t WHERE t.created_by=$1 AND t.status IN ('pending','rejected') ORDER BY t.status DESC, t.created_at DESC LIMIT 100)`)} ORDER BY t.status DESC, t.created_at DESC`, [u.id]) : Promise.resolve([]),
  ]);
  return { canCheck: canCheck(u), canMake: canMake(u), queue, waiting: waiting[0].n, page, pages: Math.max(1, Math.ceil(waiting[0].n / 50)), mine };
});

/** Approves several entries at once: { ids: number[] }. Each is checked like a single approval; one failing does not stop the rest. */
export const POST = route('approvals:bulk', async (req) => {
  const u = await mobileUser();
  const b = await body<{ ids?: unknown[] }>(req);
  const ids = [...new Set((b.ids ?? []).map(Number))].filter((x) => Number.isInteger(x) && x > 0).slice(0, 200);
  const out: { approved: number[]; failed: { id: number; error: string }[] } = { approved: [], failed: [] };
  for (const id of ids) {
    try { await approveEntry(u, id); out.approved.push(id); } catch (e) {
      if (!(e instanceof ValidationError || e instanceof PermissionError)) console.error('[mobile bulk approve failed]', id, e);
      out.failed.push({ id, error: errorMessage(e) });
    }
  }
  if (out.approved.length) invalidate(TAG.books);
  return out;
});
