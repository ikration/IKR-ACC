import 'server-only';
import { q } from './db';
import type { User } from './types';
import { projectFilter } from './perms';
import { booksScope, cached, TAG } from './cache';
import type { TxnRow } from '@/components/ui';

/** Rows per page in every entries table. */
export const PAGE_SIZE = 50;

/**
 * Selects transactions with every name joined in one query (no query per row). `source` is the table, or a subquery
 * returning rows of `transactions`, so a page of 50 can be picked first and only those rows get joined.
 */
export const txnSelect = (source: string) => `
  SELECT t.*, p.name AS project, COALESCE(c.name, pc.name) AS client, h.name AS head, pa.name AS partner,
         a.name AS account, ta.name AS to_account, u.name AS creator, sh.shares
    FROM ${source} t
    LEFT JOIN projects p ON p.id = t.project_id
    LEFT JOIN clients c ON c.id = t.client_id
    LEFT JOIN clients pc ON pc.id = p.client_id AND t.type IN ('sale','receipt')
    LEFT JOIN heads h ON h.id = t.head_id
    LEFT JOIN partners pa ON pa.id = t.partner_id
    LEFT JOIN accounts a ON a.id = t.account_id
    LEFT JOIN accounts ta ON ta.id = t.to_account_id
    LEFT JOIN users u ON u.id = t.created_by
    LEFT JOIN LATERAL (
      SELECT json_agg(json_build_object('partner_id', s.partner_id, 'short_name', sp.short_name, 'share_pct', s.share_pct, 'amount', s.amount) ORDER BY sp.sort_order) AS shares
        FROM transaction_shares s JOIN partners sp ON sp.id = s.partner_id WHERE s.transaction_id = t.id) sh ON TRUE`;

export const TXN_SELECT = txnSelect('transactions');

export type ListFilters = {
  type?: string; status?: string; projectId?: number; from?: string; to?: string; partnerId?: number; headId?: number;
  clientId?: number; accountId?: number; createdBy?: number; text?: string; limit?: number;
  /** server-side sort: date (default), amount or serial number, ascending or descending */
  sort?: 'date' | 'amount' | 'serial'; dir?: 'asc' | 'desc';
};

const ORDER = 't.txn_date, t.serial_no, t.id';
const orderBy = (f: ListFilters) => {
  const d = f.dir === 'desc' ? 'DESC' : 'ASC';
  if (f.sort === 'amount') return `t.amount ${d}, t.id ${d}`;
  if (f.sort === 'serial') return `t.serial_no ${d}, t.id ${d}`;
  return `t.txn_date ${d}, t.serial_no ${d}, t.id ${d}`;
};
const TYPE_WORDS: Record<string, string> = {
  sale: 'sale sales', receipt: 'receipt receipts', purchase: 'purchase cost', expense: 'expense expenses', undistributed: 'undistributed additional',
  withdrawal: 'withdrawal withdrawals', capital: 'capital invested investment', transfer: 'transfer bank cash',
};

