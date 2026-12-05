import Link from 'next/link';
import { MAX_MB } from '@/lib/txn';
import { requireUser } from '@/lib/auth';
import { autoApproves, canMake, isAdmin } from '@/lib/perms';
import { q1 } from '@/lib/db';
import { entryLookups } from '@/lib/entrylookups';
import { todayISO } from '@/lib/format';
import { availableQty, listItems, stockOnHand, tradingProjects } from '@/lib/trading';
import { Flash, PageHead } from '@/components/ui';
import { TradeForm } from '@/components/TradeForm';
import { createTradeAction } from '../actions';

export default async function NewTrade({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const u = await requireUser();
  const sp = await searchParams;
  const kind = sp.kind === 'sale' ? 'sale' : 'purchase';
  const title = kind === 'sale' ? 'Trading Sale' : 'Trading Purchase';
  if (!canMake(u)) {
    return (<><PageHead title={title} /><div className="alert err">Only users with the Maker role can record entries. <Link href="/entries/new">Open Add Entry</Link> to see how to get it.</div></>);
  }
  const [lk, projects, items, stock, head] = await Promise.all([
    entryLookups(u), tradingProjects(u), listItems(true), stockOnHand(u),
    q1<{ id: number }>(`SELECT id FROM heads WHERE active AND category = $1 AND name = $2`, [kind === 'sale' ? 'sale' : 'cost', kind === 'sale' ? 'Goods Sale' : 'Goods Purchase (Trading)']),
  ]);
  const active = projects.filter((p) => p.status === 'active');
  const avail = await availableQty(items.map((i) => i.id));
  const opts = items.map((i) => ({
    id: i.id, name: i.name, unit: i.unit, sale_price: i.sale_price,
    avg_cost: stock.find((s) => s.item_id === i.id)?.avg_cost ?? 0, available: avail.get(i.id) ?? 0,
  }));
  return (
    <>
      <PageHead title={title} sub={kind === 'sale' ? 'Sell goods from stock to a customer. You cannot sell more than you have in stock.' : 'Buy goods into stock. Each line adds to the stock of that item.'}>
        <Link className="btn secondary" href="/trading/items">Items</Link>
      </PageHead>
      <Flash sp={sp} />
      {!active.length ? (
        <div className="alert info">There is no active Trading project yet. {isAdmin(u) ? <Link href="/projects?new=1&segment=trading#new">Create the trading project</Link> : 'Ask an admin to create one under Projects (segment: Trading).'}</div>
      ) : (
        <TradeForm kind={kind} lk={lk} items={opts} tradingProjects={active} headId={head?.id ?? null} action={createTradeAction} today={todayISO()} maxMb={MAX_MB} autoApprove={autoApproves(u)} />
      )}
    </>
  );
}
