import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { Suspense } from 'react';
import { q1 } from '@/lib/db';
import { partnerSettlement, projectTotals } from '@/lib/ledger';
import { masterData, pageTxns } from '@/lib/queries';
import { canAddEntry, canSeeProject, isAdmin } from '@/lib/perms';
import { AddEntryMenu } from '@/components/AddEntryMenu';
import { ENTRY_TYPES } from '@/lib/entrytypes';
import type { User } from '@/lib/types';
import { int } from '@/components/Filters';
import { Flash, Money, PageHead, Pager, SkeletonCards, SkeletonTable, Stat, TxnTable } from '@/components/ui';
import { CashFlow, SettlementTable } from '@/components/Settlement';
import { saveProjectAction } from '../../admin/actions';

const TABS: [string, string, string | null][] = [
  ['overview', 'Overview', null], ['sales', 'Sales', 'sale'], ['receipts', 'Receipts', 'receipt'], ['purchase', 'Purchase Cost', 'purchase'],
  ['expenses', 'Expenses', 'expense'], ['undistributed', 'Undistributed Exp', 'undistributed'], ['withdrawals', 'Withdrawals', 'withdrawal'], ['capital', 'Capital Invested', 'capital'],
  ['settlement', 'Partner Settlement', null],
];
const COLS: Record<string, string[]> = {
  sale: ['client', 'head', 'shares'], receipt: ['client', 'account', 'comments'], purchase: ['paidby', 'method', 'head', 'currency', 'shares'],
  expense: ['paidby', 'method', 'head', 'currency', 'shares'], undistributed: ['paidby', 'method', 'head', 'currency', 'comments'],
  withdrawal: ['partner', 'account', 'comments'], capital: ['partner', 'account', 'comments'],
};

export default async function ProjectPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const u = await requireUser();
  const { id } = await params;
  if (!/^\d{1,9}$/.test(id)) notFound();
  const sp = await searchParams;
  const pid = Number(id);
  if (!canSeeProject(u, pid)) notFound();
  // the header needs only the project row; partners and default splits come from the cached master data
  const [project, md] = await Promise.all([
    q1<any>('SELECT p.*, c.name AS client FROM projects p LEFT JOIN clients c ON c.id=p.client_id WHERE p.id=$1', [pid]),
    masterData(),
  ]);
  if (!project) notFound();
  const tab = TABS.some((t) => t[0] === sp.tab) || sp.tab === 'settings' ? sp.tab : 'overview';
  const partners = md.partners.map((p: any) => {
    const s = md.shares.find((x: any) => x.project_id === pid && x.partner_id === p.id);
    return { id: p.id, name: p.name, short_name: p.short_name, sales_pct: s?.sales_pct ?? null, cost_pct: s?.cost_pct ?? null };
  });
  const typ = TABS.find((t) => t[0] === tab)?.[2];
  return (
    <>
      <PageHead title={project.name} sub={<>{project.client ?? 'No client'} · {project.code} · <span className="badge b-muted">{project.segment === 'trading' ? 'Trading' : 'Service'}</span> · <span className={`badge ${project.status === 'active' ? 'b-approved' : 'b-muted'}`}>{project.status}</span> · default split {partners.map((p) => `${p.short_name} ${Number(p.sales_pct ?? 0)}%/${Number(p.cost_pct ?? 0)}%`).join(', ')} (sales/cost)</>}>
        {canAddEntry(u) && project.status === 'active' && (typ
          ? <Link className="btn addbtn" href={`/entries/new?project=${pid}&type=${typ}`}>+ Add {ENTRY_TYPES.find((t) => t[0] === typ)?.[1]}</Link>
          : <AddEntryMenu query={`project=${pid}`} types={['sale', 'receipt', 'purchase', 'expense', 'undistributed', 'withdrawal', 'capital']} />)}
        <Link className="btn secondary" href={`/reports/project-pl?project=${pid}`}>P&amp;L report</Link>
      </PageHead>
      <Flash sp={sp} />
      <nav className="tabs">
        {TABS.map(([k, l]) => <Link key={k} href={`/projects/${pid}?tab=${k}`} className={tab === k ? 'on' : ''}>{l}</Link>)}
        {isAdmin(u) && <Link href={`/projects/${pid}?tab=settings`} className={tab === 'settings' ? 'on' : ''}>Settings</Link>}
      </nav>

      {/* each tab loads its own data only when it is opened, with skeletons meanwhile */}
      <Suspense key={`${tab}:${sp.page ?? ''}`} fallback={tab === 'overview' ? <><SkeletonCards n={4} /><SkeletonTable rows={3} cols={8} /></> : <SkeletonTable rows={10} cols={8} />}>
        {tab === 'overview' && <Overview u={u} pid={pid} />}
        {tab === 'settlement' && <Settlement u={u} pid={pid} />}
        {typ && <TabTable u={u} pid={pid} typ={typ} partners={partners} sp={sp} />}
        {tab === 'settings' && isAdmin(u) && <Settings project={project} partners={partners} clients={md.clients} />}
      </Suspense>
      {tab === 'undistributed' && <p className="muted small">These costs were paid by a partner for the company but are not yet agreed to be shared. They are kept out of the settlement. Open one and use &quot;Create move request&quot; once the partners agree.</p>}
    </>
  );
}

