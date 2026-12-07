import 'server-only';
import { q } from './db';
import type { User } from './types';
import { accountLedger, partnerSettlement, projectTotals, receivables, txnWhere, type Filters } from './ledger';
import { canSeeCompany } from './perms';
import { fmtDate, TYPE_LABELS } from './format';
import { PermissionError } from './errors';
import { listTxns } from './queries';
import { tradingAnalysis } from './trading';
import { previousRange } from './period';
import { booksScope, cached, TAG } from './cache';

export type Col = { key: string; label: string; kind?: 'num' | 'date' | 'text' | 'pct' };
export type Table = { title?: string; columns: Col[]; rows: Record<string, any>[]; totals?: Record<string, any> };
/** A chart drawn above the tables (web: SVG, app: native bars, PDF: drawn bars). `bar` = grouped columns over
 *  labels (e.g. months); `hbar` = one ranked horizontal bar per label. */
export type Chart = { title: string; kind: 'bar' | 'hbar'; labels: string[]; series: { name: string; values: number[] }[] };
/** Headline figures shown as cards; `prev` is the same figure for the previous period when there is one. */
export type Kpi = { label: string; value: number; prev?: number | null; kind?: 'num' | 'pct'; good?: 'up' | 'down' };
export type Report = { title: string; subtitle: string; tables: Table[]; notes?: string[]; charts?: Chart[]; kpis?: Kpi[] };
export type ReportParams = Filters & { accountId?: number };

export type ReportGroup = 'overview' | 'projects' | 'partners' | 'money' | 'detail';
export const REPORT_GROUPS: [ReportGroup, string][] = [
  ['overview', 'Business overview'], ['projects', 'Projects & segments'], ['partners', 'Partners & expenses'], ['money', 'Bank, cash & receivables'], ['detail', 'Detail & export'],
];

export const REPORTS: Record<string, { title: string; filters: string[]; company?: boolean; desc: string; group: ReportGroup; icon: string }> = {
  'profit-loss': { title: 'Profit & Loss', group: 'overview', icon: 'trending-up', filters: ['from', 'to', 'project', 'client', 'status'], desc: 'Income, cost of sales, expenses and net profit by head, compared with the previous period.' },
  'monthly-summary': { title: 'Monthly trend', group: 'overview', icon: 'bar-chart', filters: ['from', 'to', 'project', 'client', 'status'], desc: 'Sales, receipts, costs, net profit, withdrawals and capital per month.' },
  'project-pl': { title: 'Project P&L', group: 'projects', icon: 'folder', filters: ['from', 'to', 'project', 'client', 'status'], desc: 'Sales, costs, net profit and margin per project, with costs by head.' },
  'segment-pl': { title: 'Service vs Trading', group: 'projects', icon: 'layers', filters: ['from', 'to', 'client', 'status'], desc: 'Profit of the Service and Trading segments, separately and combined, with every project and its share of common costs.' },
  trading: { title: 'Trading: customers, items & stock', group: 'projects', icon: 'cube', filters: ['from', 'to', 'project', 'client'], desc: 'Trading sales, cost of goods sold and profit per customer and per item, and stock on hand with its value.' },
  'partner-settlement': { title: 'Partner settlement', group: 'partners', icon: 'people', filters: ['from', 'to', 'project', 'client', 'partner', 'status'], desc: 'Earnings, cost share, personal invested, total due, withdrawn and balance to pay.' },
  'expense-by-head': { title: 'Expenses by head', group: 'partners', icon: 'pie-chart', filters: ['from', 'to', 'project', 'client', 'head', 'partner', 'status'], desc: 'Purchase cost, expenses and undistributed costs grouped by head. Partner = who paid.' },
  receivables: { title: 'Receivables & ageing', group: 'money', icon: 'time', filters: ['to', 'project', 'client', 'status'], desc: 'Sales minus receipts per client, aged 0–30 / 31–60 / 61–90 / 90+ days (oldest invoices settled first).' },
  'bank-book': { title: 'Bank book', group: 'money', icon: 'business', filters: ['account', 'from', 'to'], company: true, desc: 'Ledger of a bank account with running balance.' },
  'cash-book': { title: 'Cash book', group: 'money', icon: 'cash', filters: ['account', 'from', 'to'], company: true, desc: 'Ledger of a cash account with running balance.' },
  transactions: { title: 'All transactions', group: 'detail', icon: 'list', filters: ['from', 'to', 'project', 'client', 'head', 'partner', 'status'], desc: 'Every entry with its project, client, partner, account, currency and status: the full journal for Excel.' },
};

