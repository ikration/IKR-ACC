import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { listTxns, lookups } from '@/lib/queries';
import { canMake } from '@/lib/perms';
import { Flash, PageHead, TxnTable } from '@/components/ui';
import { date, FilterBar, int } from '@/components/Filters';

export default async function Entries({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const u = await requireUser();
  const sp = await searchParams;
  const lk = await lookups(u);
  const rows = await listTxns(u, {
    type: sp.type || undefined, status: ['pending', 'approved', 'rejected', 'voided'].includes(sp.status) ? sp.status : undefined,
    projectId: int(sp.project), from: date(sp.from), to: date(sp.to), partnerId: int(sp.partner), headId: int(sp.head), clientId: int(sp.client),
    createdBy: sp.mine ? u.id : undefined, text: sp.text?.slice(0, 100),
  });
  return (
    <>
      <PageHead title="All entries" sub="Pending entries are highlighted and do not count until approved.">
        {canMake(u) && <Link className="btn" href="/entries/new">+ New entry</Link>}
      </PageHead>
      <Flash sp={sp} />
      <FilterBar sp={sp} show={['from', 'to', 'type', 'project', 'client', 'head', 'partner', 'status', 'entrystatus', 'text']} {...lk}>
        <label className="check" style={{ alignSelf: 'center' }}><input type="checkbox" name="mine" value="1" defaultChecked={!!sp.mine} /> Only mine</label>
      </FilterBar>
      <TxnTable rows={rows} cols={['type', 'head', 'paidby', 'partner', 'account', 'currency']} showProject empty="No entries match these filters." />
      {rows.length >= 500 && <p className="muted">Showing the first 500. Narrow the filters to see more.</p>}
    </>
  );
}
