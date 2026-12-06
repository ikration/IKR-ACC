import { REPORT_GROUPS, REPORTS } from '@/lib/reports';
import { canSeeCompany } from '@/lib/perms';
import { lookups } from '@/lib/queries';
import { mobileUser, route } from '@/lib/mobileapi';

/** The reports this user can open, grouped as on the web, with the options their filters offer. */
export const GET = route('reports', async () => {
  const u = await mobileUser();
  const lk = await lookups(u);
  const company = canSeeCompany(u);
  const opt = (rows: any[]) => rows.map((r) => ({ id: r.id, name: r.name }));
  return {
    groups: REPORT_GROUPS.map(([key, title]) => ({
      key, title,
      reports: Object.entries(REPORTS).filter(([, d]) => d.group === key && (!d.company || company))
        .map(([name, d]) => ({ name, title: d.title, desc: d.desc, icon: d.icon, filters: d.filters })),
    })).filter((g) => g.reports.length),
    options: {
      projects: opt(lk.projects), clients: opt(lk.clients), partners: opt(lk.partners),
      heads: opt(lk.heads.filter((h: any) => h.category === 'cost')), accounts: company ? opt(lk.accounts) : [],
    },
  };
});
