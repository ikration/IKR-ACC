import { FilterForm } from '@/components/FilterForm';
import Link from 'next/link';
import { requireAdminPage } from '@/lib/adminguard';
import { q } from '@/lib/db';
import { fmtDateTime } from '@/lib/format';
import { PageHead } from '@/components/ui';

export default async function Audit({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireAdminPage();
  const sp = await searchParams;
  const params: unknown[] = [];
  const w: string[] = ['TRUE'];
  if (sp.entity) { params.push(sp.entity); w.push(`l.entity=$${params.length}`); }
  if (sp.action) { params.push(sp.action); w.push(`l.action=$${params.length}`); }
  if (sp.user && /^\d+$/.test(sp.user)) { params.push(Number(sp.user)); w.push(`l.user_id=$${params.length}`); }
  if (sp.from && /^\d{4}-\d{2}-\d{2}$/.test(sp.from)) { params.push(sp.from); w.push(`l.at >= $${params.length}::date`); }
  if (sp.to && /^\d{4}-\d{2}-\d{2}$/.test(sp.to)) { params.push(sp.to); w.push(`l.at < $${params.length}::date + 1`); }
  const rows = await q<any>(`SELECT l.*, u.name AS who FROM audit_log l LEFT JOIN users u ON u.id=l.user_id WHERE ${w.join(' AND ')} ORDER BY l.at DESC, l.id DESC LIMIT 300`, params);
  const [entities, actions, users] = await Promise.all([
    q<any>('SELECT DISTINCT entity FROM audit_log ORDER BY 1'), q<any>('SELECT DISTINCT action FROM audit_log ORDER BY 1'), q<any>('SELECT id, name FROM users ORDER BY name'),
  ]);
  return (
    <>
      <PageHead title="Audit log" sub="Every create, edit, approval, rejection, void, sign-in and setting change. The log cannot be edited from the portal." />
      <FilterForm>
        <div className="field"><label>Entity</label><select name="entity" defaultValue={sp.entity || ''}><option value="">All</option>{entities.map((e) => <option key={e.entity}>{e.entity}</option>)}</select></div>
        <div className="field"><label>Action</label><select name="action" defaultValue={sp.action || ''}><option value="">All</option>{actions.map((e) => <option key={e.action}>{e.action}</option>)}</select></div>
        <div className="field"><label>User</label><select name="user" defaultValue={sp.user || ''}><option value="">All</option>{users.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></div>
        <div className="field"><label>From</label><input type="date" name="from" defaultValue={sp.from} /></div>
        <div className="field"><label>To</label><input type="date" name="to" defaultValue={sp.to} /></div>
        <button>Apply</button>
      </FilterForm>
      <div className="tablewrap"><table>
        <thead><tr><th>When</th><th>Who</th><th>Entity</th><th>Action</th><th className="wrap">Reason</th><th className="wrap">Old</th><th className="wrap">New</th><th>IP</th></tr></thead>
        <tbody>{rows.map((l) => (
          <tr key={l.id}>
            <td>{fmtDateTime(l.at)}</td><td>{l.who ?? 'system'}</td>
            <td>{l.entity === 'transaction' ? <Link prefetch={false} href={`/entries/${l.entity_id}`}>entry #{l.entity_id}</Link> : `${l.entity} ${l.entity_id ?? ''}`}</td>
            <td>{l.action}</td><td className="wrap">{l.reason}</td>
            <td className="wrap">{l.old_values && <pre className="json">{JSON.stringify(l.old_values)}</pre>}</td>
            <td className="wrap">{l.new_values && <pre className="json">{JSON.stringify(l.new_values)}</pre>}</td><td>{l.ip}</td>
          </tr>
        ))}</tbody>
      </table></div>
      {rows.length === 300 && <p className="muted">Showing the latest 300. Use the filters to narrow down.</p>}
    </>
  );
}
