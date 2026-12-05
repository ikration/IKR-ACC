import 'server-only';
import type { PoolClient } from 'pg';
import { q, q1 } from './db';
import { createEntry, type EntryInput } from './txn';
import { ValidationError } from './errors';
import { assert, canMake, isAdmin, projectFilter } from './perms';
import type { User } from './types';
import { fmtAmt, r2 } from './format';
import { audit } from './audit';

export type Item = { id: number; code: string | null; name: string; unit: string; sale_price: number | null; notes: string | null; active: boolean };

export async function listItems(activeOnly = false): Promise<Item[]> {
  return q<Item>(`SELECT id, code, name, unit, sale_price, notes, active FROM items ${activeOnly ? 'WHERE active' : ''} ORDER BY active DESC, name`);
}

export async function tradingProjects(u: User) {
  const params: unknown[] = [];
  const pf = projectFilter(u, 'p.id', params);
  return q<{ id: number; name: string; status: string; client_id: number | null }>(
    `SELECT p.id, p.name, p.status, p.client_id FROM projects p WHERE p.segment = 'trading' AND ${pf} ORDER BY p.status, p.name`, params);
}

export async function saveItem(u: User, v: { id?: number | null; code: string | null; name: string; unit: string; sale_price: number | null; notes: string | null; active: boolean }) {
  assert(isAdmin(u) || canMake(u), 'Only admins and makers can manage items.');
  if (!v.name) throw new ValidationError('Enter the item name.');
  if (v.sale_price != null && v.sale_price < 0) throw new ValidationError('Selling price cannot be negative.');
  const vals = [v.code || null, v.name.slice(0, 200), (v.unit || 'pcs').slice(0, 20), v.sale_price, v.notes, v.active];
  if (v.id) {
    const old = await q1('SELECT code, name, unit, sale_price, notes, active FROM items WHERE id=$1', [v.id]);
    if (!old) throw new ValidationError('Item not found.');
    await q('UPDATE items SET code=$1, name=$2, unit=$3, sale_price=$4, notes=$5, active=$6 WHERE id=$7', [...vals, v.id]);
    await audit({ entity: 'item', entityId: v.id, action: 'update', userId: u.id, oldValues: old, newValues: v });
    return v.id;
  }
  const r = await q1<{ id: number }>('INSERT INTO items(code, name, unit, sale_price, notes, active) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id', vals);
  await audit({ entity: 'item', entityId: r!.id, action: 'create', userId: u.id, newValues: v });
  return r!.id;
}

export type TradeLineInput = { item_id: number; qty: number; rate: number };
export type TradeInput = Omit<EntryInput, 'type' | 'amount' | 'foreign_amount' | 'shares' | 'to_account_id'> & {
  kind: 'sale' | 'purchase';
  lines: TradeLineInput[];
};

