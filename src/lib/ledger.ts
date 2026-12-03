import 'server-only';
import { q } from './db';
import type { User } from './types';
import { projectFilter } from './perms';

export type Filters = {
  from?: string;
  to?: string;
  projectId?: number;
  clientId?: number;
  headId?: number;
  partnerId?: number;
  status?: 'approved' | 'pending' | 'open'; // open = approved + pending
};

/** WHERE clause for transactions aliased `t`. Only APPROVED entries unless asked otherwise. */
export function txnWhere(u: User, f: Filters, params: unknown[], alias = 't'): string {
  const w: string[] = [];
  const st = f.status ?? 'approved';
  if (st === 'approved') w.push(`${alias}.status = 'approved'`);
  else if (st === 'pending') w.push(`${alias}.status = 'pending'`);
  else w.push(`${alias}.status IN ('approved','pending')`);
  if (f.from) { params.push(f.from); w.push(`${alias}.txn_date >= $${params.length}`); }
  if (f.to) { params.push(f.to); w.push(`${alias}.txn_date <= $${params.length}`); }
  if (f.projectId) { params.push(f.projectId); w.push(`${alias}.project_id = $${params.length}`); }
  if (f.clientId) { params.push(f.clientId); w.push(`(${alias}.client_id = $${params.length} OR ${alias}.project_id IN (SELECT id FROM projects WHERE client_id = $${params.length}))`); }
  if (f.headId) { params.push(f.headId); w.push(`${alias}.head_id = $${params.length}`); }
  w.push(projectFilter(u, `${alias}.project_id`, params));
  return w.join(' AND ');
}

export type PartnerSettlement = {
  partner_id: number;
  partner: string;
  earnings: number;
  cost_share: number;
  net_earnings: number;
  paid_personally: number;
  capital: number;
  personal_invested: number;
  total_due: number;
  withdrawn: number;
  balance: number;
  undistributed: number; // paid by this partner, awaiting agreement (not in settlement)
};

/**
 * Partner settlement, exactly as the workbook Overview:
 *   Earnings          = Σ sale amount × partner share %
 *   Cost share        = Σ (purchase + expense) × partner cost share %
 *   Net earnings      = Earnings − Cost share
 *   Personal invested = costs the partner paid personally + capital invested
 *   Total due         = Net earnings + Personal invested
 *   Balance to pay    = Total due − Withdrawn
 * Undistributed expenses are reported separately and excluded.
 */
export async function partnerSettlement(u: User, f: Filters = {}): Promise<{ rows: PartnerSettlement[]; total: PartnerSettlement }> {
  const params: unknown[] = [];
  const where = txnWhere(u, f, params);
  const partnerCond = f.partnerId ? `WHERE p.id = ${Number(f.partnerId)}` : '';
  const rows = await q<PartnerSettlement>(
    `WITH t AS (SELECT t.* FROM transactions t WHERE ${where})
     SELECT p.id AS partner_id, p.name AS partner,
       COALESCE((SELECT SUM(s.amount) FROM t JOIN transaction_shares s ON s.transaction_id=t.id WHERE t.type='sale' AND s.partner_id=p.id),0) AS earnings,
       COALESCE((SELECT SUM(s.amount) FROM t JOIN transaction_shares s ON s.transaction_id=t.id WHERE t.type IN ('purchase','expense') AND s.partner_id=p.id),0) AS cost_share,
       COALESCE((SELECT SUM(t.amount) FROM t WHERE t.type IN ('purchase','expense') AND t.paid_by='partner' AND t.partner_id=p.id),0) AS paid_personally,
       COALESCE((SELECT SUM(t.amount) FROM t WHERE t.type='capital' AND t.partner_id=p.id),0) AS capital,
       COALESCE((SELECT SUM(t.amount) FROM t WHERE t.type='withdrawal' AND t.partner_id=p.id),0) AS withdrawn,
       COALESCE((SELECT SUM(t.amount) FROM t WHERE t.type='undistributed' AND t.moved_to_txn_id IS NULL AND t.partner_id=p.id),0) AS undistributed
     FROM partners p ${partnerCond}
     ORDER BY p.sort_order, p.id`,
    params,
  );
  const total: PartnerSettlement = {
    partner_id: 0, partner: 'Total', earnings: 0, cost_share: 0, net_earnings: 0, paid_personally: 0, capital: 0,
    personal_invested: 0, total_due: 0, withdrawn: 0, balance: 0, undistributed: 0,
  };
  for (const r of rows) {
    r.net_earnings = r.earnings - r.cost_share;
    r.personal_invested = r.paid_personally + r.capital;
    r.total_due = r.net_earnings + r.personal_invested;
    r.balance = r.total_due - r.withdrawn;
    for (const k of Object.keys(total) as (keyof PartnerSettlement)[]) {
      if (typeof r[k] === 'number' && k !== 'partner_id') (total as any)[k] += r[k] as number;
    }
  }
  return { rows, total };
}

