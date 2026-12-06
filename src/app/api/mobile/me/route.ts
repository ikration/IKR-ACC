import { mobileUser, route, userPayload } from '@/lib/mobileapi';
import { pendingCount } from '@/lib/ledger';

export const GET = route('me', async () => {
  const u = await mobileUser();
  return { user: userPayload(u), pending: await pendingCount(u) };
});
