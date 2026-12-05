import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { projectTotals } from '@/lib/ledger';
import { canAddEntry, isAdmin } from '@/lib/perms';
import { AddEntryMenu } from '@/components/AddEntryMenu';
import { q } from '@/lib/db';
import { Flash, Money, PageHead } from '@/components/ui';
import { saveProjectAction } from '../admin/actions';

export default async function Projects({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const u = await requireUser();
  const sp = await searchParams;
  const seg = sp.segment === 'service' || sp.segment === 'trading' ? sp.segment : undefined;
  const rows = await projectTotals(u, { segment: seg });
  const admin = isAdmin(u);
  const [clients, partners] = admin ? await Promise.all([q<any>('SELECT id, name FROM clients WHERE active ORDER BY name'), q<any>('SELECT id, name FROM partners WHERE active ORDER BY sort_order')]) : [[], []];
  return (
    <>
      <PageHead title="Projects" sub="Each project keeps its own Sales, Receipts, Purchase Cost, Expenses, Undistributed, Withdrawals and Capital, like the old workbooks.">
        {admin && <Link className="btn secondary" href="/projects?new=1#new">+ New project</Link>}
        {canAddEntry(u) && <AddEntryMenu />}
      </PageHead>
      <Flash sp={sp} />
      <nav className="tabs">
        <Link href="/projects" className={!seg ? 'on' : ''}>All</Link>
        <Link href="/projects?segment=service" className={seg === 'service' ? 'on' : ''}>Service</Link>
        <Link href="/projects?segment=trading" className={seg === 'trading' ? 'on' : ''}>Trading</Link>
        <Link href="/shared">Shared costs</Link>
        <Link href="/reports/segment-pl">Service vs Trading report</Link>
      </nav>
      <div className="tablewrap"><table>
        <thead><tr><th>Project</th><th>Code</th><th>Client</th><th>Segment</th><th>Status</th><th className="num">Sales</th><th className="num">Received</th><th className="num">Outstanding</th><th className="num">Costs</th><th className="num">Net profit</th><th className="num">Undistributed</th></tr></thead>
        <tbody>{rows.map((p) => (
          <tr key={p.project_id}>
            <td><Link href={`/projects/${p.project_id}`}><strong>{p.name}</strong></Link></td><td>{p.code}</td><td>{p.client ?? '—'}</td><td>{p.segment === 'trading' ? 'Trading' : 'Service'}</td>
            <td><span className={`badge ${p.status === 'active' ? 'b-approved' : 'b-muted'}`}>{p.status}</span></td>
            <td className="num"><Money v={p.sales} /></td><td className="num"><Money v={p.received} /></td><td className="num"><Money v={p.outstanding} /></td>
            <td className="num"><Money v={p.costs} /></td><td className="num"><Money v={p.net_profit} /></td><td className="num"><Money v={p.undistributed} /></td>
          </tr>
        ))}</tbody>
      </table></div>
      {admin && (
        <details className="card" id="new" open={!!sp.new}>
          <summary><strong>+ New project</strong> <span className="muted small">name, client and the default sales/cost split between partners</span></summary>
          <form action={saveProjectAction} style={{ marginTop: '1rem' }}>
            <div className="row">
              <div className="field"><label>Project name</label><input name="name" required /></div>
              <div className="field"><label>Short code</label><input name="code" placeholder="e.g. QIX" /></div>
              <div className="field"><label>Client</label><select name="client_id"><option value="">— none / internal —</option>{clients.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
              <div className="field"><label>…or new client</label><input name="new_client" placeholder="New client name" /></div>
            </div>
            <div className="row">
              {partners.map((p: any) => (
                <div key={p.id} className="field"><label>{p.name}: sales % / cost %</label>
                  <div className="inline-form"><input name={`sales_${p.id}`} defaultValue={String(100 / partners.length)} style={{ minWidth: 70, width: 90 }} /><input name={`cost_${p.id}`} defaultValue={String(100 / partners.length)} style={{ minWidth: 70, width: 90 }} /></div></div>
              ))}
            </div>
            <div className="row"><div className="field"><label>Segment</label><select name="segment" defaultValue={sp.segment === 'trading' ? 'trading' : 'service'}><option value="service">Service (client project)</option><option value="trading">Trading (goods)</option></select></div></div>
            <input type="hidden" name="status" value="active" />
            <button>Create project</button>
          </form>
        </details>
      )}
    </>
  );
}
