import 'server-only';
import { q } from './db';
import type { User } from './types';
import { projectFilter } from './perms';
import type { TxnRow } from '@/components/ui';

export const TXN_SELECT = `
  SELECT t.*, p.name AS project, COALESCE(c.name, pc.name) AS client, h.name AS head, pa.name AS partner,
         a.name AS account, ta.name AS to_account, u.name AS creator,
         (SELECT json_agg(json_build_object('partner_id', s.partner_id, 'short_name', sp.short_name, 'share_pct', s.share_pct, 'amount', s.amount) ORDER BY sp.sort_order)
            FROM transaction_shares s JOIN partners sp ON sp.id = s.partner_id WHERE s.transaction_id = t.id) AS shares
    FROM transactions t
    LEFT JOIN projects p ON p.id = t.project_id
    LEFT JOIN clients c ON c.id = t.client_id
    LEFT JOIN clients pc ON pc.id = p.client_id AND t.type IN ('sale','receipt')
    LEFT JOIN heads h ON h.id = t.head_id
    LEFT JOIN partners pa ON pa.id = t.partner_id
    LEFT JOIN accounts a ON a.id = t.account_id
    LEFT JOIN accounts ta ON ta.id = t.to_account_id
    LEFT JOIN users u ON u.id = t.created_by`;

export type ListFilters = {
  type?: string; status?: string; projectId?: number; from?: string; to?: string; partnerId?: number; headId?: number;
  clientId?: number; createdBy?: number; text?: string; limit?: number;
};

export async function listTxns(u: User, f: ListFilters): Promise<TxnRow[]> {
  const params: unknown[] = [];
  const w: string[] = [projectFilter(u, 't.project_id', params)];
  const add = (sql: string, v: unknown) => { params.push(v); w.push(sql.replace('?', `$${params.length}`)); };
  if (f.type) add('t.type = ?', f.type);
  if (f.status) add('t.status = ?', f.status);
  else w.push(`t.status <> 'voided'`);
  if (f.projectId) add('t.project_id = ?', f.projectId);
  if (f.from) add('t.txn_date >= ?', f.from);
  if (f.to) add('t.txn_date <= ?', f.to);
  if (f.partnerId) add('t.partner_id = ?', f.partnerId);
  if (f.headId) add('t.head_id = ?', f.headId);
  if (f.clientId) add('COALESCE(t.client_id, p.client_id) = ?', f.clientId);
  if (f.createdBy) add('t.created_by = ?', f.createdBy);
  if (f.text) { params.push(`%${f.text}%`); w.push(`(t.particular ILIKE $${params.length} OR t.comments ILIKE $${params.length})`); }
  params.push(f.limit ?? 500);
  return q<TxnRow>(`${TXN_SELECT} WHERE ${w.join(' AND ')} ORDER BY t.txn_date, t.serial_no, t.id LIMIT $${params.length}`, params);
}

export async function lookups(u: User) {
  const params: unknown[] = [];
  const pf = projectFilter(u, 'p.id', params);
  const [projects, clients, heads, partners, accounts, shares] = await Promise.all([
    q<any>(`SELECT p.id, p.code, p.name, p.client_id, p.status FROM projects p WHERE ${pf} ORDER BY p.status, p.name`, params),
    q<any>('SELECT id, name, active FROM clients ORDER BY name'),
    q<any>('SELECT id, name, category, active FROM heads ORDER BY category, name'),
    q<any>('SELECT id, name, short_name, active FROM partners ORDER BY sort_order, id'),
    q<any>('SELECT id, name, kind, active FROM accounts ORDER BY kind, name'),
    q<any>('SELECT project_id, partner_id, sales_pct, cost_pct FROM project_partner_shares'),
  ]);
  return { projects, clients, heads, partners, accounts, shares };
}
