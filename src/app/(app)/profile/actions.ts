'use server';
import { q, q1 } from '@/lib/db';
import { audit } from '@/lib/audit';
import { checkPassword, clientIp, hashPassword, passwordProblem, requireUserApi, sha256, SESSION_COOKIE } from '@/lib/auth';
import { act, s } from '@/lib/actionkit';
import { ValidationError } from '@/lib/errors';
import { newTotpSecret, verifyTotp } from '@/lib/totp';
import { cookies } from 'next/headers';

export async function changePasswordAction(fd: FormData) {
  return act('/profile', async () => {
    const u = await requireUserApi();
    const row = await q1<any>('SELECT password_hash FROM users WHERE id=$1', [u.id]);
    if (!(await checkPassword(s(fd, 'current'), row.password_hash))) throw new ValidationError('Your current password is not correct.');
    const pw = s(fd, 'password');
    if (pw !== s(fd, 'confirm')) throw new ValidationError('The new passwords do not match.');
    const prob = passwordProblem(pw);
    if (prob) throw new ValidationError(prob);
    if (await checkPassword(pw, row.password_hash)) throw new ValidationError('Choose a password different from the current one.');
    await q('UPDATE users SET password_hash=$2, must_change_password=false WHERE id=$1', [u.id, await hashPassword(pw)]);
    // sign out other sessions
    const t = (await cookies()).get(SESSION_COOKIE)?.value || '';
    await q('DELETE FROM sessions WHERE user_id=$1 AND id<>$2', [u.id, sha256(t)]);
    await audit({ entity: 'user', entityId: u.id, action: 'password_changed', userId: u.id, ip: await clientIp() });
    return 'Password changed.';
  });
}

export async function start2faAction() {
  return act('/profile', async () => {
    const u = await requireUserApi();
    if (u.totpEnabled) throw new ValidationError('Two-step verification is already on.');
    await q('UPDATE users SET totp_secret=$2 WHERE id=$1', [u.id, newTotpSecret()]);
    return 'Scan the QR code, then enter the code to finish.';
  });
}

export async function confirm2faAction(fd: FormData) {
  return act('/profile', async () => {
    const u = await requireUserApi();
    const row = await q1<any>('SELECT totp_secret FROM users WHERE id=$1', [u.id]);
    if (!row.totp_secret || !verifyTotp(row.totp_secret, s(fd, 'code'))) throw new ValidationError('That code is not valid. Try the next code.');
    await q('UPDATE users SET totp_enabled=true WHERE id=$1', [u.id]);
    await audit({ entity: 'user', entityId: u.id, action: '2fa_enabled', userId: u.id, ip: await clientIp() });
    return 'Two-step verification is on. You will be asked for a code at each sign-in.';
  });
}

export async function disable2faAction(fd: FormData) {
  return act('/profile', async () => {
    const u = await requireUserApi();
    const row = await q1<any>('SELECT password_hash FROM users WHERE id=$1', [u.id]);
    if (!(await checkPassword(s(fd, 'current'), row.password_hash))) throw new ValidationError('Your password is not correct.');
    await q('UPDATE users SET totp_enabled=false, totp_secret=NULL WHERE id=$1', [u.id]);
    await audit({ entity: 'user', entityId: u.id, action: '2fa_disabled', userId: u.id, ip: await clientIp() });
    return 'Two-step verification is off.';
  });
}
