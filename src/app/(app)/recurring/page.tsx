import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { q } from '@/lib/db';
import { canMake, isAdmin, projectFilter } from '@/lib/perms';
import { lookups } from '@/lib/queries';
import { getSettings } from '@/lib/settings';
import { fmtAmt, TYPE_LABELS } from '@/lib/format';
import { Flash, PageHead } from '@/components/ui';
import { runNowAction, saveTemplateAction, toggleTemplateAction } from './actions';

export default async function Recurring({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const u = await requireUser();
  const sp = await searchParams;
  if (!canMake(u) && !isAdmin(u)) return <div className="alert err">Only makers and admins manage recurring entries.</div>;
  const params: unknown[] = [];
  const pf = projectFilter(u, `(r.data->>'project_id')::int`, params);
  const rows = await q<any>(`SELECT r.*, p.name AS project, u.name AS creator,
      (SELECT COUNT(*) FROM transactions t WHERE t.recurring_id=r.id) AS drafts
    FROM recurring_templates r LEFT JOIN projects p ON p.id=(r.data->>'project_id')::int LEFT JOIN users u ON u.id=r.created_by WHERE ${pf} ORDER BY r.active DESC, r.day_of_month`, params);
  const lk = await lookups(u);
  const st = await getSettings();
  return (
    <>
      <PageHead title="Recurring entries" sub="Monthly AMC charges, cloud hosting invoices and subscriptions. On the set day each month a PENDING draft is created for a checker to approve.">
        <form action={runNowAction}><button className="secondary">Create due drafts now</button></form>
      </PageHead>
      <Flash sp={sp} />
      <div className="tablewrap"><table>
        <thead><tr><th>Name</th><th>Type</th><th>Project</th><th>Day</th><th className="num">Amount</th><th>Last month created</th><th>Drafts</th><th>By</th><th /></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.id} className={r.active ? '' : 'voided'}>
            <td>{r.name}<div className="muted small">{r.data.particular}</div></td><td>{TYPE_LABELS[r.data.type]}</td><td>{r.project}</td><td>{r.day_of_month}</td>
            <td className="num">{r.data.currency === 'AED' ? fmtAmt(r.data.amount) : `${fmtAmt(r.data.foreign_amount)} ${r.data.currency}`}</td>
            <td>{r.last_period ?? '—'}</td><td><Link href={`/entries?text=&type=${r.data.type}&project=${r.data.project_id}`}>{r.drafts}</Link></td><td>{r.creator}</td>
            <td className="nostrike"><form action={toggleTemplateAction}><input type="hidden" name="id" value={r.id} /><button className="small secondary">{r.active ? 'Pause' : 'Resume'}</button></form></td>
          </tr>
        ))}
        {!rows.length && <tr><td colSpan={9} className="muted">No recurring entries yet.</td></tr>}</tbody>
      </table></div>

      <h2>Add a recurring entry</h2>
      <form action={saveTemplateAction} className="card">
        <div className="row">
          <div className="field"><label>Name</label><input name="name" placeholder="Xoom AMC" /></div>
          <div className="field"><label>Type</label><select name="type"><option value="sale">Sale (AMC / hosting invoice to client)</option><option value="purchase">Purchase (cloud, mail)</option><option value="expense">Expense (subscription)</option></select></div>
          <div className="field"><label>Project</label><select name="project_id" required><option value="">Choose…</option>{lk.projects.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
          <div className="field"><label>Day of month (1–28)</label><input name="day_of_month" defaultValue="1" /></div>
        </div>
        <div className="field"><label>Particular</label><input name="particular" placeholder="Monthly AMC Charges - {month}" required /><div className="hint">{'{month}'} becomes e.g. Dec-26.</div></div>
        <div className="row">
          <div className="field"><label>Head</label><select name="head_id"><option value="">—</option>{lk.heads.map((h: any) => <option key={h.id} value={h.id}>{h.name} ({h.category})</option>)}</select></div>
          <div className="field"><label>Client (sales)</label><select name="client_id"><option value="">Project&apos;s client</option>{lk.clients.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
          <div className="field"><label>Currency</label><select name="currency">{Object.keys(st.exchange_rates).map((c) => <option key={c}>{c}</option>)}</select></div>
          <div className="field"><label>Amount (in that currency)</label><input name="amount" required /></div>
          <div className="field"><label>Rate to AED (blank = default at the time)</label><input name="exchange_rate" /></div>
        </div>
        <div className="row">
          <div className="field"><label>Paid by (costs)</label><select name="paid_by"><option value="partner">Partner</option><option value="company">Company account</option></select></div>
          <div className="field"><label>Partner</label><select name="partner_id"><option value="">—</option>{lk.partners.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
          <div className="field"><label>Company account</label><select name="account_id"><option value="">—</option>{lk.accounts.map((a: any) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
          <div className="field"><label>Method</label><input name="method" list="m" placeholder="Enbd CC" /><datalist id="m">{st.methods.map((m) => <option key={m} value={m} />)}</datalist></div>
        </div>
        <button>Save recurring entry</button>
      </form>
    </>
  );
}
