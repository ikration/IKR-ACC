import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { q } from '@/lib/db';
import { canAddEntry, isAdmin, projectFilter } from '@/lib/perms';
import { fmtDate, fmtAmt } from '@/lib/format';
import { fmtQty, stockOnHand, tradingAnalysis, tradingProjects } from '@/lib/trading';
import { Flash, Money, PageHead, Stat, Status } from '@/components/ui';

export default async function Trading({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const u = await requireUser();
  const sp = await searchParams;
  const params: unknown[] = [];
  const pf = projectFilter(u, 't.project_id', params);
  const [projects, an, stock, recent] = await Promise.all([
    tradingProjects(u),
    tradingAnalysis(u),
    stockOnHand(u),
    q<any>(`SELECT t.id, t.type, t.serial_no, t.txn_date, t.status, t.amount, t.particular, c.name AS client, p.name AS project,
                   (SELECT string_agg(i.name || ' × ' || trim_scale(l.qty)::text, ', ') FROM trade_lines l JOIN items i ON i.id = l.item_id WHERE l.transaction_id = t.id) AS items
              FROM transactions t JOIN projects p ON p.id = t.project_id LEFT JOIN clients c ON c.id = t.client_id
             WHERE p.segment = 'trading' AND t.status <> 'voided' AND ${pf}
             ORDER BY t.txn_date DESC, t.id DESC LIMIT 20`, params),
  ]);
  const add = canAddEntry(u) && projects.some((p) => p.status === 'active');
  return (
    <>
      <PageHead title="Trading" sub="Goods bought into stock and sold to customers, kept separate from the service projects. Only approved entries count.">
        {add && <Link className="btn addbtn" href="/trading/new?kind=purchase">+ Trading Purchase</Link>}
        {add && <Link className="btn addbtn" href="/trading/new?kind=sale">+ Trading Sale</Link>}
        <Link className="btn secondary" href="/trading/items">Items</Link>
        <Link className="btn secondary" href="/reports/trading">Trading report</Link>
      </PageHead>
      <Flash sp={sp} />
      {!projects.length && (
        <div className="alert info">
          Trading needs a project with the segment <strong>Trading</strong>, for example &quot;IKR Trading&quot;. It keeps trading sales, purchases, receipts and the partner split apart from the service projects.{' '}
          {isAdmin(u) ? <Link href="/projects?new=1&segment=trading#new">Create the trading project</Link> : 'Ask an admin to create it under Projects.'}
        </div>
      )}
      <div className="grid g4">
        <Stat label="Trading sales" value={<Money v={an.sales} />} />
        <Stat label="Cost of goods sold" value={<Money v={an.cogs} />}><div className="muted small">at average purchase cost</div></Stat>
        <Stat label="Gross profit" value={<Money v={an.gross_profit} />}><div className="muted small">{an.sales ? `${((an.gross_profit / an.sales) * 100).toFixed(1)}% margin` : ' '}</div></Stat>
        <Stat label="Stock value" value={<Money v={an.stock_value} />}><div className="muted small">goods on hand at cost</div></Stat>
      </div>

      <h2>Stock on hand</h2>
      <div className="tablewrap"><table>
        <thead><tr><th>Item</th><th>Unit</th><th className="num">Bought</th><th className="num">Sold</th><th className="num">In stock</th><th className="num">Average cost</th><th className="num">Value</th><th className="num">Pending in / out</th></tr></thead>
        <tbody>
          {stock.map((s) => (
            <tr key={s.item_id}>
              <td><strong>{s.item}</strong>{s.code && <span className="muted small"> · {s.code}</span>}</td><td>{s.unit}</td>
              <td className="num">{fmtQty(s.qty_in)}</td><td className="num">{fmtQty(s.qty_out)}</td><td className="num"><strong>{fmtQty(s.qty)}</strong></td>
              <td className="num">{fmtAmt(s.avg_cost)}</td><td className="num"><Money v={s.value} /></td>
              <td className="num muted">{s.pending_in || s.pending_out ? `+${fmtQty(s.pending_in)} / −${fmtQty(s.pending_out)}` : ''}</td>
            </tr>
          ))}
          {!stock.length && <tr><td colSpan={8} className="muted">No items yet. <Link href="/trading/items">Create your items</Link>, then record a Trading Purchase to bring them into stock.</td></tr>}
        </tbody>
      </table></div>

      <h2>Profit by customer</h2>
      <div className="tablewrap"><table>
        <thead><tr><th>Customer</th><th className="num">Sales</th><th className="num">Cost of goods sold</th><th className="num">Gross profit</th><th className="num">Margin</th></tr></thead>
        <tbody>
          {an.customers.map((c) => (
            <tr key={String(c.client_id)}><td>{c.client}</td><td className="num"><Money v={c.sales} /></td><td className="num"><Money v={c.cogs} /></td><td className="num"><Money v={c.profit} /></td><td className="num">{c.margin == null ? '' : `${c.margin.toFixed(1)}%`}</td></tr>
          ))}
          {!an.customers.length && <tr><td colSpan={5} className="muted">No approved trading sales yet.</td></tr>}
        </tbody>
      </table></div>

      <h2>Latest trading entries</h2>
      <div className="tablewrap"><table>
        <thead><tr><th>Date</th><th>Entry</th><th>Project</th><th>Customer / particular</th><th className="wrap">Items</th><th className="num">Amount</th><th>Status</th></tr></thead>
        <tbody>
          {recent.map((t) => (
            <tr key={t.id}>
              <td>{fmtDate(t.txn_date)}</td><td><Link href={`/entries/${t.id}`}>{t.type === 'sale' ? 'Sale' : t.type === 'purchase' ? 'Purchase' : t.type} #{t.serial_no}</Link></td>
              <td>{t.project}</td><td className="wrap">{t.client ?? t.particular ?? '—'}</td><td className="wrap">{t.items ?? <span className="muted">no items</span>}</td>
              <td className="num"><Money v={t.amount} /></td><td><Status s={t.status} /></td>
            </tr>
          ))}
          {!recent.length && <tr><td colSpan={7} className="muted">No trading entries yet.</td></tr>}
        </tbody>
      </table></div>
    </>
  );
}
