import Link from 'next/link';
import { MAX_MB } from '@/lib/txn';
import { requireUser } from '@/lib/auth';
import { autoApproves, canMake } from '@/lib/perms';
import { entryLookups } from '@/lib/entrylookups';
import { todayISO } from '@/lib/format';
import { Flash, PageHead } from '@/components/ui';
import { SharedCostForm } from '@/components/SharedCostForm';
import { createSharedCostAction } from '../actions';

export default async function NewSharedCost({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const u = await requireUser();
  const sp = await searchParams;
  if (!canMake(u)) {
    return (
      <>
        <PageHead title="New shared cost" />
        <div className="alert err">Only users with the Maker role can record entries. <Link href="/entries/new">Open Add Entry</Link> to see how to get it.</div>
      </>
    );
  }
  const lk = await entryLookups(u);
  return (
    <>
      <PageHead title="New shared cost" sub="Enter the bill once, tick the projects that use it, and choose how to split it. Each project gets its own share as a pending cost entry." />
      <Flash sp={sp} />
      <SharedCostForm lk={lk} action={createSharedCostAction} today={todayISO()} maxMb={MAX_MB} autoApprove={autoApproves(u)} />
    </>
  );
}