const num = (key: string, label: string): Col => ({ key, label, kind: 'num' });
const sum = (rows: any[], keys: string[]) => Object.fromEntries(keys.map((k) => [k, rows.reduce((s, r) => s + (Number(r[k]) || 0), 0)]));
const n = (v: unknown) => Number(v) || 0;
/** A ranked horizontal bar chart of the biggest values (the rest summed into "Others"). */
function hbar(title: string, rows: any[], label: string, key: string, name: string, top = 8): Chart {
  const by = new Map<string, number>();
  for (const r of rows) { const l = String(r[label] ?? '—'); by.set(l, (by.get(l) ?? 0) + n(r[key])); }
  const sorted = [...by].map(([l, v]) => ({ l, v })).filter((r) => Math.abs(r.v) > 0.004).sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
  const head = sorted.slice(0, top), rest = sorted.slice(top).reduce((x, r) => x + r.v, 0);
  if (Math.abs(rest) > 0.004) head.push({ l: 'Others', v: rest });
  return { title, kind: 'hbar', labels: head.map((r) => r.l), series: [{ name, values: head.map((r) => r.v) }] };
}

export type MonthRow = { month: string; label: string; sales: number; receipts: number; purchase: number; expense: number; costs: number; net: number; undistributed: number; withdrawals: number; capital: number };
/** Totals per calendar month (SUM ... GROUP BY month in the database). */
export async function monthlyTotals(u: User, p: Filters): Promise<MonthRow[]> {
  const params: unknown[] = [];
  const where = txnWhere(u, p, params);
  const rows = await q<any>(
    `SELECT to_char(t.txn_date,'YYYY-MM') AS month,
      COALESCE(SUM(amount) FILTER (WHERE type='sale'),0) AS sales,
      COALESCE(SUM(amount) FILTER (WHERE type='receipt'),0) AS receipts,
      COALESCE(SUM(amount) FILTER (WHERE type='purchase'),0) AS purchase,
      COALESCE(SUM(amount) FILTER (WHERE type='expense'),0) AS expense,
      COALESCE(SUM(amount) FILTER (WHERE type='undistributed'),0) AS undistributed,
      COALESCE(SUM(amount) FILTER (WHERE type='withdrawal'),0) AS withdrawals,
      COALESCE(SUM(amount) FILTER (WHERE type='capital'),0) AS capital
     FROM transactions t WHERE ${where} GROUP BY 1 ORDER BY 1`, params);
  return rows.map((r) => {
    const [y, m] = r.month.split('-');
    const o = Object.fromEntries(Object.entries(r).map(([k, v]) => [k, k === 'month' ? v : n(v)])) as any;
    o.costs = o.purchase + o.expense;
    o.net = o.sales - o.costs;
    o.label = fmtDate(`${y}-${m}-01`).slice(3);
    return o as MonthRow;
  });
}

/** Fills months with no entries between the first and last month, so a chart's columns are evenly spaced. */
export function fillMonths(rows: MonthRow[], from?: string, to?: string): MonthRow[] {
  const first = from?.slice(0, 7) ?? rows[0]?.month, last = to?.slice(0, 7) ?? rows[rows.length - 1]?.month;
  if (!first || !last) return rows;
  const by = new Map(rows.map((r) => [r.month, r]));
  const out: MonthRow[] = [];
  let [y, m] = first.split('-').map(Number);
  for (let i = 0; i < 120; i++) {
    const key = `${y}-${String(m).padStart(2, '0')}`;
    out.push(by.get(key) ?? { month: key, label: fmtDate(`${key}-01`).slice(3), sales: 0, receipts: 0, purchase: 0, expense: 0, costs: 0, net: 0, undistributed: 0, withdrawals: 0, capital: 0 });
    if (key >= last) break;
    if (++m > 12) { m = 1; y++; }
  }
  return out;
}

