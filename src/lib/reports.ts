import 'server-only';
import { q } from './db';
import type { User } from './types';
import { accountLedger, partnerSettlement, projectTotals, receivables, txnWhere, type Filters } from './ledger';
import { canSeeCompany } from './perms';
import { fmtDate, TYPE_LABELS } from './format';
import { PermissionError } from './errors';
import { listTxns } from './queries';

export type Col = { key: string; label: string; kind?: 'num' | 'date' | 'text' | 'pct' };
export type Table = { title?: string; columns: Col[]; rows: Record<string, any>[]; totals?: Record<string, any> };
export type Report = { title: string; subtitle: string; tables: Table[]; notes?: string[] };
export type ReportParams = Filters & { accountId?: number };

export const REPORTS: Record<string, { title: string; filters: string[]; company?: boolean; desc: string }> = {
  'project-pl': { title: 'Project P&L', filters: ['from', 'to', 'project', 'client', 'status'], desc: 'Sales, costs and net profit per project, with costs by head.' },
  receivables: { title: 'Client receivables & ageing', filters: ['to', 'project', 'client', 'status'], desc: 'Sales minus receipts per client, aged 0–30 / 31–60 / 61–90 / 90+ days (oldest invoices settled first).' },
  'expense-by-head': { title: 'Expense by head', filters: ['from', 'to', 'project', 'client', 'head', 'partner', 'status'], desc: 'Purchase cost, expenses and undistributed costs grouped by head. Partner = who paid.' },
  'partner-settlement': { title: 'Partner settlement', filters: ['from', 'to', 'project', 'client', 'partner', 'status'], desc: 'Earnings, cost share, personal invested, total due, withdrawn and balance to pay.' },
  'bank-book': { title: 'Bank book', filters: ['account', 'from', 'to'], company: true, desc: 'Ledger of a bank account with running balance.' },
  'cash-book': { title: 'Cash book', filters: ['account', 'from', 'to'], company: true, desc: 'Ledger of a cash account with running balance.' },
  transactions: { title: 'Transactions (all entries)', filters: ['from', 'to', 'project', 'client', 'head', 'partner', 'status'], desc: 'Every entry with its project, client, partner, account, currency and status: the full journal for Excel.' },
  'monthly-summary': { title: 'Monthly summary', filters: ['from', 'to', 'project', 'client', 'status'], desc: 'Sales, receipts, costs, withdrawals and capital per month.' },
};

const num = (key: string, label: string): Col => ({ key, label, kind: 'num' });
const sum = (rows: any[], keys: string[]) => Object.fromEntries(keys.map((k) => [k, rows.reduce((s, r) => s + (Number(r[k]) || 0), 0)]));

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
      tables: [
        { title: 'By project', columns: [{ key: 'name', label: 'Project' }, { key: 'client', label: 'Client' }, num('sales', 'Sales'), num('received', 'Received'), num('outstanding', 'Outstanding'), num('purchase', 'Purchase cost'), num('expense', 'Expenses'), num('costs', 'Total costs'), num('net_profit', 'Net profit'), { key: 'margin', label: 'Margin %', kind: 'pct' }, num('undistributed', 'Undistributed (excl.)')],
          rows, totals: { name: 'Total', ...totals, margin: totals.sales ? (totals.net_profit / totals.sales) * 100 : null } },
        { title: 'By head', columns: [{ key: 'kind', label: 'Section' }, { key: 'head', label: 'Head' }, num('amount', 'Amount')],
          rows: heads.map((h) => ({ kind: h.type === 'sale' ? 'Income' : TYPE_LABELS[h.type], head: h.head ?? '(no head)', amount: h.amount })) },
      ],
    };
  }
  if (name === 'receivables') {
    const rows = await receivables(u, p, p.to);
    const keys = ['sales', 'received', 'outstanding', 'b0_30', 'b31_60', 'b61_90', 'b90'];
    return {
      title: def.title, subtitle, notes,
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
    return {
      title: def.title, subtitle, notes,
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
    for (const r of rows) {
      r.net = r.sales - r.purchase - r.expense;
      const [y, m] = r.month.split('-');
      r.month_label = fmtDate(`${y}-${m}-01`).slice(3);
    }
    const keys = ['sales', 'receipts', 'purchase', 'expense', 'net', 'undistributed', 'withdrawals', 'capital'];
    return {
      title: def.title, subtitle, notes,
      tables: [{ columns: [{ key: 'month_label', label: 'Month' }, num('sales', 'Sales'), num('receipts', 'Receipts'), num('purchase', 'Purchase'), num('expense', 'Expenses'), num('net', 'Net profit'), num('undistributed', 'Undistributed'), num('withdrawals', 'Withdrawals'), num('capital', 'Capital')],
        rows, totals: { month_label: 'Total', ...sum(rows, keys) } }],
    };
  }
  throw new PermissionError('Unknown report.');
}
