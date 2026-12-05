'use server';
import { invalidate, TAG } from '@/lib/cache';
import { redirect, unstable_rethrow } from 'next/navigation';
import { refresh } from 'next/cache';
import { requireUserApi } from '@/lib/auth';
import { approveEntry, approveOwnPendingAsAdmin, createEntry, deleteEntry, moveUndistributed, parseEntryForm, rejectEntry, updateEntry, voidEntry } from '@/lib/txn';
import { PermissionError, ValidationError } from '@/lib/errors';
import { act, errorMessage, n, s } from '@/lib/actionkit';
import { withMsg } from '@/lib/flash';
import { q, q1 } from '@/lib/db';
import { audit } from '@/lib/audit';
import { timed } from '@/lib/reqlog';
import { autoApproves, canSeeCompany } from '@/lib/perms';

export type EntryState = { error?: string } | undefined;

const files = (fd: FormData) => fd.getAll('files').filter((f): f is File => typeof f !== 'string' && f.size > 0);

export async function createEntryAction(prev: EntryState, fd: FormData): Promise<EntryState> {
  return timed('POST', 'action create entry', () => createEntryImpl(prev, fd), (r) => (r?.error ? 422 : 303));
}

async function createEntryImpl(_: EntryState, fd: FormData): Promise<EntryState> {
  let id: number;
  let admin = false;
  try {
    const u = await requireUserApi();
    admin = autoApproves(u);
    id = await createEntry(u, parseEntryForm(fd), files(fd), {}, s(fd, 'request_key') || null);
    invalidate(TAG.books);
  } catch (e) {
    unstable_rethrow(e);
    if (!(e instanceof ValidationError || e instanceof PermissionError)) console.error('[entry save failed]', e);
    return { error: errorMessage(e) };
  }
  redirect(withMsg(`/entries/${id}`, 'ok', admin ? 'Entry saved and approved. It counts in the balances now.' : 'Entry saved as PENDING. A checker must approve it before it counts.'));
}

export async function updateEntryAction(id: number, prev: EntryState, fd: FormData): Promise<EntryState> {
  return timed('POST', 'action update entry', () => updateEntryImpl(id, prev, fd), (r) => (r?.error ? 422 : 303));
}

async function updateEntryImpl(id: number, _: EntryState, fd: FormData): Promise<EntryState> {
  let admin = false;
  try {
    const u = await requireUserApi();
    admin = autoApproves(u);
    await updateEntry(u, id, parseEntryForm(fd), files(fd));
    invalidate(TAG.books);
  } catch (e) {
    unstable_rethrow(e);
    if (!(e instanceof ValidationError || e instanceof PermissionError)) console.error('[entry save failed]', e);
    return { error: errorMessage(e) };
  }
  redirect(withMsg(`/entries/${id}`, 'ok', admin ? 'Changes saved and approved.' : 'Changes saved. The entry is pending approval again.'));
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

export type Decision = { ok?: string; error?: string };
export type BulkDecision = { approved: number[]; failed: { id: number; error: string }[] };

/** Approves several entries at once (the ticked rows of the queue). Each one is checked exactly as a single
 *  approval is: pending, made by someone else, in the checker's projects. One that fails does not stop the rest. */
export async function approveManyAction(ids: number[]): Promise<BulkDecision> {
  return timed('POST', 'action approve selected', async () => {
    const out: BulkDecision = { approved: [], failed: [] };
    let u;
    try { u = await requireUserApi(); } catch (e) { unstable_rethrow(e); return { approved: [], failed: ids.map((id) => ({ id, error: errorMessage(e) })) }; }
    for (const id of [...new Set(ids)].filter((x) => Number.isInteger(x) && x > 0).slice(0, 200)) {
      try { await approveEntry(u, id); out.approved.push(id); } catch (e) {
        unstable_rethrow(e);
        if (!(e instanceof ValidationError || e instanceof PermissionError)) console.error('[bulk approve failed]', id, e);
        out.failed.push({ id, error: errorMessage(e) });
      }
    }
    if (out.approved.length) { invalidate(TAG.books); refresh(); }
    return out;
  }, (r) => (r.failed.length && !r.approved.length ? 422 : 200));
}

/**
 * Approve or reject from the approval queue without leaving the page. The row is updated on screen at once
 * (optimistic) and put back if this returns an error. On success the page data is refreshed in the same response.
 */
export async function decideAction(id: number, decision: 'approve' | 'reject', reason?: string): Promise<Decision> {
  return timed('POST', `action ${decision} entry`, () => decide(id, decision, reason), (r) => (r.error ? 422 : 200));
}

async function decide(id: number, decision: 'approve' | 'reject', reason?: string): Promise<Decision> {
  try {
    const u = await requireUserApi();
    if (decision === 'approve') await approveEntry(u, id);
    else await rejectEntry(u, id, reason ?? '');
  } catch (e) {
    unstable_rethrow(e);
    if (!(e instanceof ValidationError || e instanceof PermissionError)) console.error('[decision failed]', id, e);
    return { error: errorMessage(e) };
  }
  invalidate(TAG.books);
  refresh();
  return { ok: decision === 'approve' ? 'Approved' : 'Rejected' };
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
    const u = await requireUserApi();
    const nid = await moveUndistributed(u, id, s(fd, 'to') as any, n(fd, 'head_id'));
    return withMsg(`/entries/${nid}`, 'ok', autoApproves(u)
      ? 'Move saved and approved. It counts in the settlement now.'
      : 'Move request created as a PENDING entry. It joins the settlement once a checker approves it.');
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

/** Admin only: approves the admin's own entries that were saved as pending before admin entries were approved at once. */
export async function approveMyPendingAction() {
  return act('/approvals', async () => {
    const n = await approveOwnPendingAsAdmin(await requireUserApi());
    return n ? `${n} entr${n === 1 ? 'y' : 'ies'} approved.` : 'You have no pending entries.';
  });
}