const trendChart = (rows: MonthRow[], title = 'Income vs costs by month'): Chart => ({
  title, kind: 'bar', labels: rows.map((r) => r.label),
  series: [{ name: 'Income', values: rows.map((r) => r.sales) }, { name: 'Costs', values: rows.map((r) => r.costs) }, { name: 'Net profit', values: rows.map((r) => r.net) }],
});

async function describe(p: ReportParams) {
  const bits: string[] = [];
  if (p.from || p.to) bits.push(`${p.from ? fmtDate(p.from) : 'start'} to ${p.to ? fmtDate(p.to) : 'today'}`);
  if (p.projectId) bits.push(`Project: ${(await q<any>('SELECT name FROM projects WHERE id=$1', [p.projectId]))[0]?.name}`);
  if (p.clientId) bits.push(`Client: ${(await q<any>('SELECT name FROM clients WHERE id=$1', [p.clientId]))[0]?.name}`);
  if (p.headId) bits.push(`Head: ${(await q<any>('SELECT name FROM heads WHERE id=$1', [p.headId]))[0]?.name}`);
  if (p.partnerId) bits.push(`Partner: ${(await q<any>('SELECT name FROM partners WHERE id=$1', [p.partnerId]))[0]?.name}`);
  bits.push(p.status === 'open' ? 'Approved + PENDING entries' : p.status === 'pending' ? 'PENDING entries only' : 'Approved entries');
  return `AED · ${bits.join(' · ')}`;
}

