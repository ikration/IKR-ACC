import { q } from '@/lib/db';
import { sessionToken, sha256 } from '@/lib/auth';
import { route } from '@/lib/mobileapi';

export const POST = route('logout', async () => {
  const t = await sessionToken();
  if (t) await q('DELETE FROM sessions WHERE id=$1', [sha256(t)]);
  return { ok: true };
});