/** Escapes % and _ so a search for "50%" matches the text literally. */
const likeText = (v: string) => `%${v.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;

/** WHERE clause for transactions aliased `t` (no joins needed). */
function listWhere(u: User, f: ListFilters, params: unknown[]): string {
  const w: string[] = [projectFilter(u, 't.project_id', params)];
  const add = (sql: string, v: unknown) => { params.push(v); w.push(sql.replaceAll('?', `$${params.length}`)); };
  if (f.type) add('t.type = ?', f.type);
  if (f.status) add('t.status = ?', f.status);
  else w.push(`t.status <> 'voided'`);
  if (f.projectId) add('t.project_id = ?', f.projectId);
  if (f.from) add('t.txn_date >= ?', f.from);
  if (f.to) add('t.txn_date <= ?', f.to);
  if (f.partnerId) add('t.partner_id = ?', f.partnerId);
  if (f.headId) add('t.head_id = ?', f.headId);
  if (f.clientId) add('(t.client_id = ? OR (t.client_id IS NULL AND t.project_id IN (SELECT id FROM projects WHERE client_id = ?)))', f.clientId);
  if (f.accountId) add('(t.account_id = ? OR t.to_account_id = ?)', f.accountId);
  if (f.createdBy) add('t.created_by = ?', f.createdBy);
  if (f.text) {
    // one box searches the particular, comments, method, customer, project, partner, account, head, type,
    // entry number and date; names are matched in their (small, indexed) tables, not per row
    const t = f.text.trim();
    params.push(likeText(t));
    const p = `$${params.length}`;
    const ors = [
      `t.particular ILIKE ${p}`, `t.comments ILIKE ${p}`, `t.method ILIKE ${p}`,
      `t.project_id IN (SELECT id FROM projects WHERE name ILIKE ${p} OR code ILIKE ${p})`,
      `t.partner_id IN (SELECT id FROM partners WHERE name ILIKE ${p} OR short_name ILIKE ${p})`,
      `t.account_id IN (SELECT id FROM accounts WHERE name ILIKE ${p})`,
      `t.head_id IN (SELECT id FROM heads WHERE name ILIKE ${p})`,
      `t.client_id IN (SELECT id FROM clients WHERE name ILIKE ${p})`,
      `(t.client_id IS NULL AND t.project_id IN (SELECT pp.id FROM projects pp JOIN clients cc ON cc.id = pp.client_id WHERE cc.name ILIKE ${p}))`,
    ];
    const types = Object.entries(TYPE_WORDS).filter(([, words]) => words.split(' ').some((x) => x.startsWith(t.toLowerCase()))).map(([k]) => k);
    if (t.length >= 3 && types.length) { params.push(types); ors.push(`t.type = ANY($${params.length}::text[])`); }
    const num = t.replace(/^#/, '');
    if (/^\d{1,9}$/.test(num)) { params.push(Number(num)); ors.push(`t.serial_no = $${params.length}`, `t.id = $${params.length}`); }
    const dm = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/) ?? t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (dm) {
      const iso = dm[1].length === 4 ? `${dm[1]}-${dm[2]}-${dm[3]}` : `${dm[3]}-${dm[2].padStart(2, '0')}-${dm[1].padStart(2, '0')}`;
      if (!Number.isNaN(Date.parse(iso))) { params.push(iso); ors.push(`t.txn_date = $${params.length}::date`); }
    }
    w.push(`(${ors.join(' OR ')})`);
  }
  return w.join(' AND ');
}

/** Up to `limit` rows (default 500), for reports and partner pages. */
export async function listTxns(u: User, f: ListFilters): Promise<TxnRow[]> {
  const params: unknown[] = [];
  const where = listWhere(u, f, params);
  params.push(f.limit ?? 500);
  return q<TxnRow>(
    `${txnSelect(`(SELECT t.* FROM transactions t WHERE ${where} ORDER BY ${ORDER} LIMIT $${params.length})`)} ORDER BY ${ORDER}`, params);
}

export type TxnPage = {
  rows: TxnRow[]; page: number; pages: number; count: number;
  /** totals over every matching row, not just this page */
  approvedTotal: number; shareTotals: Record<number, number>;
};

/** One page of transactions, filtered, searched and totalled in the database. */
async function pageTxnsQ(u: User, f: ListFilters, page = 1, opts: { shares?: boolean } = {}): Promise<TxnPage> {
  const params: unknown[] = [];
  const where = listWhere(u, f, params);
  const p = Math.max(1, Math.floor(page) || 1);
  // count, totals and the page itself run side by side (3 pooled connections, one round trip of wall time)
  const [sum, shares, rows] = await Promise.all([
    q<{ n: number; total: number }>(
      `SELECT COUNT(*)::int AS n, COALESCE(SUM(t.amount) FILTER (WHERE t.status = 'approved'), 0) AS total FROM transactions t WHERE ${where}`, params),
    opts.shares
      ? q<{ partner_id: number; amt: number }>(
        `SELECT s.partner_id, SUM(s.amount) AS amt FROM transaction_shares s JOIN transactions t ON t.id = s.transaction_id
          WHERE ${where} AND t.status = 'approved' GROUP BY s.partner_id`, params)
      : Promise.resolve([]),
    q<TxnRow>(
      `${txnSelect(`(SELECT t.* FROM transactions t WHERE ${where} ORDER BY ${orderBy(f)} LIMIT ${PAGE_SIZE} OFFSET $${params.length + 1})`)} ORDER BY ${orderBy(f)}`,
      [...params, (p - 1) * PAGE_SIZE]),
  ]);
  const count = sum[0].n;
  return {
    rows, page: p, pages: Math.max(1, Math.ceil(count / PAGE_SIZE)), count, approvedTotal: sum[0].total,
    shareTotals: Object.fromEntries(shares.map((s) => [s.partner_id, s.amt])),
  };
}

/** All master data in one cached read; refreshed when an admin changes it (see lib/cache). */
export const masterData = cached(async () => {
  const [projects, clients, heads, partners, accounts, shares] = await Promise.all([
    q<any>(`SELECT p.id, p.code, p.name, p.client_id, p.status, p.segment FROM projects p ORDER BY p.status, p.name`),
    q<any>('SELECT id, name, active FROM clients ORDER BY name'),
    q<any>('SELECT id, name, category, active FROM heads ORDER BY category, name'),
    q<any>('SELECT id, name, short_name, active, sort_order FROM partners ORDER BY sort_order, id'),
    q<any>('SELECT id, name, kind, active FROM accounts ORDER BY kind, name'),
    q<any>('SELECT project_id, partner_id, sales_pct, cost_pct FROM project_partner_shares'),
  ]);
  return { projects, clients, heads, partners, accounts, shares };
}, 'master-data', [TAG.master]);

export async function lookups(u: User) {
  const m = await masterData();
  const projects = u.restrictProjects ? m.projects.filter((p: any) => u.projectIds.includes(p.id)) : m.projects;
  return { ...m, projects };
}

const _pg = cached((u: User, f: ListFilters, page: number, opts: { shares?: boolean }) => pageTxnsQ(u, f, page, opts), 'books:page', [TAG.books]);
/** One page of entries (cached like the totals; createdBy filters are per user and part of the key). */
export const pageTxns = (u: User, f: ListFilters, page = 1, opts: { shares?: boolean } = {}) => _pg(booksScope(u), f, page, opts);
