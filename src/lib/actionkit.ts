import 'server-only';
import { redirect } from 'next/navigation';
import { PermissionError, ValidationError } from './errors';
import { withMsg } from './flash';

/** Runs a mutation; on a known error redirects back with ?err=, on success with ?ok=. */
export async function act(back: string, fn: () => Promise<string | void>, okMsg = 'Saved.'): Promise<never> {
  let next: string;
  try {
    const r = await fn();
    if (typeof r === 'string' && r.startsWith('/')) next = /[?&](ok|err)=/.test(r) ? r : withMsg(r, 'ok', okMsg);
    else next = withMsg(back, 'ok', typeof r === 'string' ? r : okMsg);
  } catch (e) {
    if (e instanceof ValidationError || e instanceof PermissionError) redirect(withMsg(back, 'err', e.message));
    if (e && typeof e === 'object' && 'code' in e && (e as any).code === '23505') redirect(withMsg(back, 'err', 'That name is already used.'));
    throw e;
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