const num = (v: FormDataEntryValue | null) => {
  if (v === null || v === '') return null;
  const n = Number(String(v).replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
};
const str = (v: FormDataEntryValue | null) => {
  const s = v === null ? '' : String(v).trim();
  return s ? s.slice(0, 2000) : null;
};

export function parseTradeForm(fd: FormData): TradeInput {
  const items = fd.getAll('line_item'), qtys = fd.getAll('line_qty'), rates = fd.getAll('line_rate');
  const lines: TradeLineInput[] = [];
  for (let k = 0; k < items.length; k++) {
    const item_id = Number(items[k]);
    if (!item_id) continue;
    lines.push({ item_id, qty: num(qtys[k] ?? null) ?? 0, rate: num(rates[k] ?? null) ?? 0 });
  }
  return {
    kind: fd.get('kind') === 'sale' ? 'sale' : 'purchase',
    project_id: num(fd.get('project_id')),
    txn_date: String(fd.get('txn_date') || ''),
    particular: str(fd.get('particular')),
    client_id: num(fd.get('client_id')),
    head_id: num(fd.get('head_id')),
    currency: (str(fd.get('currency')) || 'AED').toUpperCase(),
    exchange_rate: num(fd.get('exchange_rate')),
    paid_by: (str(fd.get('paid_by')) as any) || null,
    partner_id: num(fd.get('partner_id')),
    method: str(fd.get('method')),
    account_id: num(fd.get('account_id')),
    comments: str(fd.get('comments')),
    lines,
  };
}

/** Quantity that can still be sold, per item: purchases minus sales, counting approved and pending entries. */
export async function availableQty(itemIds: number[], db?: PoolClient): Promise<Map<number, number>> {
  const rows = await q<{ item_id: number; qty: number }>(
    `SELECT l.item_id, SUM(CASE WHEN t.type = 'purchase' THEN l.qty ELSE -l.qty END) AS qty
       FROM trade_lines l JOIN transactions t ON t.id = l.transaction_id
      WHERE l.item_id = ANY($1::int[]) AND t.status IN ('approved','pending')
      GROUP BY l.item_id`, [itemIds], db);
  return new Map(rows.map((r) => [r.item_id, Number(r.qty)]));
}

/**
 * Saves a trading purchase (stock in) or trading sale (stock out) as one PENDING purchase/sale entry of a Trading
 * project, with its item lines. A sale cannot take more of an item than is in stock.
 */
export async function createTradeEntry(u: User, i: TradeInput, files: File[] = [], requestKey?: string | null): Promise<number> {
  assert(canMake(u), 'Only makers can create entries.');
  if (!i.project_id) throw new ValidationError('Choose the trading project.');
  const p = await q1<{ segment: string }>('SELECT segment FROM projects WHERE id=$1', [i.project_id]);
  if (!p) throw new ValidationError('Unknown project.');
  if (p.segment !== 'trading') throw new ValidationError('Trading entries go into a Trading project. Set the project segment to Trading first.');
  if (!i.lines.length) throw new ValidationError('Add at least one item line.');
  const ids = [...new Set(i.lines.map((l) => l.item_id))];
  if (ids.length !== i.lines.length) throw new ValidationError('Each item can appear only once. Add the quantities together on one line.');
  const items = await q<Item>('SELECT * FROM items WHERE id = ANY($1::int[])', [ids]);
  if (items.length !== ids.length) throw new ValidationError('Unknown item.');
  for (const l of i.lines) {
    const it = items.find((x) => x.id === l.item_id)!;
    if (!(l.qty > 0)) throw new ValidationError(`Enter a quantity for ${it.name}.`);
    if (!(l.rate >= 0)) throw new ValidationError(`Enter a rate for ${it.name}.`);
  }
  const foreign = !!i.currency && i.currency !== 'AED';
  if (foreign && !(i.exchange_rate && i.exchange_rate > 0)) throw new ValidationError('Enter the exchange rate to AED.');
  const lines = i.lines.map((l) => ({ ...l, qty: Math.round(l.qty * 10000) / 10000, amount: r2(l.qty * l.rate) }));
  const total = r2(lines.reduce((s, l) => s + l.amount, 0));
  if (!(total > 0)) throw new ValidationError('The total must be more than zero.');
  const rate = foreign ? i.exchange_rate! : 1;
  const totalAed = r2(total * rate);
  // AED per line, adding up exactly to the entry's AED amount
  const aed = lines.map((l) => r2(l.amount * rate));
  aed[aed.length - 1] = r2(totalAed - aed.slice(0, -1).reduce((s, v) => s + v, 0));

  const input: EntryInput = {
    ...i, type: i.kind, to_account_id: null, shares: [],
    amount: foreign ? 0 : total, foreign_amount: foreign ? total : null,
    client_id: i.kind === 'sale' ? i.client_id : null,
  };
  return createEntry(u, input, files, {}, requestKey, async (c, id) => {
    if (i.kind === 'sale') {
      // one sale at a time per item, so two sales cannot both take the last units
      for (const it of ids.sort((a, b) => a - b)) await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`stock:${it}`]);
      const have = await availableQty(ids, c);
      for (const l of lines) {
        const it = items.find((x) => x.id === l.item_id)!;
        const left = have.get(l.item_id) ?? 0;
        if (l.qty > left + 1e-9) throw new ValidationError(`Not enough ${it.name} in stock: ${fmtQty(left)} ${it.unit} available, ${fmtQty(l.qty)} on this sale.`);
      }
    }
    await q(`INSERT INTO trade_lines(transaction_id, item_id, qty, rate, amount, amount_aed)
             SELECT $1, x.item_id, x.qty, x.rate, x.amount, x.amount_aed
               FROM json_to_recordset($2::json) AS x(item_id int, qty numeric, rate numeric, amount numeric, amount_aed numeric)`,
      [id, JSON.stringify(lines.map((l, k) => ({ ...l, amount_aed: aed[k] })))], c);
  });
}

export const fmtQty = (n: number) => Number(n).toLocaleString('en-US', { maximumFractionDigits: 4 });

export async function tradeLines(txnId: number) {
  return q<any>(`SELECT l.*, i.name AS item, i.unit FROM trade_lines l JOIN items i ON i.id = l.item_id WHERE l.transaction_id = $1 ORDER BY l.id`, [txnId]);
}

export type StockRow = { item_id: number; item: string; unit: string; code: string | null; qty_in: number; qty_out: number; qty: number; avg_cost: number; value: number;
  pending_in: number; pending_out: number };
export type CustomerTrade = { client_id: number | null; client: string; sales: number; cogs: number; profit: number; margin: number | null };
export type ItemTrade = { item_id: number; item: string; unit: string; qty_sold: number; sales: number; cogs: number; profit: number };

/**
 * Trading figures from the APPROVED item lines, with cost of goods sold at the moving weighted-average cost:
 * every purchase updates an item's average cost, every sale takes its quantity out at that average.
 * Lines before `from` only build up the opening stock; lines after `to` are ignored.
 */