export type ProjectTotals = {
  project_id: number;
  code: string;
  name: string;
  client: string | null;
  status: string;
  sales: number;
  received: number;
  outstanding: number;
  purchase: number;
  expense: number;
  costs: number;
  net_profit: number;
  undistributed: number;
  withdrawn: number;
  capital: number;
  costs_company: number;
  inflow: number;
  outflow: number;
  cash_balance: number;
  pending: number;
};

export async function projectTotals(u: User, f: Filters = {}): Promise<ProjectTotals[]> {
  const params: unknown[] = [];
  const where = txnWhere(u, { ...f, projectId: undefined }, params);
  const pw: string[] = [projectFilter(u, 'p.id', params)];
  if (f.projectId) { params.push(f.projectId); pw.push(`p.id = $${params.length}`); }
  if (f.clientId) { params.push(f.clientId); pw.push(`p.client_id = $${params.length}`); }
  const rows = await q<ProjectTotals>(
    `WITH t AS (SELECT t.* FROM transactions t WHERE ${where})
     SELECT p.id AS project_id, p.code, p.name, c.name AS client, p.status,
       COALESCE(SUM(t.amount) FILTER (WHERE t.type='sale'),0) AS sales,
       COALESCE(SUM(t.amount) FILTER (WHERE t.type='receipt'),0) AS received,
       COALESCE(SUM(t.amount) FILTER (WHERE t.type='purchase'),0) AS purchase,
       COALESCE(SUM(t.amount) FILTER (WHERE t.type='expense'),0) AS expense,
       COALESCE(SUM(t.amount) FILTER (WHERE t.type='undistributed' AND t.moved_to_txn_id IS NULL),0) AS undistributed,
       COALESCE(SUM(t.amount) FILTER (WHERE t.type='withdrawal'),0) AS withdrawn,
       COALESCE(SUM(t.amount) FILTER (WHERE t.type='capital'),0) AS capital,
       COALESCE(SUM(t.amount) FILTER (WHERE t.type IN ('purchase','expense') AND t.paid_by='company'),0) AS costs_company,
       (SELECT COUNT(*) FROM transactions x WHERE x.project_id=p.id AND x.status='pending') AS pending
     FROM projects p
     LEFT JOIN clients c ON c.id = p.client_id
     LEFT JOIN t ON t.project_id = p.id
     WHERE ${pw.join(' AND ')}
     GROUP BY p.id, c.name
     ORDER BY p.status, p.name`,
    params,
  );
  for (const r of rows) {
    r.outstanding = r.sales - r.received;
    r.costs = r.purchase + r.expense;
    r.net_profit = r.sales - r.costs;
    r.inflow = r.capital + r.received;
    r.outflow = r.withdrawn + r.costs_company;
    r.cash_balance = r.inflow - r.outflow;
  }
  return rows;
}

export type AccountBalance = {
  id: number; name: string; kind: string; bank_name: string | null; account_no: string | null;
  opening_balance: number; opening_date: string; active: boolean;
  money_in: number; money_out: number; balance: number; unreconciled: number;
};

/** Company money movements (approved only). Costs a partner paid personally never touch company accounts. */
const MOVEMENTS_SQL = `
  SELECT t.id, t.txn_date, t.type, t.project_id, t.particular, t.comments, t.reconciled, t.partner_id, t.client_id, t.serial_no,
         t.account_id AS acct, t.amount AS amt_in, 0::numeric AS amt_out
    FROM transactions t WHERE t.status='approved' AND t.type IN ('receipt','capital') AND t.account_id IS NOT NULL
  UNION ALL
  SELECT t.id, t.txn_date, t.type, t.project_id, t.particular, t.comments, t.reconciled, t.partner_id, t.client_id, t.serial_no,
         t.to_account_id, t.amount, 0
    FROM transactions t WHERE t.status='approved' AND t.type='transfer'
  UNION ALL
  SELECT t.id, t.txn_date, t.type, t.project_id, t.particular, t.comments, t.reconciled, t.partner_id, t.client_id, t.serial_no,
         t.account_id, 0, t.amount
    FROM transactions t WHERE t.status='approved' AND t.account_id IS NOT NULL AND
         (t.type IN ('withdrawal','transfer') OR (t.type IN ('purchase','expense','undistributed') AND t.paid_by='company'))`;

