import { projectTotals } from '@/lib/ledger';
import { mobileUser, route } from '@/lib/mobileapi';

export const GET = route('projects', async () => {
  const u = await mobileUser();
  return { projects: await projectTotals(u) };
});