async function TabTable({ u, pid, typ, partners, sp }: { u: User; pid: number; typ: string; partners: any[]; sp: Record<string, string> }) {
  const pg = await pageTxns(u, { projectId: pid, type: typ }, int(sp.page) ?? 1, { shares: COLS[typ].includes('shares') });
  return (
    <>
      <TxnTable rows={pg.rows} cols={COLS[typ]} partners={partners} empty="No entries on this tab yet." totals={{ approved: pg.approvedTotal, shares: pg.shareTotals }} />
      <Pager page={pg.page} pages={pg.pages} count={pg.count} sp={sp} base={`/projects/${pid}`} />
    </>
  );
}

async function Settlement({ u, pid }: { u: User; pid: number }) {
  const [[tot], { rows }] = await Promise.all([projectTotals(u, { projectId: pid }), partnerSettlement(u, { projectId: pid })]);
  return (
    <>
      <p className="muted small">Sales are split by each sale&apos;s own percentages; Purchase Cost and Expenses by the project cost split. Costs a partner paid personally are credited to that partner. Undistributed expenses stay out until they are moved.</p>
      <SettlementTable rows={rows} />
      <h2>Cash flow</h2>
      <div style={{ maxWidth: 640 }}><CashFlow t={tot} rows={rows} /></div>
    </>
  );
}

async function Overview({ u, pid }: { u: User; pid: number }) {
  const [[tot], { rows }] = await Promise.all([projectTotals(u, { projectId: pid }), partnerSettlement(u, { projectId: pid })]);
  return (
    <>
      <div className="grid g4">
        <Stat label="Sales" value={<Money v={tot.sales} />} />
        <Stat label="Received" value={<Money v={tot.received} />}><div className="muted small">Outstanding {<Money v={tot.outstanding} />}</div></Stat>
        <Stat label="Purchase + Expenses" value={<Money v={tot.costs} />}><div className="muted small">Purchase <Money v={tot.purchase} /> · Expenses <Money v={tot.expense} />{tot.shared_costs > 0 && <> · incl. <Link href="/shared">shared costs</Link> <Money v={tot.shared_costs} /></>}</div></Stat>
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

function Settings({ project, partners, clients }: { project: any; partners: any[]; clients: { id: number; name: string }[] }) {
  return (
    <form action={saveProjectAction} className="card">
      <input type="hidden" name="id" value={project.id} />
      <div className="row">
        <div className="field"><label>Project name</label><input name="name" defaultValue={project.name} required /></div>
        <div className="field"><label>Code</label><input name="code" defaultValue={project.code} /></div>
        <div className="field"><label>Client</label><select name="client_id" defaultValue={project.client_id ?? ''}><option value="">— none —</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
<div className="field"><label>Segment</label><select name="segment" defaultValue={project.segment}><option value="service">Service (client project)</option><option value="trading">Trading (goods)</option></select></div>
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
