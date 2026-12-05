'use server';
import { invalidate, TAG } from '@/lib/cache';
import { redirect, unstable_rethrow } from 'next/navigation';
import { requireUserApi } from '@/lib/auth';
import { createTradeEntry, parseTradeForm, saveItem } from '@/lib/trading';
import { PermissionError, ValidationError } from '@/lib/errors';
import { act, b, errorMessage, n, s } from '@/lib/actionkit';
import { withMsg } from '@/lib/flash';
import { timed } from '@/lib/reqlog';
import { autoApproves } from '@/lib/perms';
import type { EntryState } from '../entries/actions';

const files = (fd: FormData) => fd.getAll('files').filter((f): f is File => typeof f !== 'string' && f.size > 0);

export async function createTradeAction(prev: EntryState, fd: FormData): Promise<EntryState> {
  return timed('POST', 'action create trade entry', () => createImpl(prev, fd), (r) => (r?.error ? 422 : 303));
}

async function createImpl(_: EntryState, fd: FormData): Promise<EntryState> {
  let id: number;
  let admin = false;
  try {
    const u = await requireUserApi();
    admin = autoApproves(u);
    id = await createTradeEntry(u, parseTradeForm(fd), files(fd), s(fd, 'request_key') || null);
    invalidate(TAG.books);
  } catch (e) {
    unstable_rethrow(e);
    if (!(e instanceof ValidationError || e instanceof PermissionError)) console.error('[trade save failed]', e);
    return { error: errorMessage(e) };
  }
  redirect(withMsg(`/entries/${id}`, 'ok', admin ? 'Trading entry saved and approved. Stock and profit are updated.' : 'Trading entry saved as PENDING. Stock and profit update once a checker approves it.'));
}

export async function saveItemAction(fd: FormData) {
  const id = n(fd, 'id');
  return act('/trading/items', async () => {
    await saveItem(await requireUserApi(), {
      id, code: s(fd, 'code') || null, name: s(fd, 'name'), unit: s(fd, 'unit') || 'pcs', sale_price: n(fd, 'sale_price'),
      notes: s(fd, 'notes') || null, active: id ? b(fd, 'active') : true,
    });
  }, id ? 'Item saved.' : 'Item created.');
}
