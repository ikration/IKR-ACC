import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { canSeeCompany } from '@/lib/perms';
import { settlementByProject } from '@/lib/partners';
import { Money, PageHead } from '@/components/ui';
import { canAddEntry } from '@/lib/perms';
import { AddEntryMenu } from '@/components/AddEntryMenu';

import { SettlementTable } from '@/components/Settlement';

export default async function Partners() {
  const u = await requireUser();
  if (!canSeeCompany(u)) return <div className="alert err">Partner accounts across all projects are visible only to users with access to all projects.</div>;
  const { all, byProject } = await settlementByProject(u);
  return (
    <>
      <PageHead title="Partner accounts" sub="Settlement across all projects. Click a partner for their full statement.">
        {canAddEntry(u) && <AddEntryMenu types={['withdrawal', 'capital', 'expense', 'undistributed']} />}
      </PageHead>
      <div className="actions" style={{ marginBottom: '1rem' }}>{all.rows.map((p) => <Link key={p.partner_id} className="btn secondary" href={`/partners/${p.partner_id}`}>{p.partner} statement →</Link>)}</div>
      <SettlementTable rows={all.rows} total={all.total} />
      <h2>Balance to pay by project</h2>
      <div className="tablewrap"><table>
        <thead><tr><th>Project</th>{all.rows.map((p) => <th key={p.partner_id} className="num">{p.partner}</th>)}</tr></thead>
        <tbody>{byProject.map((b) => (
          <tr key={b.project_id ?? 0}><td>{b.project_id ? <Link href={`/projects/${b.project_id}`}>{b.project}</Link> : b.project}</td>
            {b.rows.map((r) => <td key={r.partner_id} className="num"><Money v={r.balance} /></td>)}</tr>
        ))}</tbody>
        <tfoot><tr><td>Total</td>{all.rows.map((r) => <td key={r.partner_id} className="num"><Money v={r.balance} /></td>)}</tr></tfoot>
      </table></div>
    </>
  );
}
