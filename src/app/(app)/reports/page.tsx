import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { REPORTS } from '@/lib/reports';
import { canSeeCompany } from '@/lib/perms';
import { PageHead } from '@/components/ui';

export default async function Reports() {
  const u = await requireUser();
  return (
    <>
      <PageHead title="Reports" sub="Every report can be filtered and exported to Excel or PDF." />
      <div className="grid g3">
        {Object.entries(REPORTS).filter(([, d]) => !d.company || canSeeCompany(u)).map(([k, d]) => (
          <Link key={k} href={`/reports/${k}`} className="card" style={{ color: 'inherit' }}>
            <h3 style={{ marginTop: 0, color: 'var(--brand)' }}>{d.title}</h3>
            <p className="muted small" style={{ marginBottom: 0 }}>{d.desc}</p>
          </Link>
        ))}
      </div>
    </>
  );
}
