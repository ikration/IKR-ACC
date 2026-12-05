import { TYPE_LABELS } from '@/lib/format';
import { FilterForm } from './FilterForm';

type Opt = { id: number; name: string };
export function FilterBar({ sp, show, projects, clients, heads, partners, accounts, action, children }: {
  sp: Record<string, string>; show: string[]; projects?: Opt[]; clients?: Opt[]; heads?: Opt[]; partners?: Opt[]; accounts?: Opt[]; action?: string; children?: React.ReactNode;
}) {
  const has = (k: string) => show.includes(k);
  return (
    <FilterForm action={action}>
      {has('from') && <div className="field"><label>From</label><input type="date" name="from" defaultValue={sp.from} /></div>}
      {has('to') && <div className="field"><label>To</label><input type="date" name="to" defaultValue={sp.to} /></div>}
      {has('type') && <div className="field"><label>Type</label><select name="type" defaultValue={sp.type || ''}><option value="">All</option>{Object.entries(TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>}
      {has('project') && projects && <div className="field"><label>Project</label><select name="project" defaultValue={sp.project || ''}><option value="">All</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>}
      {has('client') && clients && <div className="field"><label>Client</label><select name="client" defaultValue={sp.client || ''}><option value="">All</option>{clients.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>}
      {has('head') && heads && <div className="field"><label>Head</label><select name="head" defaultValue={sp.head || ''}><option value="">All</option>{heads.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>}
      {has('partner') && partners && <div className="field"><label>Partner</label><select name="partner" defaultValue={sp.partner || ''}><option value="">All</option>{partners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>}
      {has('account') && accounts && <div className="field"><label>Account</label><select name="account" defaultValue={sp.account || ''}><option value="">All</option>{accounts.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>}
      {has('status') && <div className="field"><label>Status</label><select name="status" defaultValue={sp.status || ''}>
        <option value="">{has('entrystatus') ? 'All except voided' : 'Approved only'}</option>
        {has('entrystatus') ? ['pending', 'approved', 'rejected', 'voided'].map((s) => <option key={s} value={s}>{s}</option>)
          : <><option value="open">Approved + pending</option><option value="pending">Pending only</option></>}
      </select></div>}
      {has('text') && <div className="field"><label>Search</label><input name="text" defaultValue={sp.text} placeholder="Text, customer, project, partner, #no, date" type="search" autoComplete="off" /></div>}
      {children}
      <button>Apply</button>
    </FilterForm>
  );
}

export const int = (v?: string) => (v && /^\d+$/.test(v) ? Number(v) : undefined);
export const date = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
