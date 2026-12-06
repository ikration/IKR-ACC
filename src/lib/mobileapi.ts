import 'server-only';
import { timed } from './reqlog';
import { getUser } from './auth';
import { PermissionError, ValidationError } from './errors';
import { errorMessage } from './actionkit';
import type { User } from './types';
import { autoApproves, canAddEntry, canCheck, canMake, canSeeCompany, isAdmin } from './perms';

/**
 * JSON API for the IKR Accounts Android app (React Native). The app signs in with POST /api/mobile/login and sends the
 * returned token as `Authorization: Bearer <token>`; every route below runs the same permission checks and the same
 * library code as the web portal's pages and server actions, so both always agree.
 */

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' } });

/** Wraps a route: JSON in and out, errors as `{ error }` with a fitting status, timing in the request log. */
export function route<C>(name: string, fn: (req: Request, ctx: C) => Promise<unknown>) {
  return (req: Request, ctx: C) =>
    timed(req.method, `/api/mobile/${name}`, async () => {
      try {
        const r = await fn(req, ctx);
        return r instanceof Response ? r : json(r ?? { ok: true });
      } catch (e) {
        if (e instanceof HttpError) return json({ error: e.message }, e.status);
        if (e instanceof PermissionError) {
          const expired = /session has expired/i.test(e.message);
          return json({ error: e.message, ...(expired ? { code: 'auth' } : {}) }, expired ? 401 : 403);
        }
        if (e instanceof ValidationError) return json({ error: e.message }, 422);
        console.error(`[mobile api ${name} failed]`, e);
        return json({ error: errorMessage(e) }, 500);
      }
    }, (r) => r.status);
}

/** The signed-in user, or a 401 the app answers by showing the sign-in screen. */
export async function mobileUser(): Promise<User> {
  const u = await getUser();
  if (!u) throw new HttpError(401, 'Your session has expired. Please sign in again.');
  return u;
}

export async function body<T = any>(req: Request): Promise<T> {
  try { return (await req.json()) as T; } catch { throw new HttpError(400, 'The request was not valid JSON.'); }
}

export const intParam = (v: string | null | undefined) => {
  if (v == null || v === '') return undefined;
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : undefined;
};

/** What the app shows and hides for this user. */
export function userPayload(u: User) {
  return {
    id: u.id, name: u.name, email: u.email, roles: u.roles, mustChangePassword: u.mustChangePassword,
    can: {
      add: canAddEntry(u), make: canMake(u), check: canCheck(u), admin: isAdmin(u),
      company: canSeeCompany(u), autoApproves: autoApproves(u),
    },
  };
}
