import 'server-only';
import crypto from 'node:crypto';
import { q } from './db';
import { sha256 } from './passwords';

/** NOT a server action: callers must check permissions first. */
export async function createResetLink(userId: number): Promise<string> {
  const token = crypto.randomBytes(32).toString('base64url');
  await q(`INSERT INTO password_resets(id, user_id, expires_at) VALUES ($1,$2, now() + interval '1 hour')`, [sha256(token), userId]);
  return `${process.env.APP_URL || 'http://localhost:3000'}/reset/${token}`;
}