export async function tradingAnalysis(u: User, f: { from?: string; to?: string; projectId?: number; clientId?: number } = {}) {
  const params: unknown[] = [];
  const pf = projectFilter(u, 't.project_id', params);
  const w = [pf, `t.status = 'approved'`];
  if (f.to) { params.push(f.to); w.push(`t.txn_date <= $${params.length}`); }
  if (f.projectId) { params.push(f.projectId); w.push(`t.project_id = $${params.length}`); }
  const lines = await q<any>(
    `SELECT l.item_id, i.name AS item, i.unit, i.code, l.qty, l.amount_aed, t.type, t.txn_date, t.id, t.client_id, c.name AS client
       FROM trade_lines l JOIN transactions t ON t.id = l.transaction_id JOIN items i ON i.id = l.item_id
       LEFT JOIN clients c ON c.id = t.client_id
      WHERE ${w.join(' AND ')}
      ORDER BY t.txn_date, (t.type = 'sale'), t.id, l.id`, params);
  const stock = new Map<number, StockRow & { last: number }>();
  const customers = new Map<string, CustomerTrade>();
  const itemsSold = new Map<number, ItemTrade>();
  let sales = 0, cogs = 0, purchases = 0;
  for (const l of lines) {
    const s = stock.get(l.item_id) ?? { item_id: l.item_id, item: l.item, unit: l.unit, code: l.code, qty_in: 0, qty_out: 0, qty: 0, avg_cost: 0, value: 0, pending_in: 0, pending_out: 0, last: 0 };
    const inRange = !f.from || l.txn_date >= f.from;
    if (l.type === 'purchase') {
      s.qty += l.qty; s.value += l.amount_aed; s.qty_in += l.qty;
      s.last = s.qty > 1e-9 ? s.value / s.qty : s.last;
      if (inRange) purchases += l.amount_aed;
    } else {
      const avg = s.qty > 1e-9 ? s.value / s.qty : s.last;
      const cost = avg * l.qty;
      s.qty -= l.qty; s.value -= cost; s.qty_out += l.qty;
      if (Math.abs(s.qty) < 1e-9) { s.qty = 0; s.value = 0; }
      if (inRange && (!f.clientId || l.client_id === f.clientId)) {
        sales += l.amount_aed; cogs += cost;
        const key = String(l.client_id ?? 0);
        const c = customers.get(key) ?? { client_id: l.client_id, client: l.client ?? '(no customer)', sales: 0, cogs: 0, profit: 0, margin: null };
        c.sales += l.amount_aed; c.cogs += cost; customers.set(key, c);
        const it = itemsSold.get(l.item_id) ?? { item_id: l.item_id, item: l.item, unit: l.unit, qty_sold: 0, sales: 0, cogs: 0, profit: 0 };
        it.qty_sold += l.qty; it.sales += l.amount_aed; it.cogs += cost; itemsSold.set(l.item_id, it);
      }
    }
    stock.set(l.item_id, s);
  }
  for (const c of customers.values()) { c.profit = c.sales - c.cogs; c.margin = c.sales ? (c.profit / c.sales) * 100 : null; }
  for (const it of itemsSold.values()) it.profit = it.sales - it.cogs;
  const stockRows = [...stock.values()].map(({ last, ...s }) => ({ ...s, avg_cost: s.qty > 1e-9 ? s.value / s.qty : last }));
  return {
    sales, cogs, gross_profit: sales - cogs, purchases,
    stock_value: stockRows.reduce((x, s) => x + s.value, 0),
    stock: stockRows,
    customers: [...customers.values()].sort((a, b) => b.sales - a.sales),
    items: [...itemsSold.values()].sort((a, b) => b.sales - a.sales),
  };
}

/** Stock on hand for the Stock page: approved figures, plus what pending entries will add or take. */
export async function stockOnHand(u: User): Promise<StockRow[]> {
  const [an, items, pend] = await Promise.all([
    tradingAnalysis(u),
    listItems(),
    (async () => {
      const params: unknown[] = [];
      const pf = projectFilter(u, 't.project_id', params);
      return q<any>(`SELECT l.item_id, SUM(l.qty) FILTER (WHERE t.type='purchase') AS pin, SUM(l.qty) FILTER (WHERE t.type='sale') AS pout
        FROM trade_lines l JOIN transactions t ON t.id = l.transaction_id WHERE t.status = 'pending' AND ${pf} GROUP BY l.item_id`, params);
    })(),
  ]);
  return items.map((it) => {
    const s = an.stock.find((x) => x.item_id === it.id);
    const p = pend.find((x) => x.item_id === it.id);
    return {
      item_id: it.id, item: it.name, unit: it.unit, code: it.code,
      qty_in: s?.qty_in ?? 0, qty_out: s?.qty_out ?? 0, qty: s?.qty ?? 0, avg_cost: s?.avg_cost ?? 0, value: s?.value ?? 0,
      pending_in: Number(p?.pin ?? 0), pending_out: Number(p?.pout ?? 0),
    };
  });
}

