import { MAX_MB } from '@/lib/txn';
import { requireUser } from '@/lib/auth';
import { canMake } from '@/lib/perms';
import { entryLookups } from '@/lib/entrylookups';
import { todayISO } from '@/lib/format';
import { EntryForm, type EntryValues } from '@/components/EntryForm';
import { PageHead } from '@/components/ui';
import { createEntryAction } from '../actions';

export default async function NewEntry({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const u = await requireUser();
  const sp = await searchParams;
  if (!canMake(u)) return <div className="alert err">Only users with the Maker role can create entries.</div>;
  const lk = await entryLookups(u);
  let initial: EntryValues = {};
  if (sp.prefill) {
    try { initial = JSON.parse(Buffer.from(sp.prefill, 'base64url').toString('utf8')); } catch { /* ignore bad prefill */ }
  }
  if (sp.type) initial.type = sp.type;
  if (sp.project) initial.project_id = Number(sp.project);
  return (
    <>
      <PageHead title="New entry" sub={sp.prefill ? 'Filled in by the AI assistant. Check every field before saving.' : 'Choose the type; the fields change to match.'} />
      {sp.prefill && <div className="alert info">The assistant only fills the form. Nothing is saved until you press Save, and a checker still has to approve it.</div>}
      <EntryForm lk={lk} initial={initial} action={createEntryAction} submitLabel="Save as pending" today={todayISO()} maxMb={MAX_MB} />
    </>
  );
}
