import { q } from '@/lib/db';
import { audit } from '@/lib/audit';
import { clientIp, createTokenSession } from '@/lib/auth';
import { checkCredentials } from '@/lib/login';
import { body, HttpError, route } from '@/lib/mobileapi';

/** Signs in with e-mail and password. Returns a token; when 2FA is on, the token works only for /2fa until a code is given. */
export const POST = route('login', async (req) => {
  const b = await body<{ email?: string; password?: string }>(req);
  const r = await checkCredentials(String(b.email ?? '').slice(0, 200), String(b.password ?? ''));
  if ('error' in r) throw new HttpError(401, r.error);
  const user = r.user;
  const [, token] = await Promise.all([
    q(`UPDATE users SET failed_attempts=0, locked_until=NULL${user.totp_enabled ? '' : ', last_login_at=now()'} WHERE id=$1`, [user.id]),
    createTokenSession(user.id, user.totp_enabled),
    user.totp_enabled ? null : audit({ entity: 'user', entityId: user.id, action: 'login', userId: user.id, reason: 'mobile app', ip: await clientIp() }),
  ]);
  return { token, mfa: !!user.totp_enabled };
});
