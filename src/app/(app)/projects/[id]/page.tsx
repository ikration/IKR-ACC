import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { q, q1 } from '@/lib/db';
import { partnerSettlement, projectTotals } from '@/lib/ledger';
import { listTxns } from '@/lib/queries';
import { canMake, canSeeProject, isAdmin } from '@/lib/perms';
import { Flash, Money, PageHead, Stat, TxnTable } from '@/components/ui';
import { CashFlow, SettlementTable } from '@/components/Settlement';
import { saveProjectAction } from '../../admin/actions';

const TABS: [string, string, string | null][] = [
  ['overview', 'Overview & settlement', null], ['sales', 'Sales', 'sale'], ['receipts', 'Receipts', 'receipt'], ['purchase', 'Purchase Cost', 'purchase'],
  ['expenses', 'Expenses', 'expense'], ['undistributed', 'Undistributed Exp', 'undistributed'], ['withdrawals', 'Withdrawals', 'withdrawal'], ['capital', 'Capital Invested', 'capital'],
];
const COLS: Record<string, string[]> = {
  sale: ['client', 'head', 'shares'], receipt: ['client', 'account', 'comments'], purchase: ['paidby', 'method', 'head', 'currency', 'shares'],
  expense: ['paidby', 'method', 'head', 'currency', 'shares'], undistributed: ['paidby', 'method', 'head', 'currency', 'comments'],
  withdrawal: ['partner', 'account', 'comments'], capital: ['partner', 'account', 'comments'],
};

export default async function ProjectPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const u = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const pid = Number(id);
  if (!canSeeProject(u, pid)) notFound();
  const project = await q1<any>('SELECT p.*, c.name AS client FROM projects p LEFT JOIN clients c ON c.id=p.client_id WHERE p.id=$1', [pid]);
  if (!project) notFound();
  const tab = TABS.some((t) => t[0] === sp.tab) || sp.tab === 'settings' ? sp.tab : 'overview';
  const [tot] = await projectTotals(u, { projectId: pid });
  const partners = await q<any>('SELECT p.id, p.name, p.short_name, s.sales_pct, s.cost_pct FROM partners p LEFT JOIN project_partner_shares s ON s.partner_id=p.id AND s.project_id=$1 ORDER BY p.sort_order', [pid]);
  const typ = TABS.find((t) => t[0] === tab)?.[2];
  return (
    <>
      <PageHead title={project.name} sub={<>{project.client ?? 'No client'} · {project.code} · <span className={`badge ${project.status === 'active' ? 'b-approved' : 'b-muted'}`}>{project.status}</span> · default split {partners.map((p) => `${p.short_name} ${Number(p.sales_pct ?? 0)}%/${Number(p.cost_pct ?? 0)}%`).join(', ')} (sales/cost)</>}>
        {canMake(u) && <Link className="btn" href={`/entries/new?project=${pid}${typ ? `&type=${typ}` : ''}`}>+ New entry</Link>}
        <Link className="btn secondary" href={`/reports/project-pl?project=${pid}`}>P&amp;L report</Link>
      </PageHead>
      <Flash sp={sp} />
      <nav className="tabs">
        {TABS.map(([k, l]) => <Link key={k} href={`/projects/${pid}?tab=${k}`} className={tab === k ? 'on' : ''}>{l}</Link>)}
        {isAdmin(u) && <Link href={`/projects/${pid}?tab=settings`} className={tab === 'settings' ? 'on' : ''}>Settings</Link>}
      </nav>

      {tab === 'overview' && <Overview u={u} pid={pid} tot={tot} />}
      {typ && <TxnTable rows={await listTxns(u, { projectId: pid, type: typ })} cols={COLS[typ]} partners={partners} empty="No entries on this tab yet." />}
      {tab === 'undistributed' && <p className="muted small">These costs were paid by a partner for the company but are not yet agreed to be shared. They are kept out of the settlement. Open one and use &quot;Create move request&quot; once the partners agree.</p>}
      {tab === 'settings' && isAdmin(u) && <Settings project={project} partners={partners} />}
    </>
  );
}

async function Overview({ u, pid, tot }: { u: any; pid: number; tot: any }) {
  const { rows } = await partnerSettlement(u, { projectId: pid });
  return (
    <>
      <div className="grid g4">
        <Stat label="Sales" value={<Money v={tot.sales} />} />
        <Stat label="Received" value={<Money v={tot.received} />}><div className="muted small">Outstanding {<Money v={tot.outstanding} />}</div></Stat>
        <Stat label="Purchase + Expenses" value={<Money v={tot.costs} />}><div className="muted small">Purchase <Money v={tot.purchase} /> · Expenses <Money v={tot.expense} /></div></Stat>
        <Stat label="Net profit" value={<Money v={tot.net_profit} />} />
      </div>
      {tot.pending > 0 && <div className="alert warn">{tot.pending} pending entr{tot.pending === 1 ? 'y is' : 'ies are'} not counted yet.</div>}
      <h2>Partner settlement</h2>
      <SettlementTable rows={rows} />
      <h2>Cash flow</h2>
      <div style={{ maxWidth: 640 }}><CashFlow t={tot} rows={rows} /></div>
    </>
  );
}

async function Settings({ project, partners }: { project: any; partners: any[] }) {
  const clients = await q<any>('SELECT id, name FROM clients ORDER BY name');
  return (
    <form action={saveProjectAction} className="card">
      <input type="hidden" name="id" value={project.id} />
      <div className="row">
        <div className="field"><label>Project name</label><input name="name" defaultValue={project.name} required /></div>
        <div className="field"><label>Code</label><input name="code" defaultValue={project.code} /></div>
        <div className="field"><label>Client</label><select name="client_id" defaultValue={project.client_id ?? ''}><option value="">— none —</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        <div className="field"><label>Status</label><select name="status" defaultValue={project.status}><option value="active">Active</option><option value="closed">Closed</option></select></div>
      </div>
      <h3>Default splits (used to pre-fill new entries; each line can still be changed)</h3>
      <div className="row">
        {partners.map((p) => (
          <div key={p.id} className="field"><label>{p.name}</label>
            <div className="inline-form">Sales % <input name={`sales_${p.id}`} defaultValue={Number(p.sales_pct ?? 0)} style={{ minWidth: 70, width: 90 }} /> Cost % <input name={`cost_${p.id}`} defaultValue={Number(p.cost_pct ?? 0)} style={{ minWidth: 70, width: 90 }} /></div></div>
        ))}
      </div>
      <div className="field"><label>Notes</label><textarea name="notes" defaultValue={project.notes ?? ''} /></div>
      <button>Save project</button>
    </form>
  );
}
