import { MAX_MB } from '@/lib/txn';
import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { q, q1 } from '@/lib/db';
import { autoApproves, canEditTxn } from '@/lib/perms';
import { entryLookups } from '@/lib/entrylookups';
import { todayISO } from '@/lib/format';
import { EntryForm } from '@/components/EntryForm';
import { PageHead } from '@/components/ui';
import { updateEntryAction } from '../../actions';

export default async function EditEntry({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser();
  const { id } = await params;
  if (!/^\d{1,9}$/.test(id)) notFound();
  const t = await q1<any>('SELECT * FROM transactions WHERE id=$1', [Number(id)]);
  if (!t) notFound();
  if (!canEditTxn(u, t)) return <div className="alert err">You can only edit your own pending or rejected entries. Approved entries can never be edited; an admin can void them.</div>;
  const shares = await q<any>('SELECT partner_id, share_pct FROM transaction_shares WHERE transaction_id=$1', [t.id]);
  const lk = await entryLookups(u);
  return (
    <>
      <PageHead title={`Edit entry #${t.serial_no ?? t.id}`} sub={t.status === 'rejected' ? `Rejected: ${t.reject_reason}` : 'Pending entry'} />
      <EntryForm lk={lk} initial={{ ...t, shares }} action={updateEntryAction.bind(null, t.id)} submitLabel="Save changes" autoApprove={autoApproves(u)} today={todayISO()} maxMb={MAX_MB} />
    </>
  );
}
