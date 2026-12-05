import { MAX_MB } from '@/lib/txn';
import { requireUser } from '@/lib/auth';
import { autoApproves, canMake, isAdmin } from '@/lib/perms';
import { q1 } from '@/lib/db';
import { grantSelfMakerAction } from '../../admin/actions';
import { Flash } from '@/components/ui';
import { entryLookups } from '@/lib/entrylookups';
import { todayISO } from '@/lib/format';
import { EntryForm, type EntryValues } from '@/components/EntryForm';
import { PageHead } from '@/components/ui';
import { createEntryAction } from '../actions';

export default async function NewEntry({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const u = await requireUser();
  const sp = await searchParams;
  const back = `/entries/new${sp.type ? `?type=${encodeURIComponent(sp.type)}` : ''}`;
  if (!canMake(u)) {
    return (
      <>
        <PageHead title="Add entry" />
        <Flash sp={sp} />
        {isAdmin(u) ? (
          <form action={grantSelfMakerAction} className="card" style={{ maxWidth: 640 }}>
            <input type="hidden" name="back" value={back} />
            <h2 style={{ marginTop: 0 }}>Your account does not have the Maker role yet</h2>
            <p>Entries are recorded by users with the Maker role. As an admin you can add the Maker role to your own account. This is recorded in the audit log. Entries you make as an admin are approved as soon as you save them; entries by other makers still need a checker.</p>
            <button>Add the Maker role to my account</button>
          </form>
        ) : <div className="alert err">Only users with the Maker role can record entries. Ask an admin to add the role in Users &amp; Roles.</div>}
      </>
    );
  }
  const [lk, other] = await Promise.all([
    entryLookups(u),
    q1<{ n: number }>(`SELECT count(*)::int AS n FROM users x JOIN user_roles ur ON ur.user_id=x.id JOIN roles r ON r.id=ur.role_id
      WHERE r.code='checker' AND x.active AND x.id<>$1`, [u.id]),
  ]);
  let initial: EntryValues = {};
  if (sp.prefill) {
    try { initial = JSON.parse(Buffer.from(sp.prefill, 'base64url').toString('utf8')); } catch { /* ignore bad prefill */ }
  }
  if (sp.type) initial.type = sp.type;
  const num = (v?: string) => (v && /^\d{1,9}$/.test(v) ? Number(v) : undefined);
  if (num(sp.project)) initial.project_id = num(sp.project)!;
  if (num(sp.account)) initial.account_id = num(sp.account)!;
  if (num(sp.to_account)) initial.to_account_id = num(sp.to_account)!;
  if (num(sp.partner)) initial.partner_id = num(sp.partner)!;
  if (num(sp.client)) initial.client_id = num(sp.client)!;
  if (sp.paid_by === 'partner' || sp.paid_by === 'company') initial.paid_by = sp.paid_by;
  return (
    <>
      <PageHead title="Add entry" sub={sp.prefill ? 'Filled in by the AI assistant. Check every field before saving.' : 'Choose the type; the fields change to match.'} />
      <Flash sp={sp} />
      {!other?.n && !autoApproves(u) && <div className="alert warn">No other active user has the Checker role, so entries you save will wait in Approvals until an admin gives someone that role in Users &amp; Roles.</div>}
      {sp.prefill && <div className="alert info">The assistant only fills the form. Nothing is saved until you press Save, and {autoApproves(u) ? 'as an admin it is approved when you save it' : 'a checker still has to approve it'}.</div>}
      <EntryForm lk={lk} initial={initial} action={createEntryAction} submitLabel={autoApproves(u) ? 'Save and approve' : 'Save as pending'} autoApprove={autoApproves(u)} today={todayISO()} maxMb={MAX_MB} />
    </>
  );
}
