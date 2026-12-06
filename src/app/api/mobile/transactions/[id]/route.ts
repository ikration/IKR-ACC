import { invalidate, TAG } from '@/lib/cache';
import { q, q1 } from '@/lib/db';
import { TXN_SELECT } from '@/lib/queries';
import { deleteEntry, updateEntry } from '@/lib/txn';
import { autoApproves, canApproveTxn, canEditTxn, canSeeCompany, canSeeProject, canVoidTxn } from '@/lib/perms';
import { HttpError, intParam, mobileUser, route } from '@/lib/mobileapi';
import { readEntry } from '@/lib/mobileentries';

type Ctx = { params: Promise<{ id: string }> };
const entryId = async (ctx: Ctx) => {
  const id = intParam((await ctx.params).id);
  if (!id) throw new HttpError(404, 'Entry not found.');
  return id;
};

/** One entry with names, partner shares, attachments, its history and what this user may do with it. */
export const GET = route('transactions:get', async (_req, ctx: Ctx) => {
  const u = await mobileUser();
  const id = await entryId(ctx);
  const t = await q1<any>(`${TXN_SELECT} WHERE t.id=$1`, [id]);
  if (!t || !(t.project_id == null ? canSeeCompany(u) : canSeeProject(u, t.project_id))) throw new HttpError(404, 'Entry not found.');
  const [files, people] = await Promise.all([
    q<any>('SELECT id, filename, mime, size FROM attachments WHERE transaction_id=$1 ORDER BY id', [id]),
    q<any>('SELECT id, name FROM users WHERE id = ANY($1::int[])', [[t.approved_by, t.rejected_by, t.voided_by].filter(Boolean)]),
  ]);
  const who = (uid: number | null) => people.find((p: any) => p.id === uid)?.name ?? null;
  return {
    entry: { ...t, approver: who(t.approved_by), rejecter: who(t.rejected_by), voider: who(t.voided_by) },
    attachments: files,
    can: {
      edit: canEditTxn(u, t) && !t.shared_cost_id, delete: canEditTxn(u, t), approve: canApproveTxn(u, t), void: canVoidTxn(u, t),
    },
  };
});

/** Edits an own pending or rejected entry; it goes back to pending (an admin's is approved again at once). */
export const PUT = route('transactions:update', async (req, ctx: Ctx) => {
  const u = await mobileUser();
  const id = await entryId(ctx);
  const { input, files } = await readEntry(req);
  await updateEntry(u, id, input, files);
  invalidate(TAG.books);
  return { id, message: autoApproves(u) ? 'Changes saved and approved.' : 'Changes saved. The entry is pending approval again.' };
});

export const DELETE = route('transactions:delete', async (_req, ctx: Ctx) => {
  const u = await mobileUser();
  await deleteEntry(u, await entryId(ctx));
  invalidate(TAG.books);
  return { message: 'Entry deleted.' };
});
