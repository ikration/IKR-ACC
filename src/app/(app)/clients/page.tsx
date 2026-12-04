import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { receivableTotals } from '@/lib/ledger';
import { masterData } from '@/lib/queries';
import { canAddEntry, isAdmin } from '@/lib/perms';
import { q } from '@/lib/db';
import { Flash, Money, PageHead } from '@/components/ui';
import { AddEntryMenu } from '@/components/AddEntryMenu';
import { saveClientAction } from '../admin/actions';

export default async function Clients({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const u = await requireUser();
  const sp = await searchParams;
  const admin = isAdmin(u);
  const [md, totals, details] = await Promise.all([
    masterData(),
    receivableTotals(u),
    admin ? q<any>('SELECT id, name, contact, email, phone, active FROM clients ORDER BY active DESC, name') : Promise.resolve([]),
  ]);
  const visibleProjects = u.restrictProjects ? md.projects.filter((p: any) => u.projectIds.includes(p.id)) : md.projects;
  const byClient = new Map<number, any[]>();
  for (const p of visibleProjects) if (p.client_id) byClient.set(p.client_id, [...(byClient.get(p.client_id) ?? []), p]);
  const tot = new Map(totals.map((t) => [t.client_id, t]));
  // a project-restricted user sees only the clients of their projects
  const clients = (admin ? details : md.clients).filter((c: any) => !u.restrictProjects || byClient.has(c.id));
  const sum = (k: 'sales' | 'received' | 'outstanding') => clients.reduce((s: number, c: any) => s + (tot.get(c.id)?.[k] ?? 0), 0);
  return (
    <>
      <PageHead title="Clients" sub="Sales, receipts and the amount still to collect from each client. Only approved entries count.">
        {canAddEntry(u) && <AddEntryMenu types={['sale', 'receipt']} />}
      </PageHead>
      <Flash sp={sp} />
      <div className="tablewrap sticky"><table>
        <thead><tr><th>Client</th><th className="wrap">Projects</th><th className="num">Sales</th><th className="num">Received</th><th className="num">Outstanding</th><th>Status</th><th /></tr></thead>
        <tbody>
          {clients.map((c: any) => {
            const t = tot.get(c.id);
            return (
              <tr key={c.id}>
                <td><strong>{c.name}</strong>{admin && (c.contact || c.email || c.phone) && <div className="muted small">{[c.contact, c.email, c.phone].filter(Boolean).join(' · ')}</div>}</td>
                <td className="wrap">{(byClient.get(c.id) ?? []).map((p: any, i: number) => <span key={p.id}>{i > 0 && ', '}<Link href={`/projects/${p.id}`}>{p.name}</Link></span>)}{!byClient.has(c.id) && <span className="muted">—</span>}</td>
                <td className="num"><Money v={t?.sales ?? 0} /></td>
                <td className="num"><Money v={t?.received ?? 0} /></td>
                <td className="num"><Money v={t?.outstanding ?? 0} strong /></td>
                <td><span className={`badge ${c.active ? 'b-approved' : 'b-muted'}`}>{c.active ? 'active' : 'inactive'}</span></td>
                <td><Link href={`/entries?client=${c.id}`}>Transactions</Link></td>
              </tr>
            );
          })}
          {!clients.length && <tr><td colSpan={7} className="muted">No clients yet.</td></tr>}
        </tbody>
        {clients.length > 0 && <tfoot><tr><td colSpan={2}>Total</td><td className="num"><Money v={sum('sales')} /></td><td className="num"><Money v={sum('received')} /></td><td className="num"><Money v={sum('outstanding')} /></td><td colSpan={2} /></tr></tfoot>}
      </table></div>

      {admin && (
        <>
          <h2>Add a client</h2>
          <form action={saveClientAction} className="card inline-form">
            <input type="hidden" name="back" value="/clients" />
            <input name="name" placeholder="Client name" required aria-label="Client name" /><input name="contact" placeholder="Contact person" aria-label="Contact person" />
            <input name="email" type="email" placeholder="E-mail" aria-label="E-mail" /><input name="phone" placeholder="Phone" aria-label="Phone" />
            <button>Add client</button>
          </form>
          <details className="card">
            <summary><strong>Edit clients</strong> <span className="muted small">name, contact details, active</span></summary>
            <div style={{ marginTop: '.8rem' }}>
              {details.map((c: any) => (
                <form key={c.id} action={saveClientAction} className="inline-form" style={{ marginBottom: '.5rem' }}>
                  <input type="hidden" name="back" value="/clients" />
                  <input type="hidden" name="id" value={c.id} />
                  <input name="name" defaultValue={c.name} required aria-label="Client name" /><input name="contact" defaultValue={c.contact ?? ''} placeholder="Contact" aria-label="Contact" />
                  <input name="email" defaultValue={c.email ?? ''} placeholder="E-mail" aria-label="E-mail" /><input name="phone" defaultValue={c.phone ?? ''} placeholder="Phone" aria-label="Phone" />
                  <label className="check"><input type="checkbox" name="active" defaultChecked={c.active} /> Active</label><button className="small">Save</button>
                </form>
              ))}
            </div>
          </details>
          <p className="muted small">New projects for a client are created on the <Link href="/projects">Projects</Link> page.</p>
        </>
      )}
    </>
  );
}