export async function accountBalances(): Promise<AccountBalance[]> {
  return q<AccountBalance>(
    `WITH m AS (${MOVEMENTS_SQL})
     SELECT a.*, COALESCE(SUM(m.amt_in),0) AS money_in, COALESCE(SUM(m.amt_out),0) AS money_out,
            a.opening_balance + COALESCE(SUM(m.amt_in),0) - COALESCE(SUM(m.amt_out),0) AS balance,
            COUNT(m.id) FILTER (WHERE NOT m.reconciled) AS unreconciled
       FROM accounts a LEFT JOIN m ON m.acct = a.id
      GROUP BY a.id ORDER BY a.kind, a.name`,
  );
}

export type LedgerLine = {
  id: number; txn_date: string; type: string; project: string | null; particular: string | null; comments: string | null;
  party: string | null; amt_in: number; amt_out: number; balance: number; reconciled: boolean; serial_no: number | null;
};

export async function accountLedger(accountId: number, from?: string, to?: string) {
  const acct = (await q<any>('SELECT * FROM accounts WHERE id=$1', [accountId]))[0];
  if (!acct) return null;
  const lines = await q<LedgerLine>(
    `WITH m AS (${MOVEMENTS_SQL})
     SELECT m.id, m.txn_date, m.type, p.name AS project, m.particular, m.comments, m.reconciled, m.serial_no,
            COALESCE(pa.name, c.name) AS party, m.amt_in, m.amt_out
       FROM m LEFT JOIN projects p ON p.id=m.project_id
              LEFT JOIN partners pa ON pa.id=m.partner_id
              LEFT JOIN clients c ON c.id=m.client_id
      WHERE m.acct=$1 ORDER BY m.txn_date, m.id`,
    [accountId],
  );
  let bal = acct.opening_balance as number;
  let opening = bal;
  const out: LedgerLine[] = [];
  for (const l of lines) {
    bal += l.amt_in - l.amt_out;
    l.balance = bal;
    if (from && l.txn_date < from) { opening = bal; continue; }
    if (to && l.txn_date > to) continue;
    out.push(l);
  }
  return { account: acct, opening, lines: out, closing: out.length ? out[out.length - 1].balance : opening };
}

export type Receivable = { client_id: number; client: string; sales: number; received: number; outstanding: number;
  b0_30: number; b31_60: number; b61_90: number; b90: number };

/** Receivables per client with FIFO ageing (receipts settle the oldest invoices first). */
export async function receivables(u: User, f: Filters = {}, asOf?: string): Promise<Receivable[]> {
  const params: unknown[] = [];
  const where = txnWhere(u, { ...f, from: undefined }, params);
  const rows = await q<any>(
    `SELECT COALESCE(t.client_id, p.client_id) AS client_id, c.name AS client, t.type, t.txn_date, t.amount
       FROM transactions t LEFT JOIN projects p ON p.id=t.project_id
       LEFT JOIN clients c ON c.id = COALESCE(t.client_id, p.client_id)
      WHERE ${where} AND t.type IN ('sale','receipt') AND COALESCE(t.client_id, p.client_id) IS NOT NULL
      ORDER BY t.txn_date, t.id`,
    params,
  );
  const ref = new Date((asOf || f.to || new Date().toISOString().slice(0, 10)) + 'T00:00:00Z').getTime();
  const by = new Map<number, { client: string; sales: { d: string; a: number }[]; rec: number }>();
  for (const r of rows) {
    const e = by.get(r.client_id) ?? { client: r.client as string, sales: [] as { d: string; a: number }[], rec: 0 };
    if (r.type === 'sale') e.sales.push({ d: r.txn_date, a: r.amount });
    else e.rec += r.amount;
    by.set(r.client_id, e);
  }
  const out: Receivable[] = [];
  for (const [client_id, e] of by) {
    const sales = e.sales.reduce((s, x) => s + x.a, 0);
    const res: Receivable = { client_id, client: e.client, sales, received: e.rec, outstanding: sales - e.rec, b0_30: 0, b31_60: 0, b61_90: 0, b90: 0 };
    let left = e.rec;
    for (const s of e.sales) {
      const open = Math.max(0, s.a - left);
      left = Math.max(0, left - s.a);
      if (open <= 0.000001) continue;
      const days = Math.floor((ref - new Date(s.d + 'T00:00:00Z').getTime()) / 86400000);
      if (days <= 30) res.b0_30 += open; else if (days <= 60) res.b31_60 += open; else if (days <= 90) res.b61_90 += open; else res.b90 += open;
    }
    out.push(res);
  }
  return out.sort((a, b) => b.outstanding - a.outstanding);
}

export async function pendingCount(u: User): Promise<number> {
  const params: unknown[] = [];
  const pf = projectFilter(u, 't.project_id', params);
  const r = await q<{ n: number }>(`SELECT COUNT(*)::int AS n FROM transactions t WHERE t.status='pending' AND ${pf}`, params);
  return r[0].n;
}
