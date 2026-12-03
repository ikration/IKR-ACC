'use server';
import { redirect } from 'next/navigation';
import { requireUserApi } from '@/lib/auth';
import { approveEntry, createEntry, deleteEntry, moveUndistributed, parseEntryForm, rejectEntry, updateEntry, voidEntry } from '@/lib/txn';
import { PermissionError, ValidationError } from '@/lib/errors';
import { act, n, s } from '@/lib/actionkit';
import { withMsg } from '@/lib/flash';
import { q, q1 } from '@/lib/db';
import { audit } from '@/lib/audit';
import { canSeeCompany } from '@/lib/perms';

export type EntryState = { error?: string } | undefined;

const files = (fd: FormData) => fd.getAll('files').filter((f): f is File => typeof f !== 'string' && f.size > 0);

export async function createEntryAction(_: EntryState, fd: FormData): Promise<EntryState> {
  let id: number;
  try {
    const u = await requireUserApi();
    id = await createEntry(u, parseEntryForm(fd), files(fd));
  } catch (e) {
    if (e instanceof ValidationError || e instanceof PermissionError) return { error: e.message };
    throw e;
  }
  redirect(withMsg(`/entries/${id}`, 'ok', 'Entry saved as PENDING. A checker must approve it before it counts.'));
}

export async function updateEntryAction(id: number, _: EntryState, fd: FormData): Promise<EntryState> {
  try {
    const u = await requireUserApi();
    await updateEntry(u, id, parseEntryForm(fd), files(fd));
  } catch (e) {
    if (e instanceof ValidationError || e instanceof PermissionError) return { error: e.message };
    throw e;
  }
  redirect(withMsg(`/entries/${id}`, 'ok', 'Changes saved. The entry is pending approval again.'));
}

export async function deleteEntryAction(fd: FormData) {
  const id = Number(fd.get('id'));
  return act(`/entries/${id}`, async () => {
    await deleteEntry(await requireUserApi(), id);
    return '/entries';
  }, 'Entry deleted.');
}

export async function approveAction(fd: FormData) {
  const id = Number(fd.get('id'));
  const back = s(fd, 'back') || `/entries/${id}`;
  return act(back.startsWith('/') ? back : '/approvals', async () => {
    await approveEntry(await requireUserApi(), id);
  }, `Entry #${id} approved.`);
}

export async function rejectAction(fd: FormData) {
  const id = Number(fd.get('id'));
  const back = s(fd, 'back') || `/entries/${id}`;
  return act(back.startsWith('/') ? back : '/approvals', async () => {
    await rejectEntry(await requireUserApi(), id, s(fd, 'reason'));
  }, `Entry #${id} rejected.`);
}

export async function voidAction(fd: FormData) {
  const id = Number(fd.get('id'));
  return act(`/entries/${id}`, async () => {
    await voidEntry(await requireUserApi(), id, s(fd, 'reason'));
  }, 'Entry voided. It no longer counts in balances or reports.');
}

export async function moveAction(fd: FormData) {
  const id = Number(fd.get('id'));
  return act(`/entries/${id}`, async () => {
    const nid = await moveUndistributed(await requireUserApi(), id, s(fd, 'to') as any, n(fd, 'head_id'));
    return withMsg(`/entries/${nid}`, 'ok', 'Move request created as a PENDING entry. It joins the settlement once a checker approves it.');
  });
}

export async function reconcileAction(fd: FormData) {
  const id = Number(fd.get('id'));
  const back = s(fd, 'back') || `/entries/${id}`;
  return act(back, async () => {
    const u = await requireUserApi();
    if (!canSeeCompany(u) || !(u.roles.includes('admin') || u.roles.includes('checker') || u.roles.includes('maker'))) throw new PermissionError('You cannot reconcile entries.');
    const on = fd.get('on') === '1';
    const t = await q1<any>(`SELECT status, reconciled FROM transactions WHERE id=$1`, [id]);
    if (!t || t.status !== 'approved') throw new ValidationError('Only approved entries can be reconciled.');
    await q('UPDATE transactions SET reconciled=$2, reconciled_at=CASE WHEN $2 THEN now() END, reconciled_by=CASE WHEN $2 THEN $3::int END WHERE id=$1', [id, on, u.id]);
    await audit({ entity: 'transaction', entityId: id, action: on ? 'reconciled' : 'unreconciled', userId: u.id, oldValues: { reconciled: t.reconciled }, newValues: { reconciled: on } });
  }, 'Reconciliation updated.');
}
