import 'server-only';
import crypto from 'node:crypto';
import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { q, q1 } from './db';
import { getSettings } from './settings';
import { sha256 } from './passwords';
import { PermissionError } from './errors';
import type { User } from './types';
export type { User, Role } from './types';
export { PermissionError } from './errors';
export { sha256, hashPassword, checkPassword, passwordProblem } from './passwords';

export const SESSION_COOKIE = 'ikr_session';

export async function clientIp(): Promise<string> {
  const h = await headers();
  return (h.get('x-forwarded-for') || '').split(',')[0].trim() || h.get('x-real-ip') || '';
}

export async function createSession(userId: number, mfaPending: boolean) {
  const s = await getSettings();
  const token = crypto.randomBytes(32).toString('base64url');
  const h = await headers();
  await q(
    `INSERT INTO sessions(id, user_id, mfa_pending, expires_at, ip, user_agent)
     VALUES ($1,$2,$3, now() + ($4 || ' hours')::interval, $5, $6)`,
    [sha256(token), userId, mfaPending, String(s.session_max_hours), await clientIp(), (h.get('user-agent') || '').slice(0, 300)],
  );
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production' && !process.env.ALLOW_HTTP_COOKIES,
    path: '/',
    maxAge: s.session_max_hours * 3600,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const t = jar.get(SESSION_COOKIE)?.value;
  if (t) await q('DELETE FROM sessions WHERE id=$1', [sha256(t)]);
  jar.delete(SESSION_COOKIE);
}

type SessionRow = { user_id: number; mfa_pending: boolean; idle_ok: boolean; id: string };

/**
 * The session token: the web portal's cookie, or for the mobile app an `Authorization: Bearer <token>` header.
 * Both are rows of the same sessions table, with the same idle timeout, expiry, 2FA and lockout rules.
 */
export async function sessionToken(): Promise<string | undefined> {
  const c = (await cookies()).get(SESSION_COOKIE)?.value;
  if (c) return c;
  const h = (await headers()).get('authorization') || '';
  const m = h.match(/^Bearer\s+([\w-]{20,200})$/i);
  return m ? m[1] : undefined;
}

/** For the mobile app: a new session whose token is returned to the caller instead of being set as a cookie. */
export async function createTokenSession(userId: number, mfaPending: boolean): Promise<string> {
  const s = await getSettings();
  const token = crypto.randomBytes(32).toString('base64url');
  const h = await headers();
  await q(
    `INSERT INTO sessions(id, user_id, mfa_pending, expires_at, ip, user_agent)
     VALUES ($1,$2,$3, now() + ($4 || ' hours')::interval, $5, $6)`,
    [sha256(token), userId, mfaPending, String(s.session_max_hours), await clientIp(), ('IKR mobile · ' + (h.get('user-agent') || '')).slice(0, 300)],
  );
  return token;
}

async function currentSession(): Promise<SessionRow | null> {
  const t = await sessionToken();
  if (!t) return null;
  const s = await getSettings();
  const row = await q1<SessionRow>(
    `SELECT id, user_id, mfa_pending, (last_seen_at > now() - ($2 || ' minutes')::interval) AS idle_ok
       FROM sessions WHERE id=$1 AND expires_at > now()`,
    [sha256(t), String(s.session_idle_minutes)],
  );
  if (!row) return null;
  if (!row.idle_ok) {
    await q('DELETE FROM sessions WHERE id=$1', [row.id]);
    return null;
  }
  return row;
}

const toUser = (u: any): User => ({
  id: u.id,
  email: u.email,
  name: u.name,
  roles: u.roles,
  restrictProjects: u.restrict_projects,
  projectIds: u.project_ids,
  totpEnabled: u.totp_enabled,
  mustChangePassword: u.must_change_password,
});

/**
 * Returns the signed-in user, or null. One database round trip: checks the session, slides the idle timeout
 * (at most once a minute) and loads the user with roles and projects. Memoised for the request, so the layout,
 * the page and its components share it.
 */
export const getUser = cache(async (): Promise<User | null> => {
  const t = await sessionToken();
  if (!t) return null;
  const st = await getSettings();
  const row = await q1<any>(
    `WITH s AS (
       SELECT id, user_id, mfa_pending, last_seen_at, (last_seen_at > now() - ($2 || ' minutes')::interval) AS idle_ok
         FROM sessions WHERE id=$1 AND expires_at > now()),
     touch AS (
       UPDATE sessions x SET last_seen_at = now() FROM s
        WHERE x.id = s.id AND s.idle_ok AND NOT s.mfa_pending AND s.last_seen_at < now() - interval '1 minute' RETURNING 1),
     gone AS (DELETE FROM sessions x USING s WHERE x.id = s.id AND NOT s.idle_ok RETURNING 1)
     SELECT s.idle_ok, s.mfa_pending, u.*,
            ARRAY(SELECT r.code FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = u.id) AS roles,
            ARRAY(SELECT up.project_id FROM user_projects up WHERE up.user_id = u.id) AS project_ids
       FROM s JOIN users u ON u.id = s.user_id AND u.active`,
    [sha256(t), String(st.session_idle_minutes)],
  );
  if (!row || !row.idle_ok || row.mfa_pending) return null;
  return toUser(row);
});

export async function getPendingMfaUserId(): Promise<number | null> {
  const s = await currentSession();
  return s && s.mfa_pending ? s.user_id : null;
}

export async function completeMfa() {
  const t = await sessionToken();
  if (t) await q('UPDATE sessions SET mfa_pending=false, last_seen_at=now() WHERE id=$1', [sha256(t)]);
}

/** For pages: redirects to /login if not signed in. */
export async function requireUser(opts: { allowMustChange?: boolean } = {}): Promise<User> {
  const u = await getUser();
  if (!u) {
    const had = (await cookies()).get(SESSION_COOKIE);
    redirect(had ? '/login?expired=1' : '/login');
  }
  if (u.mustChangePassword && !opts.allowMustChange) redirect('/profile?first=1');
  return u;
}

/** For server actions / route handlers: throws instead of redirecting when unauthorised. */
export async function requireUserApi(): Promise<User> {
  const u = await getUser();
  if (!u) throw new PermissionError('Your session has expired. Please sign in again.');
  return u;
}
