import Link from 'next/link';
import { requireAdminPage } from '@/lib/adminguard';
import { q } from '@/lib/db';
import { getSettings } from '@/lib/settings';
import { Flash, Money, PageHead } from '@/components/ui';
import { saveAccountAction, saveClientAction, saveHeadAction, savePartnerAction, saveSettingsAction } from '../actions';

const TABS = [['clients', 'Clients'], ['accounts', 'Bank & cash accounts'], ['partners', 'Partners'], ['heads', 'Heads'], ['settings', 'Rates & security']];

export default async function Setup({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireAdminPage();
  const sp = await searchParams;
  const tab = TABS.some(([k]) => k === sp.tab) ? sp.tab : 'clients';
  return (
    <>
      <PageHead title="Master data" sub="Projects and their default splits are managed on each project's Settings tab." />
      <Flash sp={sp} />
      <nav className="tabs">{TABS.map(([k, l]) => <Link key={k} href={`/admin/setup?tab=${k}`} className={tab === k ? 'on' : ''}>{l}</Link>)}</nav>
      {tab === 'clients' && <Clients />}
      {tab === 'accounts' && <Accounts />}
      {tab === 'partners' && <Partners />}
      {tab === 'heads' && <Heads />}
      {tab === 'settings' && <SettingsForm />}
    </>
  );
}

async function Clients() {
  const rows = await q<any>('SELECT * FROM clients ORDER BY active DESC, name');
  return (
    <>
      <div className="tablewrap"><table>
        <thead><tr><th>Name</th><th>Contact</th><th>E-mail</th><th>Phone</th><th>Active</th><th /></tr></thead>
        <tbody>{rows.map((c) => (
          <tr key={c.id}><td colSpan={6}>
            <form action={saveClientAction} className="inline-form">
              <input type="hidden" name="id" value={c.id} />
              <input name="name" defaultValue={c.name} required /><input name="contact" defaultValue={c.contact ?? ''} placeholder="Contact" />
              <input name="email" defaultValue={c.email ?? ''} placeholder="E-mail" /><input name="phone" defaultValue={c.phone ?? ''} placeholder="Phone" />
              <label className="check"><input type="checkbox" name="active" defaultChecked={c.active} /> Active</label><button className="small">Save</button>
            </form>
          </td></tr>
        ))}</tbody>
      </table></div>
      <form action={saveClientAction} className="card inline-form"><strong>New client</strong><input name="name" placeholder="Name" required /><input name="contact" placeholder="Contact" /><input name="email" placeholder="E-mail" /><input name="phone" placeholder="Phone" /><button>Add</button></form>
    </>
  );
}

async function Accounts() {
  const rows = await q<any>('SELECT * FROM accounts ORDER BY kind, name');
  const fields = (a?: any) => (
    <>
      <input name="name" defaultValue={a?.name} placeholder="Name e.g. ADCB" required />
      <select name="kind" defaultValue={a?.kind ?? 'bank'}><option value="bank">Bank</option><option value="cash">Cash</option></select>
      <input name="bank_name" defaultValue={a?.bank_name ?? ''} placeholder="Bank name" />
      <input name="account_no" defaultValue={a?.account_no ?? ''} placeholder="Account no." />
      <input name="opening_balance" defaultValue={a ? Number(a.opening_balance) : 0} placeholder="Opening balance" style={{ minWidth: 110, width: 120 }} />
      <input name="opening_date" type="date" defaultValue={a?.opening_date ?? ''} required />
    </>
  );
  return (
    <>
      {rows.map((a) => (
        <form key={a.id} action={saveAccountAction} className="card inline-form">
          <input type="hidden" name="id" value={a.id} />{fields(a)}
          <label className="check"><input type="checkbox" name="active" defaultChecked={a.active} /> Active</label><button className="small">Save</button>
          <span className="muted small">Opening <Money v={a.opening_balance} /></span>
        </form>
      ))}
      <form action={saveAccountAction} className="card inline-form"><strong>New account</strong>{fields()}<button>Add</button></form>
    </>
  );
}

async function Partners() {
  const rows = await q<any>('SELECT * FROM partners ORDER BY sort_order');
  return (
    <>
      {rows.map((p) => (
        <form key={p.id} action={savePartnerAction} className="card inline-form">
          <input type="hidden" name="id" value={p.id} />
          <input name="name" defaultValue={p.name} required /><input name="short_name" defaultValue={p.short_name} placeholder="Short name" />
          <input name="aliases" defaultValue={(p.aliases || []).join(', ')} placeholder="Names used in old workbooks, comma separated" style={{ minWidth: 260 }} />
          <label className="check"><input type="checkbox" name="active" defaultChecked={p.active} /> Active</label><button className="small">Save</button>
        </form>
      ))}
      <form action={savePartnerAction} className="card inline-form"><strong>New partner</strong><input name="name" placeholder="Full name" required /><input name="short_name" placeholder="Short name" /><input name="aliases" placeholder="Aliases" /><button>Add</button></form>
      <p className="muted small">Partner share defaults are set per project (Projects → a project → Settings).</p>
    </>
  );
}

async function Heads() {
  const rows = await q<any>('SELECT * FROM heads ORDER BY category DESC, name');
  return (
    <>
      <div className="tablewrap"><table><tbody>{rows.map((h) => (
        <tr key={h.id}><td>
          <form action={saveHeadAction} className="inline-form">
            <input type="hidden" name="id" value={h.id} />
            <input name="name" defaultValue={h.name} required />
            <select name="category" defaultValue={h.category}><option value="sale">Sales head</option><option value="cost">Cost head</option></select>
            <label className="check"><input type="checkbox" name="active" defaultChecked={h.active} /> Active</label><button className="small">Save</button>
          </form>
        </td></tr>
      ))}</tbody></table></div>
      <form action={saveHeadAction} className="card inline-form"><strong>New head</strong><input name="name" placeholder="Name" required /><select name="category"><option value="cost">Cost head</option><option value="sale">Sales head</option></select><button>Add</button></form>
    </>
  );
}

async function SettingsForm() {
  const s = await getSettings();
  return (
    <form action={saveSettingsAction} className="card">
      <div className="row">
        <div className="field"><label>Company name</label><input name="company_name" defaultValue={s.company_name} /></div>
        <div className="field"><label>Session timeout (minutes idle)</label><input name="session_idle_minutes" defaultValue={s.session_idle_minutes} /></div>
        <div className="field"><label>Lock after N failed sign-ins</label><input name="lockout_threshold" defaultValue={s.lockout_threshold} /></div>
        <div className="field"><label>Lock for (minutes)</label><input name="lockout_minutes" defaultValue={s.lockout_minutes} /></div>
      </div>
      <div className="row">
        <div className="field"><label>Default exchange rates to AED (one per line)</label>
          <textarea name="rates" rows={7} defaultValue={Object.entries(s.exchange_rates).filter(([k]) => k !== 'AED').map(([k, v]) => `${k} = ${v}`).join('\n')} />
          <div className="hint">Used to pre-fill the rate on the entry form; the maker can change it per entry.</div></div>
        <div className="field"><label>Payment methods (one per line)</label><textarea name="methods" rows={7} defaultValue={s.methods.join('\n')} /></div>
      </div>
      <button>Save settings</button>
    </form>
  );
}
