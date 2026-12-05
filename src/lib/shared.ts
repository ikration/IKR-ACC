import 'server-only';
import { q, q1, tx } from './db';
import { normalise, insertTxn, saveFiles, approveEntry, approveInTx, type EntryInput } from './txn';
import { ValidationError } from './errors';
import { assert, canMake, canSeeProject, autoApproves } from './perms';
import type { User } from './types';
import { r2 } from './format';
import { splitAmount, type SplitMethod } from './split';

export type SharedCostInput = Omit<EntryInput, 'project_id' | 'client_id' | 'shares' | 'to_account_id'> & {
  split_method: SplitMethod;
  parts: { project_id: number; value: number }[];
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

export function parseSharedForm(fd: FormData): SharedCostInput {
  const method = String(fd.get('split_method') || 'equal') as SplitMethod;
  const parts: { project_id: number; value: number }[] = [];
  for (const v of fd.getAll('project')) {
    const id = Number(v);
    if (!Number.isInteger(id) || id <= 0 || parts.some((p) => p.project_id === id)) continue;
    parts.push({ project_id: id, value: num(fd.get(`value_${id}`)) ?? 0 });
  }
  return {
    type: String(fd.get('type') || 'expense'),
    txn_date: String(fd.get('txn_date') || ''),
    particular: str(fd.get('particular')),
    head_id: num(fd.get('head_id')),
    currency: (str(fd.get('currency')) || 'AED').toUpperCase(),
    foreign_amount: num(fd.get('foreign_amount')),
    exchange_rate: num(fd.get('exchange_rate')),
    amount: num(fd.get('amount')) ?? 0,
    paid_by: (str(fd.get('paid_by')) as any) || null,
    partner_id: num(fd.get('partner_id')),
    method: str(fd.get('method')),
    account_id: num(fd.get('account_id')),
    comments: str(fd.get('comments')),
    split_method: ['equal', 'percent', 'amount'].includes(method) ? method : 'equal',
    parts,
  };
}

/**
 * Saves a shared cost: one header plus one PENDING purchase/expense per project, each with that project's share
 * and the project's default partner cost split. All or nothing. Returns the header id.
 */
export async function createSharedCost(u: User, i: SharedCostInput, files: File[] = [], requestKey?: string | null): Promise<number> {
  assert(canMake(u), 'Only makers can create entries.');
  if (i.type !== 'purchase' && i.type !== 'expense') throw new ValidationError('A shared cost is a Purchase Cost or an Expense.');
  const foreign = !!i.currency && i.currency !== 'AED';
  if (foreign && !(i.exchange_rate && i.exchange_rate > 0)) throw new ValidationError('Enter the exchange rate to AED.');
  const total = r2(foreign ? i.foreign_amount ?? 0 : i.amount);
  const sp = splitAmount(total, i.split_method, i.parts.map((p) => p.value));
  if ('error' in sp) throw new ValidationError(sp.error);
  for (const p of i.parts) assert(canSeeProject(u, p.project_id), 'You do not have access to one of the chosen projects.');

  // validate every part with the normal entry rules (head, who paid, project open, partner split)
  const totalAed = foreign ? r2(total * i.exchange_rate!) : total;
  const rows: Awaited<ReturnType<typeof normalise>>[] = [];
  for (let k = 0; k < i.parts.length; k++) {
    const part = sp.parts[k];
    const input: EntryInput = {
      ...i, project_id: i.parts[k].project_id, client_id: null, to_account_id: null, shares: [],
      amount: foreign ? 0 : part, foreign_amount: foreign ? part : null,
    };
    const n = await normalise(input);
    if (n.project?.status === 'closed') throw new ValidationError(`${n.project.name} is closed. An admin can reactivate it on the project's Settings tab.`);
    rows.push(n);
  }
  // in AED the parts must also add up exactly to the bill: the last part takes the rounding cent
  if (foreign) {
    const last = rows[rows.length - 1];
    last.row.amount = r2(totalAed - rows.slice(0, -1).reduce((s, r) => s + r.row.amount, 0));
    last.shares = last.shares.map((s) => ({ ...s, amount: (last.row.amount * s.share_pct) / 100 }));
  }
  const key = requestKey && /^[\w:-]{8,100}$/.test(requestKey) ? requestKey : null;

  return tx(async (c) => {
    const h = await q1<{ id: number }>(
      `INSERT INTO shared_costs(txn_date, particular, type, split_method, currency, foreign_amount, exchange_rate, amount, comments, created_by, request_key)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       ON CONFLICT (created_by, request_key) WHERE request_key IS NOT NULL DO NOTHING RETURNING id`,
      [i.txn_date, i.particular, i.type, i.split_method, foreign ? i.currency.slice(0, 3) : 'AED', foreign ? total : null,
        foreign ? i.exchange_rate : null, totalAed, i.comments, u.id, key], c);
    if (!h) return (await q1<{ id: number }>('SELECT id FROM shared_costs WHERE created_by=$1 AND request_key=$2', [u.id, key], c))!.id;
    const ids: number[] = [];
    for (let k = 0; k < rows.length; k++) {
      const { row, shares } = rows[k];
      const note = `Shared cost #${h.id}: ${i.split_method === 'percent' ? `${i.parts[k].value}% of ` : `share ${k + 1} of ${rows.length} of `}${foreign ? `${i.currency} ${total}` : `AED ${total}`}`;
      const id = await insertTxn(c, { ...row, comments: [row.comments, note].filter(Boolean).join(' · ') }, shares,
        { status: 'pending', created_by: u.id, shared_cost_id: h.id });
      ids.push(id);
      await q(`INSERT INTO audit_log(entity, entity_id, action, user_id, new_values) VALUES ('transaction', $1, 'create', $2, $3)`,
        [String(id), u.id, JSON.stringify({ ...row, shares, shared_cost_id: h.id })], c);
    }
    // the bill is attached once, to the first part (every part links to the shared cost page)
    await saveFiles(c, ids[0], files, u.id);
    if (autoApproves(u)) for (const id of ids) await approveInTx(c, u.id, id, 'Auto-approved: entered by an admin');
    await q(`INSERT INTO audit_log(entity, entity_id, action, user_id, new_values) VALUES ('shared_cost', $1, 'create', $2, $3)`,
      [String(h.id), u.id, JSON.stringify({ ...i, total, totalAed, parts: sp.parts, entries: ids })], c);
    return h.id;
  });
}

export async function getSharedCost(id: number) {
  const head = await q1<any>(
    `SELECT s.*, u.name AS creator FROM shared_costs s LEFT JOIN users u ON u.id = s.created_by WHERE s.id = $1`, [id]);
  if (!head) return null;
  const parts = await q<any>(
    `SELECT t.id, t.serial_no, t.status, t.project_id, p.name AS project, t.amount, t.foreign_amount, t.currency, t.created_by, h.name AS head,
            COALESCE(pa.name, a.name) AS payer
       FROM transactions t JOIN projects p ON p.id = t.project_id LEFT JOIN heads h ON h.id = t.head_id
       LEFT JOIN partners pa ON pa.id = t.partner_id LEFT JOIN accounts a ON a.id = t.account_id
      WHERE t.shared_cost_id = $1 ORDER BY t.id`, [id]);
  return { head, parts };
}

export async function listSharedCosts(u: User, limit = 100) {
  const params: unknown[] = [limit];
  const scope = u.restrictProjects ? (params.push(u.projectIds), `AND NOT EXISTS (SELECT 1 FROM transactions x WHERE x.shared_cost_id = s.id AND NOT (x.project_id = ANY($2::int[])))`) : '';
  return q<any>(
    `SELECT s.*, (SELECT COUNT(*)::int FROM transactions x WHERE x.shared_cost_id = s.id) AS n,
            (SELECT COUNT(*)::int FROM transactions x WHERE x.shared_cost_id = s.id AND x.status = 'pending') AS pending,
            (SELECT string_agg(p.name, ', ' ORDER BY x.id) FROM transactions x JOIN projects p ON p.id = x.project_id WHERE x.shared_cost_id = s.id AND x.status <> 'voided') AS projects
       FROM shared_costs s WHERE TRUE ${scope} ORDER BY s.txn_date DESC, s.id DESC LIMIT $1`, params);
}

/** Approves every pending part of a shared cost the checker may approve. Returns how many were approved. */
export async function approveSharedParts(u: User, id: number): Promise<number> {
  const parts = await q<{ id: number }>(`SELECT id FROM transactions WHERE shared_cost_id = $1 AND status = 'pending' ORDER BY id`, [id]);
  for (const p of parts) await approveEntry(u, p.id);
  return parts.length;
}
