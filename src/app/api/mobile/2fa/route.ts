import { q, q1 } from '@/lib/db';
import { audit } from '@/lib/audit';
import { clientIp, completeMfa, getPendingMfaUserId, sessionToken, sha256 } from '@/lib/auth';
import { checkTotp } from '@/lib/login';
import { body, HttpError, route } from '@/lib/mobileapi';

/** Second step of sign-in when 2FA is on: the 6-digit code from the authenticator app. */
export const POST = route('2fa', async (req) => {
  const uid = await getPendingMfaUserId();
  if (!uid) throw new HttpError(401, 'Your sign-in has expired. Please sign in again.');
  const b = await body<{ code?: string }>(req);
  const user = await q1<any>('SELECT * FROM users WHERE id=$1', [uid]);
  const bad = await checkTotp(user, String(b.code ?? ''));
  if (bad) {
    if (bad.locked) { const t = await sessionToken(); if (t) await q('DELETE FROM sessions WHERE id=$1', [sha256(t)]); }
    throw new HttpError(bad.locked ? 401 : 422, bad.error);
  }
  await q('UPDATE users SET failed_attempts=0, last_login_at=now() WHERE id=$1', [uid]);
  await completeMfa();
  await audit({ entity: 'user', entityId: uid, action: 'login', userId: uid, reason: 'mobile app, with 2FA', ip: await clientIp() });
  return { ok: true };
});
