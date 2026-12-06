import 'server-only';
import { q, q1 } from './db';
import { audit } from './audit';
import { checkPassword, clientIp, hashPassword } from './auth';
import { getSettings } from './settings';
import { verifyTotp } from './totp';

let _dummy: string | null = null;
async function dummyHash() { return (_dummy ??= await hashPassword('not-a-real-password-1')); }

/** Counts a failed password or 2FA attempt; locks the account after too many. Returns the lock message, if locked. */
export async function registerFailure(user: any, what: string): Promise<string | null> {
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

export const lockedMessage = (user: any): string | null => {
  if (!user.locked_until || new Date(user.locked_until) <= new Date()) return null;
  const mins = Math.ceil((new Date(user.locked_until).getTime() - Date.now()) / 60000);
  return `This account is locked after repeated failed attempts. Try again in ${mins} minute(s) or ask an admin to unlock it.`;
};

/** Checks an e-mail and password (same timing for unknown e-mails, lockout after repeated failures). */
export async function checkCredentials(emailIn: string, password: string): Promise<{ user: any } | { error: string }> {
  const email = emailIn.trim().toLowerCase();
  const user = await q1<any>('SELECT * FROM users WHERE email=$1', [email]);
  const generic = 'Incorrect email or password.';
  if (!user || !user.active) {
    await checkPassword(password, await dummyHash());
    return { error: generic };
  }
  const locked = lockedMessage(user);
  if (locked) return { error: locked };
  if (!(await checkPassword(password, user.password_hash))) {
    return { error: (await registerFailure(user, 'login')) || generic };
  }
  return { user };
}

/** Checks a 2FA code for a user whose password was right. Returns an error message, or null when the code is good. */
export async function checkTotp(user: any, code: string): Promise<{ error: string; locked: boolean } | null> {
  if (lockedMessage(user)) return { error: lockedMessage(user)!, locked: true };
  if (!user.totp_secret || !verifyTotp(user.totp_secret, code)) {
    const locked = await registerFailure(user, '2fa');
    return { error: locked || 'That code is not valid. Check the time on your phone and try again.', locked: !!locked };
  }
  return null;
}