export async function buildReport(name: string, u: User, p: ReportParams): Promise<Report> {
  const def = REPORTS[name];
  if (!def) throw new PermissionError('Unknown report.');
  if (def.company && !canSeeCompany(u)) throw new PermissionError('This report needs access to all projects.');
  const subtitle = await describe(p);
  const notes = p.status && p.status !== 'approved' ? ['Includes entries that are not yet approved.'] : [];

  if (name === 'transactions') {
    // approved by default; "open" adds pending entries; rejected and voided entries are never exported here
    const rows = (await listTxns(u, { from: p.from, to: p.to, projectId: p.projectId, clientId: p.clientId, headId: p.headId, partnerId: p.partnerId,
      status: p.status === 'pending' ? 'pending' : p.status === 'open' ? undefined : 'approved', limit: 100_000 }))
      .filter((t) => t.status === 'approved' || t.status === 'pending')
      .map((t) => ({ ...t, type: TYPE_LABELS[t.type], paid_by: t.paid_by ?? '', account: t.to_account ? `${t.account} → ${t.to_account}` : t.account }));
    return {
      title: def.title, subtitle, notes,
      tables: [{
        columns: [{ key: 'serial_no', label: 'S.No' }, { key: 'txn_date', label: 'Date', kind: 'date' }, { key: 'type', label: 'Type' }, { key: 'project', label: 'Project' },
          { key: 'particular', label: 'Particular' }, { key: 'client', label: 'Client' }, { key: 'head', label: 'Head' }, { key: 'paid_by', label: 'Paid by' },
          { key: 'partner', label: 'Partner' }, { key: 'account', label: 'Account' }, { key: 'currency', label: 'Currency' }, num('foreign_amount', 'Foreign amount'),
          { key: 'exchange_rate', label: 'Rate' }, num('amount', 'Amount (AED)'), { key: 'status', label: 'Status' }, { key: 'comments', label: 'Comments' }],
        rows, totals: { serial_no: 'Total', amount: rows.filter((r) => r.status === 'approved').reduce((x, r) => x + r.amount, 0) },
      }],
    };
  }

  if (name === 'project-pl') {
    const rows = (await projectTotals(u, p)).map((r) => ({ ...r, margin: r.sales ? (r.net_profit / r.sales) * 100 : null }));
    const params: unknown[] = [];
    const where = txnWhere(u, p, params);
    const heads = await q<any>(
      `SELECT h.name AS head, t.type, SUM(t.amount) AS amount FROM transactions t LEFT JOIN heads h ON h.id=t.head_id
        WHERE ${where} AND t.type IN ('sale','purchase','expense') GROUP BY h.name, t.type ORDER BY t.type DESC, h.name`, params);
    const keys = ['sales', 'received', 'outstanding', 'purchase', 'expense', 'costs', 'net_profit', 'undistributed'];
    const totals = sum(rows, keys);
    return {
      title: def.title, subtitle, notes,
      kpis: [{ label: 'Sales', value: totals.sales, good: 'up' }, { label: 'Costs', value: totals.costs, good: 'down' }, { label: 'Net profit', value: totals.net_profit, good: 'up' }, { label: 'Outstanding', value: totals.outstanding, good: 'down' }],
      charts: [hbar('Net profit by project', rows, 'name', 'net_profit', 'Net profit'), hbar('Costs by head', heads.filter((h) => h.type !== 'sale'), 'head', 'amount', 'Costs')],
      tables: [
        { title: 'By project', columns: [{ key: 'name', label: 'Project' }, { key: 'client', label: 'Client' }, num('sales', 'Sales'), num('received', 'Received'), num('outstanding', 'Outstanding'), num('purchase', 'Purchase cost'), num('expense', 'Expenses'), num('costs', 'Total costs'), num('net_profit', 'Net profit'), { key: 'margin', label: 'Margin %', kind: 'pct' }, num('undistributed', 'Undistributed (excl.)')],
          rows, totals: { name: 'Total', ...totals, margin: totals.sales ? (totals.net_profit / totals.sales) * 100 : null } },
        { title: 'By head', columns: [{ key: 'kind', label: 'Section' }, { key: 'head', label: 'Head' }, num('amount', 'Amount')],
          rows: heads.map((h) => ({ kind: h.type === 'sale' ? 'Income' : TYPE_LABELS[h.type], head: h.head ?? '(no head)', amount: h.amount })) },
      ],
    };
  }
  if (name === 'segment-pl') {
    const [rows, tr] = await Promise.all([projectTotals(u, { ...p, projectId: undefined }), tradingAnalysis(u, { from: p.from, to: p.to, clientId: p.clientId })]);
    const svc = rows.filter((r) => r.segment === 'service'), trd = rows.filter((r) => r.segment === 'trading');
    const add = (rs: typeof rows, k: keyof (typeof rows)[number]) => rs.reduce((x, r) => x + (Number(r[k]) || 0), 0);
    const sSales = add(svc, 'sales'), sCosts = add(svc, 'costs'), sShared = add(svc, 'shared_costs');
    const tSales = add(trd, 'sales'), tOther = add(trd, 'costs') - add(trd, 'stock_purchases');
    const line = (segment: string, sales: number, cogs: number, own: number, shared: number) => {
      const profit = sales - cogs - own - shared;
      return { segment, sales, cogs, own, shared, profit, margin: sales ? (profit / sales) * 100 : null };
    };
    const service = line('Service', sSales, 0, sCosts - sShared, sShared);
    const trading = line('Trading', tSales, tr.cogs, tOther - add(trd, 'shared_costs'), add(trd, 'shared_costs'));
    const combined = line('Combined', service.sales + trading.sales, trading.cogs, service.own + trading.own, service.shared + trading.shared);
    // a trading project's profit uses its own cost of goods sold, not the goods it bought
    const cogsBy = new Map<number, number>();
    for (const r of trd) if (r.sales) cogsBy.set(r.project_id, (await tradingAnalysis(u, { from: p.from, to: p.to, projectId: r.project_id, clientId: p.clientId })).cogs);
    const projRows = rows.filter((r) => r.sales || r.costs).map((r) => {
      const own = r.costs - r.shared_costs - r.stock_purchases;
      const cogs = cogsBy.get(r.project_id) ?? 0;
      return { segment: r.segment === 'trading' ? 'Trading' : 'Service', name: r.name, client: r.client, sales: r.sales, cogs: cogs || null, own, shared: r.shared_costs,
        stock: r.stock_purchases || null, profit: r.sales - cogs - own - r.shared_costs };
    }).sort((a, b) => (a.segment === b.segment ? 0 : a.segment === 'Service' ? -1 : 1));
    return {
      title: def.title, subtitle,
      kpis: [{ label: 'Service profit', value: service.profit, good: 'up' }, { label: 'Trading profit', value: trading.profit, good: 'up' }, { label: 'Combined profit', value: combined.profit, good: 'up' }, { label: 'Stock value', value: tr.stock_value }],
      charts: [{ title: 'Sales and profit by segment', kind: 'bar', labels: ['Service', 'Trading'], series: [{ name: 'Sales', values: [service.sales, trading.sales] }, { name: 'Costs', values: [service.sales - service.profit, trading.sales - trading.profit] }, { name: 'Profit', values: [service.profit, trading.profit] }] }],
      notes: [...notes, ...(p.status && p.status !== 'approved' ? ['Cost of goods sold always uses approved trading entries only.'] : [])],
      tables: [
        { title: 'Profit by segment', columns: [{ key: 'segment', label: 'Segment' }, num('sales', 'Sales'), num('cogs', 'Cost of goods sold'), num('own', 'Direct costs'), num('shared', 'Shared costs'), num('profit', 'Profit'), { key: 'margin', label: 'Margin %', kind: 'pct' }],
          rows: [service, trading], totals: combined },
        { title: 'By project', columns: [{ key: 'segment', label: 'Segment' }, { key: 'name', label: 'Project' }, { key: 'client', label: 'Client' }, num('sales', 'Sales'), num('cogs', 'Cost of goods sold'), num('own', 'Own costs'), num('shared', 'Share of shared costs'), num('profit', 'Profit'), num('stock', 'Goods bought (to stock)')],
          rows: projRows, totals: { segment: 'Total', ...sum(projRows, ['sales', 'cogs', 'own', 'shared', 'profit', 'stock']) } },
        { title: 'Trading stock', columns: [{ key: 'line', label: '' }, num('amount', 'AED')],
          rows: [{ line: 'Goods bought in the period', amount: tr.purchases }, { line: 'Cost of goods sold in the period', amount: tr.cogs }, { line: `Stock value on ${p.to ? fmtDate(p.to) : 'today'}`, amount: tr.stock_value }] },
      ],
    };
  }
  if (name === 'trading') {
    const tr = await tradingAnalysis(u, { from: p.from, to: p.to, projectId: p.projectId, clientId: p.clientId });
    const stock = tr.stock.filter((s) => s.qty_in || s.qty_out);
    return {
      title: def.title, subtitle: subtitle.replace(/ · (Approved \+ PENDING entries|PENDING entries only)/, ' · Approved entries'),
      notes: ['Cost of goods sold uses the moving average purchase cost of each item.'],
      kpis: [{ label: 'Trading sales', value: tr.sales, good: 'up' }, { label: 'Cost of goods sold', value: tr.cogs, good: 'down' }, { label: 'Gross profit', value: tr.gross_profit, good: 'up' }, { label: 'Stock value', value: tr.stock_value }],
      charts: [hbar('Gross profit by customer', tr.customers, 'client', 'profit', 'Gross profit')],
      tables: [
        { title: 'By customer', columns: [{ key: 'client', label: 'Customer' }, num('sales', 'Sales'), num('cogs', 'Cost of goods sold'), num('profit', 'Gross profit'), { key: 'margin', label: 'Margin %', kind: 'pct' }],
          rows: tr.customers, totals: { client: 'Total', sales: tr.sales, cogs: tr.cogs, profit: tr.gross_profit, margin: tr.sales ? (tr.gross_profit / tr.sales) * 100 : null } },
        { title: 'By item', columns: [{ key: 'item', label: 'Item' }, { key: 'qty_sold', label: 'Qty sold' }, { key: 'unit', label: 'Unit' }, num('sales', 'Sales'), num('cogs', 'Cost of goods sold'), num('profit', 'Gross profit')],
          rows: tr.items, totals: { item: 'Total', ...sum(tr.items, ['sales', 'cogs', 'profit']) } },
        { title: `Stock on ${p.to ? fmtDate(p.to) : 'today'}`, columns: [{ key: 'item', label: 'Item' }, { key: 'unit', label: 'Unit' }, { key: 'qty_in', label: 'Bought' }, { key: 'qty_out', label: 'Sold' }, { key: 'qty', label: 'In stock' }, num('avg_cost', 'Average cost'), num('value', 'Stock value')],
          rows: stock, totals: { item: 'Total', value: tr.stock_value } },
      ],
    };
  }
  if (name === 'receivables') {
    const rows = await receivables(u, p, p.to);
    const keys = ['sales', 'received', 'outstanding', 'b0_30', 'b31_60', 'b61_90', 'b90'];
    const t = sum(rows, keys);
    return {
      title: def.title, subtitle, notes,
      kpis: [{ label: 'Outstanding', value: t.outstanding, good: 'down' }, { label: '0–30 days', value: t.b0_30 }, { label: '31–90 days', value: t.b31_60 + t.b61_90, good: 'down' }, { label: 'Over 90 days', value: t.b90, good: 'down' }],
      charts: [{ title: 'Ageing', kind: 'hbar', labels: ['0–30 days', '31–60 days', '61–90 days', '90+ days'], series: [{ name: 'Outstanding', values: [t.b0_30, t.b31_60, t.b61_90, t.b90] }] }, hbar('Outstanding by client', rows, 'client', 'outstanding', 'Outstanding')],
      tables: [{ columns: [{ key: 'client', label: 'Client' }, num('sales', 'Sales'), num('received', 'Received'), num('outstanding', 'Outstanding'), num('b0_30', '0–30 days'), num('b31_60', '31–60'), num('b61_90', '61–90'), num('b90', '90+ days')],
        rows, totals: { client: 'Total', ...sum(rows, keys) } }],
    };
  }
  if (name === 'expense-by-head') {
    const params: unknown[] = [];
    const where = txnWhere(u, { ...p, partnerId: undefined }, params);
    let pw = '';
    if (p.partnerId) { params.push(p.partnerId); pw = ` AND t.paid_by='partner' AND t.partner_id=$${params.length}`; }
    const rows = await q<any>(
      `SELECT COALESCE(h.name,'(no head)') AS head,
         COALESCE(SUM(t.amount) FILTER (WHERE t.type='purchase'),0) AS purchase,
         COALESCE(SUM(t.amount) FILTER (WHERE t.type='expense'),0) AS expense,
         COALESCE(SUM(t.amount) FILTER (WHERE t.type IN ('purchase','expense')),0) AS total,
         COALESCE(SUM(t.amount) FILTER (WHERE t.type='undistributed' AND t.moved_to_txn_id IS NULL),0) AS undistributed,
         COUNT(*) AS entries
       FROM transactions t LEFT JOIN heads h ON h.id=t.head_id
       WHERE ${where}${pw} AND t.type IN ('purchase','expense','undistributed') GROUP BY 1 ORDER BY total DESC`, params);
    const t = sum(rows, ['purchase', 'expense', 'total', 'undistributed']);
    return {
      title: def.title, subtitle, notes,
      kpis: [{ label: 'Total costs', value: t.total, good: 'down' }, { label: 'Purchase cost', value: t.purchase, good: 'down' }, { label: 'Expenses', value: t.expense, good: 'down' }, { label: 'Undistributed', value: t.undistributed }],
      charts: [hbar('Costs by head', rows, 'head', 'total', 'Total')],
      tables: [{ columns: [{ key: 'head', label: 'Head' }, num('purchase', 'Purchase cost'), num('expense', 'Expenses'), num('total', 'Total (settled)'), num('undistributed', 'Undistributed'), { key: 'entries', label: 'Entries' }],
        rows, totals: { head: 'Total', ...sum(rows, ['purchase', 'expense', 'total', 'undistributed', 'entries']) } }],
    };
  }
  if (name === 'partner-settlement') {
    const { rows, total } = await partnerSettlement(u, p);
    const lines: [string, string][] = [['earnings', 'Earnings'], ['cost_share', 'Cost share'], ['net_earnings', 'Net earnings'], ['paid_personally', 'Costs paid personally'], ['capital', 'Capital invested'], ['personal_invested', 'Personal invested'], ['total_due', 'Total due'], ['withdrawn', 'Withdrawn'], ['balance', 'Balance to pay'], ['undistributed', 'Undistributed (not included)']];
    const cols: Col[] = [{ key: 'line', label: 'Line' }, ...rows.map((r) => num(`p${r.partner_id}`, r.partner))];
    if (!p.partnerId) cols.push(num('total', 'Total'));
    return {
      title: def.title, subtitle, notes,
      kpis: [{ label: 'Net earnings', value: total.net_earnings, good: 'up' }, { label: 'Total due', value: total.total_due }, { label: 'Withdrawn', value: total.withdrawn }, { label: 'Balance to pay', value: total.balance }],
      charts: [{ title: 'Due, withdrawn and balance per partner', kind: 'bar', labels: rows.map((r) => r.partner), series: [{ name: 'Total due', values: rows.map((r) => r.total_due) }, { name: 'Withdrawn', values: rows.map((r) => r.withdrawn) }, { name: 'Balance', values: rows.map((r) => r.balance) }] }],
      tables: [{ columns: cols, rows: lines.map(([k, l]) => ({ line: l, ...Object.fromEntries(rows.map((r) => [`p${r.partner_id}`, (r as any)[k]])), total: (total as any)[k] })) }],
    };
  }
  if (name === 'bank-book' || name === 'cash-book') {
    const kind = name === 'bank-book' ? 'bank' : 'cash';
    const accts = await q<any>('SELECT id, name FROM accounts WHERE kind=$1 ORDER BY name', [kind]);
    const ids = p.accountId ? accts.filter((a) => a.id === p.accountId).map((a) => a.id) : accts.map((a) => a.id);
    const tables: Table[] = [];
    for (const id of ids) {
      const led = (await accountLedger(id, p.from, p.to))!;
      const rows = led.lines.map((l) => ({ date: l.txn_date, type: TYPE_LABELS[l.type], project: l.project, particular: l.particular, party: l.party, in: l.amt_in || null, out: l.amt_out || null, balance: l.balance, rec: l.reconciled ? 'Yes' : '' }));
      tables.push({
        title: `${led.account.name} — opening ${led.opening.toFixed(2)}`,
        columns: [{ key: 'date', label: 'Date', kind: 'date' }, { key: 'type', label: 'Type' }, { key: 'project', label: 'Project' }, { key: 'particular', label: 'Particular' }, { key: 'party', label: 'Party' }, num('in', 'In'), num('out', 'Out'), num('balance', 'Balance'), { key: 'rec', label: 'Reconciled' }],
        rows, totals: { date: '', particular: 'Closing balance', ...sum(rows, ['in', 'out']), balance: led.closing },
      });
    }
    return { title: def.title, subtitle: `AED · ${p.from || p.to ? `${p.from ? fmtDate(p.from) : 'start'} to ${p.to ? fmtDate(p.to) : 'today'} · ` : ''}Approved entries`, tables };
  }
  if (name === 'monthly-summary') {
    const rows = await monthlyTotals(u, p);
    const keys = ['sales', 'receipts', 'purchase', 'expense', 'net', 'undistributed', 'withdrawals', 'capital'];
    const t = sum(rows, keys);
    return {
      title: def.title, subtitle, notes,
      kpis: [{ label: 'Sales', value: t.sales, good: 'up' }, { label: 'Costs', value: t.purchase + t.expense, good: 'down' }, { label: 'Net profit', value: t.net, good: 'up' }, { label: 'Received', value: t.receipts, good: 'up' }],
      charts: [trendChart(fillMonths(rows, p.from, p.to))],
      tables: [{ columns: [{ key: 'label', label: 'Month' }, num('sales', 'Sales'), num('receipts', 'Receipts'), num('purchase', 'Purchase'), num('expense', 'Expenses'), num('net', 'Net profit'), num('undistributed', 'Undistributed'), num('withdrawals', 'Withdrawals'), num('capital', 'Capital')],
        rows, totals: { label: 'Total', ...t } }],
    };
  }
  if (name === 'profit-loss') return profitLoss(u, p, def.title, subtitle, notes);
  throw new PermissionError('Unknown report.');
}

