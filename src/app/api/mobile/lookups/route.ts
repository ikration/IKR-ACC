import { entryLookups } from '@/lib/entrylookups';
import { todayISO } from '@/lib/format';
import { mobileUser, route } from '@/lib/mobileapi';

/** Projects, clients, heads, partners, accounts, default splits, currencies and payment methods for the entry form. */
export const GET = route('lookups', async () => {
  const u = await mobileUser();
  return { ...(await entryLookups(u)), today: todayISO() };
});
