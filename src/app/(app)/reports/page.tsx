import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { REPORT_GROUPS, REPORTS } from '@/lib/reports';
import { canSeeCompany } from '@/lib/perms';
import { PageHead } from '@/components/ui';
import { Icon } from '@/components/Icon';

const ICON: Record<string, string> = {
  'trending-up': 'trend', 'bar-chart': 'bars', folder: 'projects', layers: 'layers', cube: 'trading', people: 'partners',
  'pie-chart': 'pie', time: 'clock', business: 'bank', cash: 'cash', list: 'list',
};

/** Every report, grouped; each opens on a period preset with headline figures, charts and Excel / PDF export. */
export default async function Reports() {
  const u = await requireUser();
  const company = canSeeCompany(u);
  return (
    <>
      <PageHead title="Reports" sub="Choose a period, compare with the previous one, export to Excel or PDF." />
      <div className="grid g2 featured">
        <Link href="/reports/profit-loss" className="card feature"><span className="fi s1"><Icon name="trend" size={22} /></span><span><strong>Profit &amp; Loss</strong><span>Income, costs and net profit by head, vs the previous period</span></span></Link>
        <Link href="/reports/partner-settlement" className="card feature"><span className="fi s3"><Icon name="partners" size={22} /></span><span><strong>Partner settlement</strong><span>What each partner has earned, withdrawn and is owed</span></span></Link>
      </div>
      {REPORT_GROUPS.map(([g, title]) => {
        const list = Object.entries(REPORTS).filter(([, d]) => d.group === g && (!d.company || company));
        if (!list.length) return null;
        return (
          <section key={g}>
            <h2>{title}</h2>
            <div className="grid g3">
              {list.map(([k, d]) => (
                <Link key={k} href={`/reports/${k}`} className="card reportcard">
                  <span className="ri"><Icon name={ICON[d.icon] ?? 'reports'} /></span>
                  <strong>{d.title}</strong>
                  <span className="muted small">{d.desc}</span>
                </Link>
              ))}
            </div>
          </section>
        );
      })}
    </>
  );
}