/**
 * Profit & Loss statement: income by head, cost of sales (purchase cost) by head, gross profit, expenses by head and
 * net profit, for the period and the previous period of the same length. Undistributed expenses are not included
 * until they are moved into Purchase or Expense (the same rule as the partner settlement).
 */
async function profitLoss(u: User, p: ReportParams, title: string, subtitle: string, notes: string[]): Promise<Report> {
  const prev = p.from && p.to ? previousRange(p.from, p.to) : null;
  const byHead = async (f: Filters) => {
    const params: unknown[] = [];
    const where = txnWhere(u, f, params);
    return q<{ type: string; head: string; amount: number }>(
      `SELECT t.type, COALESCE(h.name, '(no head)') AS head, SUM(t.amount) AS amount
         FROM transactions t LEFT JOIN heads h ON h.id = t.head_id
        WHERE ${where} AND t.type IN ('sale','purchase','expense') GROUP BY 1, 2`, params);
  };
  const [cur, before, months] = await Promise.all([byHead(p), prev ? byHead({ ...p, ...prev }) : Promise.resolve([]), monthlyTotals(u, p)]);
  const key = (r: { type: string; head: string }) => `${r.type}|${r.head}`;
  const prevBy = new Map(before.map((r) => [key(r), n(r.amount)]));
  const curBy = new Map(cur.map((r) => [key(r), n(r.amount)]));
  const heads = (type: string) => [...new Set([...cur, ...before].filter((r) => r.type === type).map((r) => r.head))]
    .map((h) => ({ head: h, amount: curBy.get(`${type}|${h}`) ?? 0, prev: prevBy.get(`${type}|${h}`) ?? 0 }))
    .sort((a, b) => b.amount - a.amount);
  const tot = (rs: { amount: number; prev: number }[]) => ({ amount: rs.reduce((x, r) => x + r.amount, 0), prev: rs.reduce((x, r) => x + r.prev, 0) });
  const income = heads('sale'), cos = heads('purchase'), exp = heads('expense');
  const ti = tot(income), tc = tot(cos), te = tot(exp);
  const gross = { amount: ti.amount - tc.amount, prev: ti.prev - tc.prev };
  const net = { amount: gross.amount - te.amount, prev: gross.prev - te.prev };
  const change = (a: number, b: number) => (Math.abs(b) > 0.004 ? ((a - b) / Math.abs(b)) * 100 : null);
  const line = (label: string, v: { amount: number; prev: number }, style?: 'section' | 'total' | 'grand') => ({
    line: label, amount: style === 'section' ? null : v.amount, prev: style === 'section' ? null : v.prev,
    change: style === 'section' ? null : change(v.amount, v.prev), share: style === 'section' || !ti.amount ? null : (v.amount / ti.amount) * 100, _style: style,
  });
  const rows = [
    line('Income', ti, 'section'), ...income.map((r) => line(`   ${r.head}`, r)), line('Total income', ti, 'total'),
    line('Cost of sales (purchase cost)', tc, 'section'), ...cos.map((r) => line(`   ${r.head}`, r)), line('Total cost of sales', tc, 'total'),
    line('Gross profit', gross, 'grand'),
    line('Expenses', te, 'section'), ...exp.map((r) => line(`   ${r.head}`, r)), line('Total expenses', te, 'total'),
  ];
  const columns: Col[] = [{ key: 'line', label: '' }, num('amount', p.from || p.to ? 'This period' : 'Amount')];
  if (prev) columns.push(num('prev', `Previous (${fmtDate(prev.from)} – ${fmtDate(prev.to)})`), { key: 'change', label: 'Change %', kind: 'pct' });
  columns.push({ key: 'share', label: '% of income', kind: 'pct' });
  const pv = (v: number) => (prev ? v : null);
  return {
    title, subtitle, notes: [...notes, 'Undistributed expenses are left out until they are moved into Purchase or Expense.'],
    kpis: [
      { label: 'Income', value: ti.amount, prev: pv(ti.prev), good: 'up' },
      { label: 'Costs', value: tc.amount + te.amount, prev: pv(tc.prev + te.prev), good: 'down' },
      { label: 'Net profit', value: net.amount, prev: pv(net.prev), good: 'up' },
      { label: 'Net margin', value: ti.amount ? (net.amount / ti.amount) * 100 : 0, prev: prev && ti.prev ? (net.prev / ti.prev) * 100 : null, kind: 'pct', good: 'up' },
    ],
    charts: [trendChart(fillMonths(months, p.from, p.to)), hbar('Where the money went', [...cos, ...exp], 'head', 'amount', 'Costs')],
    tables: [{ title: 'Statement', columns, rows, totals: { ...line('Net profit', net, 'grand'), _style: undefined } }],
  };
}

/**
 * A report, cached per access scope and filters until the books or master data change (every save, approval and
 * admin change marks them changed), so opening a report again, or exporting what is on screen, needs no database work.
 */
const _report = cached((name: string, u: User, p: ReportParams) => buildReport(name, u, p), 'books:report', [TAG.books, TAG.master]);
export const reportFor = (name: string, u: User, p: ReportParams) => _report(name, booksScope(u), p);
const _monthly = cached((u: User, p: Filters) => monthlyTotals(u, p), 'books:monthly', [TAG.books]);
export const cachedMonthlyTotals = (u: User, p: Filters) => _monthly(booksScope(u), p);
