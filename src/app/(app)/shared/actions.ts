'use server';
import { invalidate, TAG } from '@/lib/cache';
import { redirect, unstable_rethrow } from 'next/navigation';
import { requireUserApi } from '@/lib/auth';
import { approveSharedParts, createSharedCost, parseSharedForm } from '@/lib/shared';
import { PermissionError, ValidationError } from '@/lib/errors';
import { act, errorMessage, s } from '@/lib/actionkit';
import { withMsg } from '@/lib/flash';
import { timed } from '@/lib/reqlog';
import { autoApproves } from '@/lib/perms';
import type { EntryState } from '../entries/actions';

const files = (fd: FormData) => fd.getAll('files').filter((f): f is File => typeof f !== 'string' && f.size > 0);

export async function createSharedCostAction(prev: EntryState, fd: FormData): Promise<EntryState> {
  return timed('POST', 'action create shared cost', () => createImpl(prev, fd), (r) => (r?.error ? 422 : 303));
}

async function createImpl(_: EntryState, fd: FormData): Promise<EntryState> {
  let id: number;
  let admin = false;
  try {
    const u = await requireUserApi();
    admin = autoApproves(u);
    id = await createSharedCost(u, parseSharedForm(fd), files(fd), s(fd, 'request_key') || null);
    invalidate(TAG.books);
  } catch (e) {
    unstable_rethrow(e);
    if (!(e instanceof ValidationError || e instanceof PermissionError)) console.error('[shared cost save failed]', e);
    return { error: errorMessage(e) };
  }
  redirect(withMsg(`/shared/${id}`, 'ok', admin ? 'Shared cost saved. One approved entry was created for each project.' : 'Shared cost saved. One PENDING entry was created for each project; a checker must approve them.'));
}

export async function approveSharedAction(fd: FormData) {
  const id = Number(fd.get('id'));
  return act(`/shared/${id}`, async () => {
    const n = await approveSharedParts(await requireUserApi(), id);
    return `${n} entr${n === 1 ? 'y' : 'ies'} approved.`;
  });
}
