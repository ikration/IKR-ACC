import 'server-only';
import { redirect, unstable_rethrow } from 'next/navigation';
import { PermissionError, ValidationError } from './errors';
import { withMsg } from './flash';
import { timed } from './reqlog';
import { invalidate, TAG } from './cache';

/** The message to show the user for a failed action: never a silent failure, never a blank error page. */
export function errorMessage(e: unknown): string {
  if (e instanceof ValidationError || e instanceof PermissionError) return e.message;
  if (e && typeof e === 'object' && 'code' in e) {
    const code = (e as any).code;
    if (code === '23505') return 'That name is already used.';
    if (code === '23503') return 'This is still used by other records, so it cannot be removed.';
    if (code === 'ECONNREFUSED' || code === 'ETIMEDOUT' || code === '57P01') return 'The database could not be reached. Please try again in a moment.';
  }
  const msg = e instanceof Error ? e.message : String(e);
  return `Something went wrong: ${msg || 'unknown error'}`;
}

/** Runs a mutation; on any error redirects back with ?err=<message>, on success with ?ok=. */
export async function act(back: string, fn: () => Promise<string | void>, okMsg = 'Saved.'): Promise<never> {
  return timed('POST', `action ${back.split('?')[0]}`, () => runAct(back, fn, okMsg));
}

async function runAct(back: string, fn: () => Promise<string | void>, okMsg: string): Promise<never> {
  let next: string;
  try {
    const r = await fn();
    invalidate(TAG.books); // any change can move a balance, a total or a list
    if (typeof r === 'string' && r.startsWith('/')) next = /[?&](ok|err)=/.test(r) ? r : withMsg(r, 'ok', okMsg);
    else next = withMsg(back, 'ok', typeof r === 'string' ? r : okMsg);
  } catch (e) {
    unstable_rethrow(e); // let Next.js redirects / not-found through
    if (!(e instanceof ValidationError || e instanceof PermissionError)) console.error('[action failed]', back, e);
    redirect(withMsg(back, 'err', errorMessage(e)));
  }
  redirect(next);
}

export const s = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();
export const n = (fd: FormData, k: string) => {
  const v = s(fd, k).replace(/,/g, '');
  if (v === '') return null;
  const x = Number(v);
  return Number.isFinite(x) ? x : null;
};
export const b = (fd: FormData, k: string) => fd.get(k) === 'on' || fd.get(k) === 'true' || fd.get(k) === '1';
