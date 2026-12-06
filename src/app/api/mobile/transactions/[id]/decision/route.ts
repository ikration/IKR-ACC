import { invalidate, TAG } from '@/lib/cache';
import { approveEntry, rejectEntry, voidEntry } from '@/lib/txn';
import { body, HttpError, intParam, mobileUser, route } from '@/lib/mobileapi';

/** { decision: 'approve' | 'reject' | 'void', reason? } — same rules as the portal (checker, never own entry; void = admin). */
export const POST = route('transactions:decision', async (req, ctx: { params: Promise<{ id: string }> }) => {
  const u = await mobileUser();
  const id = intParam((await ctx.params).id);
  if (!id) throw new HttpError(404, 'Entry not found.');
  const b = await body<{ decision?: string; reason?: string }>(req);
  const reason = String(b.reason ?? '').slice(0, 1000);
  if (b.decision === 'approve') await approveEntry(u, id);
  else if (b.decision === 'reject') await rejectEntry(u, id, reason);
  else if (b.decision === 'void') await voidEntry(u, id, reason);
  else throw new HttpError(400, 'Choose approve, reject or void.');
  invalidate(TAG.books);
  return { message: b.decision === 'approve' ? `Entry #${id} approved.` : b.decision === 'reject' ? `Entry #${id} rejected.` : 'Entry voided. It no longer counts in balances or reports.' };
});
