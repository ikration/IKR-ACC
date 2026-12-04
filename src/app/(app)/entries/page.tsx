import Link from 'next/link';
import { Suspense } from 'react';
import { requireUser } from '@/lib/auth';
import { lookups, pageTxns, type ListFilters } from '@/lib/queries';
import { canMake } from '@/lib/perms';
import type { User } from '@/lib/types';
import { Flash, PageHead, Pager, SkeletonTable, TxnTable } from '@/components/ui';
import { date, FilterBar, int } from '@/components/Filters';

export default async function Entries({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const u = await requireUser();
  const sp = await searchParams;
  const lk = await lookups(u);
  const f: ListFilters = {
    type: sp.type || undefined, status: ['pending', 'approved', 'rejected', 'voided'].includes(sp.status) ? sp.status : undefined,
    projectId: int(sp.project), from: date(sp.from), to: date(sp.to), partnerId: int(sp.partner), headId: int(sp.head), clientId: int(sp.client),
    createdBy: sp.mine ? u.id : undefined, text: sp.text?.trim().slice(0, 100) || undefined,
    sort: sp.sort === 'amount' || sp.sort === 'serial' ? sp.sort : 'date', dir: sp.dir === 'desc' ? 'desc' : 'asc',
  };
  const key = new URLSearchParams(Object.entries(sp).filter(([k]) => k !== 'ok' && k !== 'err')).toString();
  return (
    <>
      <PageHead title="All entries" sub="Pending entries are highlighted and do not count until approved.">
        {canMake(u) && <Link className="btn" href="/entries/new">+ New entry</Link>}
      </PageHead>
      <Flash sp={sp} />
      <FilterBar sp={sp} show={['from', 'to', 'type', 'project', 'client', 'head', 'partner', 'status', 'entrystatus', 'text']} {...lk}>
        <label className="check" style={{ alignSelf: 'center' }}><input type="checkbox" name="mine" value="1" defaultChecked={!!sp.mine} /> Only mine</label>
      </FilterBar>
      {/* the filters stay on screen (and keep focus while typing); only the table shows skeleton rows while it loads */}
      <Suspense key={key} fallback={<SkeletonTable rows={12} cols={10} />}>
        <EntriesTable u={u} f={f} sp={sp} />
      </Suspense>
    </>
  );
}

async function EntriesTable({ u, f, sp }: { u: User; f: ListFilters; sp: Record<string, string> }) {
  const pg = await pageTxns(u, f, int(sp.page) ?? 1);
  return (
    <>
      <TxnTable rows={pg.rows} cols={['type', 'head', 'paidby', 'partner', 'account', 'currency']} showProject empty="No entries match these filters."
        totals={{ approved: pg.approvedTotal, shares: {} }} sort={{ sp, base: '/entries', by: f.sort ?? 'date', dir: f.dir ?? 'asc' }} />
      <Pager page={pg.page} pages={pg.pages} count={pg.count} sp={sp} base="/entries" />
    </>
  );
}
