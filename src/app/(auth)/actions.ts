'use server';
import { redirect, unstable_rethrow } from 'next/navigation';
import { timed } from '@/lib/reqlog';
import { q, q1 } from '@/lib/db';
import { audit } from '@/lib/audit';
import {
  checkPassword, clientIp, completeMfa, createSession, destroySession, getPendingMfaUserId, hashPassword, passwordProblem, sha256,
} from '@/lib/auth';
import { getSettings } from '@/lib/settings';
import { verifyTotp } from '@/lib/totp';
import { sendMail } from '@/lib/mailer';
import { createResetLink } from '@/lib/resets';

let _dummy: string | null = null;
async function dummyHash() { return (_dummy ??= await hashPassword('not-a-real-password-1')); }

export type FormState = { error?: string; ok?: string; email?: string } | undefined;

async function registerFailure(user: any, what: string) {
  const s = await getSettings();
  const attempts = user.failed_attempts + 1;
  if (attempts >= s.lockout_threshold) {
    await q(`UPDATE users SET failed_attempts=0, locked_until=now() + ($2 || ' minutes')::interval WHERE id=$1`, [user.id, String(s.lockout_minutes)]);
    await audit({ entity: 'user', entityId: user.id, action: 'locked', userId: user.id, reason: `${attempts} failed ${what} attempts`, ip: await clientIp() });
    return `Too many failed attempts. The account is locked for ${s.lockout_minutes} minutes.`;
  }
  await q('UPDATE users SET failed_attempts=$2 WHERE id=$1', [user.id, attempts]);
  await audit({ entity: 'user', entityId: user.id, action: `${what}_failed`, userId: user.id, ip: await clientIp() });
  return null;
}

export async function loginAction(prev: FormState, fd: FormData): Promise<FormState> {
  const r = await timed('POST', 'action login', async () => {
    try {
      return await login(prev, fd);
    } catch (e) {
      unstable_rethrow(e); // the redirect after a successful sign-in
      console.error('[login failed]', e);
      return { error: 'Signing in failed because the server could not be reached. Please try again in a moment.' } as FormState;
    }
  }, (s) => (s?.error ? 401 : 303));
  // keep the e-mail in the form after a failed attempt (the form is reset after each submit)
  return r ? { ...r, email: String(fd.get('email') || '').slice(0, 200) } : r;
}

async function login(_: FormState, fd: FormData): Promise<FormState> {
  const email = String(fd.get('email') || '').trim().toLowerCase();
  const password = String(fd.get('password') || '');
  const user = await q1<any>('SELECT * FROM users WHERE email=$1', [email]);
  const generic = 'Incorrect email or password.';
  if (!user || !user.active) {
    await checkPassword(password, await dummyHash()); // equal timing for unknown e-mails
    return { error: generic };
  }
  if (user.locked_until && new Date(user.locked_until) > new Date()) {
    const mins = Math.ceil((new Date(user.locked_until).getTime() - Date.now()) / 60000);
    return { error: `This account is locked after repeated failed attempts. Try again in ${mins} minute(s) or ask an admin to unlock it.` };
  }
  if (!(await checkPassword(password, user.password_hash))) {
    return { error: (await registerFailure(user, 'login')) || generic };
  }
  // these writes do not depend on each other, so they go to the database side by side (one round trip of wait)
  const ip = await clientIp();
  await Promise.all([
    q(`UPDATE users SET failed_attempts=0, locked_until=NULL${user.totp_enabled ? '' : ', last_login_at=now()'} WHERE id=$1`, [user.id]),
    createSession(user.id, user.totp_enabled),
    user.totp_enabled ? null : audit({ entity: 'user', entityId: user.id, action: 'login', userId: user.id, ip }),
  ]);
  if (user.totp_enabled) redirect('/login/2fa');
  redirect(user.must_change_password ? '/profile?first=1' : '/');
}

export async function verify2faAction(_: FormState, fd: FormData): Promise<FormState> {
  const uid = await getPendingMfaUserId();
  if (!uid) redirect('/login');
  const user = await q1<any>('SELECT * FROM users WHERE id=$1', [uid]);
  if (user.locked_until && new Date(user.locked_until) > new Date()) {
    await destroySession();
    redirect('/login');
  }
  if (!user.totp_secret || !verifyTotp(user.totp_secret, String(fd.get('code') || ''))) {
    const locked = await registerFailure(user, '2fa');
    if (locked) await destroySession();
    return { error: locked || 'That code is not valid. Check the time on your phone and try again.' };
  }
  await q('UPDATE users SET failed_attempts=0, last_login_at=now() WHERE id=$1', [uid]);
  await completeMfa();
  await audit({ entity: 'user', entityId: uid, action: 'login', userId: uid, reason: 'with 2FA', ip: await clientIp() });
  redirect(user.must_change_password ? '/profile?first=1' : '/');
}

export async function logoutAction() {
  await destroySession();
  redirect('/login');
}

export async function forgotAction(_: FormState, fd: FormData): Promise<FormState> {
  const email = String(fd.get('email') || '').trim().toLowerCase();
  const user = await q1<any>('SELECT * FROM users WHERE email=$1 AND active', [email]);
  if (user) {
    const link = await createResetLink(user.id);
    await sendMail(user.email, 'Reset your IKR Accounts password',
      `Hello ${user.name},\n\nUse this link within 1 hour to set a new password:\n${link}\n\nIf you did not ask for this, ignore this e-mail.`);
    await audit({ entity: 'user', entityId: user.id, action: 'password_reset_requested', ip: await clientIp() });
  }
  return { ok: 'If that e-mail belongs to an account, a reset link has been sent. If e-mail is not set up, ask an admin for a reset link.' };
}

export async function resetAction(_: FormState, fd: FormData): Promise<FormState> {
  const token = String(fd.get('token') || '');
  const pw = String(fd.get('password') || '');
  if (pw !== String(fd.get('confirm') || '')) return { error: 'The two passwords do not match.' };
  const prob = passwordProblem(pw);
  if (prob) return { error: prob };
  const r = await q1<any>('SELECT * FROM password_resets WHERE id=$1 AND used_at IS NULL AND expires_at > now()', [sha256(token)]);
  if (!r) return { error: 'This reset link is invalid or has expired. Ask for a new one.' };
  await q('UPDATE users SET password_hash=$2, failed_attempts=0, locked_until=NULL, must_change_password=false WHERE id=$1', [r.user_id, await hashPassword(pw)]);
  await q('UPDATE password_resets SET used_at=now() WHERE id=$1', [r.id]);
  await q('DELETE FROM sessions WHERE user_id=$1', [r.user_id]);
  await audit({ entity: 'user', entityId: r.user_id, action: 'password_reset', userId: r.user_id, ip: await clientIp() });
  return { ok: 'Your password has been changed. You can sign in now.' };
}
