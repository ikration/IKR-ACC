import 'server-only';
import type { PoolClient } from 'pg';
import { q, q1, tx, Db, pool } from './db';
import { audit, diff } from './audit';
import type { User } from './types';
import { PermissionError, ValidationError } from './errors';
export { ValidationError } from './errors';
import { assert, autoApproves, canApproveTxn, canCheck, canEditTxn, canMake, canSeeCompany, canSeeProject, canVoidTxn } from './perms';
import { r2 } from './format';

export type EntryInput = {
  type: string;
  project_id: number | null;
  txn_date: string;
  particular: string | null;
  client_id: number | null;
  head_id: number | null;
  currency: string;
  foreign_amount: number | null;
  exchange_rate: number | null;
  amount: number;
  paid_by: 'partner' | 'company' | null;
  partner_id: number | null;
  method: string | null;
  account_id: number | null;
  to_account_id: number | null;
  comments: string | null;
  shares: { partner_id: number; share_pct: number }[];
};

const num = (v: FormDataEntryValue | null): number | null => {
  if (v === null || v === '') return null;
  const n = Number(String(v).replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
};
const int = (v: FormDataEntryValue | null): number | null => {
  const n = num(v);
  return n === null ? null : Math.trunc(n);
};
const str = (v: FormDataEntryValue | null): string | null => {
  const s = v === null ? '' : String(v).trim();
  return s ? s.slice(0, 2000) : null;
};

export function parseEntryForm(fd: FormData): EntryInput {
  const shares: { partner_id: number; share_pct: number }[] = [];
  for (const [k, v] of fd.entries()) {
    const m = k.match(/^share_(\d+)$/);
    if (m) shares.push({ partner_id: Number(m[1]), share_pct: num(v) ?? 0 });
  }
  return {
    type: String(fd.get('type') || ''),
    project_id: int(fd.get('project_id')),
    txn_date: String(fd.get('txn_date') || ''),
    particular: str(fd.get('particular')),
    client_id: int(fd.get('client_id')),
    head_id: int(fd.get('head_id')),
    currency: (str(fd.get('currency')) || 'AED').toUpperCase(),
    foreign_amount: num(fd.get('foreign_amount')),
    exchange_rate: num(fd.get('exchange_rate')),
    amount: num(fd.get('amount')) ?? 0,
    paid_by: (str(fd.get('paid_by')) as any) || null,
    partner_id: int(fd.get('partner_id')),
    method: str(fd.get('method')),
    account_id: int(fd.get('account_id')),
    to_account_id: int(fd.get('to_account_id')),
    comments: str(fd.get('comments')),
    shares,
  };
}

const PROJECT_TYPES = ['sale', 'receipt', 'purchase', 'expense', 'undistributed'];
const SPLIT_TYPES = ['sale', 'purchase', 'expense'];

/** Normalises an entry and enforces the rules for its type. Returns row values + partner shares. */
export async function normalise(i: EntryInput, db: Db = pool) {
  const e = (m: string) => { throw new ValidationError(m); };
  if (!['sale', 'receipt', 'purchase', 'expense', 'undistributed', 'withdrawal', 'capital', 'transfer'].includes(i.type)) e('Choose a transaction type.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(i.txn_date)) e('Enter a valid date.');
  const t = i.type;
  const out: Record<string, any> = {
    type: t, txn_date: i.txn_date, particular: i.particular, comments: i.comments,
    project_id: null, client_id: null, head_id: null, paid_by: null, partner_id: null, method: null,
    account_id: null, to_account_id: null, currency: 'AED', foreign_amount: null, exchange_rate: null, amount: 0,
  };

  // amount / currency
  if (i.currency && i.currency !== 'AED') {
    if (!i.foreign_amount || i.foreign_amount <= 0) e('Enter the amount paid in ' + i.currency + '.');
    if (!i.exchange_rate || i.exchange_rate <= 0) e('Enter the exchange rate to AED.');
    out.currency = i.currency.slice(0, 3);
    out.foreign_amount = i.foreign_amount;
    out.exchange_rate = i.exchange_rate;
    out.amount = r2(i.foreign_amount! * i.exchange_rate!);
  } else {
    out.amount = r2(i.amount);
  }
  if (!(out.amount > 0)) e('Amount must be more than zero.');

  // everything the checks below need, read in ONE round trip to the database
  const L = (await q1<any>(
    `SELECT (SELECT row_to_json(p) FROM projects p WHERE p.id = $1) AS project,
            (SELECT row_to_json(h) FROM heads h WHERE h.id = $2) AS head,
            EXISTS (SELECT 1 FROM partners WHERE id = $3) AS partner_ok,
            EXISTS (SELECT 1 FROM accounts WHERE id = $4) AS account_ok,
            EXISTS (SELECT 1 FROM accounts WHERE id = $5) AS to_account_ok,
            (SELECT json_agg(json_build_object('partner_id', partner_id, 'sales_pct', sales_pct, 'cost_pct', cost_pct))
               FROM project_partner_shares WHERE project_id = $1) AS defs`,
    [t !== 'transfer' ? i.project_id ?? null : null, i.head_id ?? null, i.partner_id ?? null, i.account_id ?? null, i.to_account_id ?? null], db))!;

  // project
  let project: any = null;
  if (t !== 'transfer' && i.project_id) {
    project = L.project;
    if (!project) e('Unknown project.');
    out.project_id = project.id;
  }
  if (PROJECT_TYPES.includes(t) && !project) e('Choose a project.');

  // client
  if (t === 'sale' || t === 'receipt') {
    out.client_id = i.client_id ?? project?.client_id ?? null;
    if (!out.client_id) e('Choose the client.');
  }

  // head
  if (t === 'sale' || t === 'purchase' || t === 'expense' || t === 'undistributed') {
    if (i.head_id) {
      const h = L.head;
      if (!h) e('Unknown head.');
      if (t === 'sale' && h.category !== 'sale') e('Choose a sales head (Sale / Service).');
      if (t !== 'sale' && h.category !== 'cost') e('Choose a cost head.');
      out.head_id = h.id;
    } else if (t !== 'sale') e('Choose a head.');
  }

  // who paid / which account
  if (t === 'purchase' || t === 'expense' || t === 'undistributed') {
    const paidBy = t === 'undistributed' ? 'partner' : i.paid_by;
    if (paidBy !== 'partner' && paidBy !== 'company') e('Choose who paid: a partner or the company.');
    out.paid_by = paidBy;
    if (paidBy === 'partner') {
      if (!i.partner_id) e('Choose the partner who paid.');
      out.partner_id = i.partner_id;
      out.method = i.method;
    } else {
      if (!i.account_id) e('Choose the company bank/cash account that paid.');
      out.account_id = i.account_id;
      out.method = i.method;
    }
  }
  if (t === 'receipt') {
    if (!i.account_id) e('Choose the account the money was received into.');
    out.account_id = i.account_id;
  }
  if (t === 'withdrawal' || t === 'capital') {
    if (!i.partner_id) e('Choose the partner.');
    if (!i.account_id) e(t === 'withdrawal' ? 'Choose the account it was paid from.' : 'Choose the account the capital went into.');
    out.partner_id = i.partner_id;
    out.account_id = i.account_id;
    out.method = i.method;
  }
  if (t === 'transfer') {
    if (!i.account_id || !i.to_account_id) e('Choose both the from and to accounts.');
    if (i.account_id === i.to_account_id) e('From and to accounts must differ.');
    out.account_id = i.account_id;
    out.to_account_id = i.to_account_id;
  }
  if (out.partner_id && !L.partner_ok) e('Unknown partner.');
  if (out.account_id && !L.account_ok) e('Unknown account.');
  if (out.to_account_id && !L.to_account_ok) e('Unknown account.');

  // partner split
  let shares: { partner_id: number; share_pct: number; amount: number }[] = [];
  if (SPLIT_TYPES.includes(t)) {
    let src = i.shares.filter((s) => s.share_pct !== 0);
    if (!src.length) {
      const defs: any[] = L.defs ?? [];
      src = defs.map((d) => ({ partner_id: Number(d.partner_id), share_pct: Number(t === 'sale' ? d.sales_pct : d.cost_pct) }));
    }
    const total = src.reduce((s, x) => s + x.share_pct, 0);
    if (Math.abs(total - 100) > 0.0001) e(`The partner split must add up to 100% (it is ${total}%).`);
    if (src.some((s) => s.share_pct < 0)) e('Shares cannot be negative.');
    shares = src.map((s) => ({ ...s, amount: (out.amount * s.share_pct) / 100 }));
  }
  return { row: out, shares, project: project as { name: string; status: string } | null };
}

async function nextSerial(c: PoolClient, projectId: number | null, type: string): Promise<number> {
  await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`serial:${projectId ?? 0}:${type}`]);
  const r = await q1<{ n: number }>(
    'SELECT COALESCE(MAX(serial_no),0)+1 AS n FROM transactions WHERE project_id IS NOT DISTINCT FROM $1 AND type=$2',
    [projectId, type], c,
  );
  return r!.n;
}

function scopeCheck(u: User, projectId: number | null) {
  assert(projectId == null ? canSeeCompany(u) : canSeeProject(u, projectId), 'You do not have access to this project.');
}

const ROW_COLS = ['type', 'txn_date', 'particular', 'comments', 'project_id', 'client_id', 'head_id', 'paid_by', 'partner_id', 'method',
  'account_id', 'to_account_id', 'currency', 'foreign_amount', 'exchange_rate', 'amount'];

export async function insertTxn(
  c: PoolClient,
  row: Record<string, any>,
  shares: { partner_id: number; share_pct: number; amount: number }[],
  extra: Record<string, any>,
) {
  const all = { ...row, ...extra };
  all.serial_no = await nextSerial(c, all.project_id ?? null, all.type);
  const cols = Object.keys(all);
  const r = await q1<{ id: number }>(
    `INSERT INTO transactions(${cols.join(',')}) VALUES (${cols.map((_, i) => '$' + (i + 1)).join(',')}) RETURNING id`,
    cols.map((k) => all[k]), c,
  );
  if (shares.length) {
    // all shares in one statement (one round trip to the database)
    await q(`INSERT INTO transaction_shares(transaction_id, partner_id, share_pct, amount)
             SELECT $1, x.partner_id, x.share_pct, x.amount FROM json_to_recordset($2::json) AS x(partner_id int, share_pct numeric, amount numeric)`,
      [r!.id, JSON.stringify(shares)], c);
  }
  return r!.id;
}

/**
 * Creates a PENDING entry. `requestKey` (an idempotency key, one per form) makes a repeated submission (double
 * click, refresh, retry after a timeout) return the entry already created instead of creating a second one.
 */
export async function createEntry(u: User, input: EntryInput, files: File[] = [], extra: Record<string, any> = {}, requestKey?: string | null,
  after?: (c: PoolClient, id: number) => Promise<void>) {
  assert(canMake(u), 'Only makers can create entries.');
  const { row, shares, project: p } = await normalise(input);
  scopeCheck(u, row.project_id);
  if (row.project_id && !extra.source_txn_id) {
    if (p?.status === 'closed') throw new ValidationError(`${p.name} is closed. An admin can reactivate it on the project's Settings tab.`);
  }
  const key = requestKey && /^[\w:-]{8,100}$/.test(requestKey) ? requestKey : null;
  return tx(async (c) => {
    // serial numbers are per project and type: take the same lock as nextSerial(), then number the row in the INSERT
    await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`serial:${row.project_id ?? 0}:${row.type}`]);
    const all: Record<string, any> = { ...row, status: 'pending', created_by: u.id, ...(key ? { request_key: key } : {}), ...extra };
    const cols = Object.keys(all);
    const vals = cols.map((k) => all[k]);
    vals.push(all.project_id ?? null, all.type);
    const np = cols.length;
    // a repeated submission (same user, same request key) conflicts on the unique index: it waits for the first one
    // to commit, inserts nothing, and gets the first entry's id below; no second entry is ever made
    const ins = await q1<{ id: number }>(
      `INSERT INTO transactions(${cols.join(',')}, serial_no)
       VALUES (${cols.map((_, n) => '$' + (n + 1)).join(',')},
               (SELECT COALESCE(MAX(serial_no), 0) + 1 FROM transactions WHERE project_id IS NOT DISTINCT FROM $${np + 1}::int AND type = $${np + 2}))
       ON CONFLICT (created_by, request_key) WHERE request_key IS NOT NULL DO NOTHING
       RETURNING id`, vals, c);
    if (!ins) return (await q1<{ id: number }>('SELECT id FROM transactions WHERE created_by=$1 AND request_key=$2', [u.id, key], c))!.id;
    const id = ins.id;
    // the shares and the audit record in one statement
    await q(
      `WITH s AS (
         INSERT INTO transaction_shares(transaction_id, partner_id, share_pct, amount)
         SELECT $1, x.partner_id, x.share_pct, x.amount FROM json_to_recordset($2::json) AS x(partner_id int, share_pct numeric, amount numeric))
       INSERT INTO audit_log(entity, entity_id, action, user_id, new_values) VALUES ('transaction', $3, 'create', $4, $5)`,
      [id, JSON.stringify(shares), String(id), u.id, JSON.stringify({ ...row, shares, ...extra })], c);
    await saveFiles(c, id, files, u.id);
    // e.g. the item lines of a trading entry, saved in the same transaction (an error undoes the whole entry)
    if (after) await after(c, id);
    // an admin's own entries count at once; entries by makers still wait for a different checker
    if (autoApproves(u)) await approveInTx(c, u.id, id, 'Auto-approved: entered by an admin');
    return id;
  });
}

export async function getTxn(id: number, db: Db = pool) {
  return q1<any>('SELECT * FROM transactions WHERE id=$1', [id], db);
}

export async function updateEntry(u: User, id: number, input: EntryInput, files: File[] = []) {
  return tx(async (c) => {
    const cur = await q1<any>('SELECT * FROM transactions WHERE id=$1 FOR UPDATE', [id], c);
    if (!cur) throw new ValidationError('Entry not found.');
    assert(canEditTxn(u, cur), 'You can only edit your own pending or rejected entries.');
    if (await q1('SELECT 1 FROM trade_lines WHERE transaction_id=$1 LIMIT 1', [id], c)) {
      throw new ValidationError('This trading entry has item lines. Delete it and enter it again from Trading.');
    }
    const { row, shares } = await normalise(input, c);
    scopeCheck(u, row.project_id);
    if (cur.source_txn_id && !['purchase', 'expense'].includes(row.type)) throw new ValidationError('A moved undistributed expense must stay a Purchase or Expense.');
    const oldShares = await q('SELECT partner_id, share_pct, amount FROM transaction_shares WHERE transaction_id=$1 ORDER BY partner_id', [id], c);
    const sets = ROW_COLS.map((k, i) => `${k}=$${i + 1}`).join(',');
    await q(
      `UPDATE transactions SET ${sets}, status='pending', updated_by=$${ROW_COLS.length + 1}, updated_at=now(),
              rejected_by=NULL, rejected_at=NULL, reject_reason=NULL WHERE id=$${ROW_COLS.length + 2}`,
      [...ROW_COLS.map((k) => row[k]), u.id, id], c,
    );
    if (row.project_id !== cur.project_id || row.type !== cur.type) {
      await q('UPDATE transactions SET serial_no=$1 WHERE id=$2', [await nextSerial(c, row.project_id, row.type), id], c);
    }
    await q('DELETE FROM transaction_shares WHERE transaction_id=$1', [id], c);
    for (const s of shares) {
      await q('INSERT INTO transaction_shares(transaction_id, partner_id, share_pct, amount) VALUES ($1,$2,$3,$4)', [id, s.partner_id, s.share_pct, s.amount], c);
    }
    await saveFiles(c, id, files, u.id);
    const pick = (o: any) => Object.fromEntries(ROW_COLS.map((k) => [k, o[k]]));
    const d = diff({ ...pick(cur), status: cur.status, shares: oldShares }, { ...pick(row), status: 'pending', shares: shares.map((s) => ({ partner_id: s.partner_id, share_pct: s.share_pct, amount: s.amount })) });
    await audit({ entity: 'transaction', entityId: id, action: 'edit', userId: u.id, oldValues: d.old, newValues: d.new }, c);
    if (autoApproves(u)) await approveInTx(c, u.id, id, 'Auto-approved: entered by an admin');
  });
}

export async function deleteEntry(u: User, id: number) {
  return tx(async (c) => {
    const cur = await q1<any>('SELECT * FROM transactions WHERE id=$1 FOR UPDATE', [id], c);
    if (!cur) throw new ValidationError('Entry not found.');
    assert(canEditTxn(u, cur), 'You can only delete your own pending or rejected entries.');
    await q('DELETE FROM transactions WHERE id=$1', [id], c);
    await audit({ entity: 'transaction', entityId: id, action: 'delete', userId: u.id, oldValues: cur }, c);
  });
}

/**
 * Fast path for approve / reject: one atomic statement that changes the status and writes the audit row, only if
 * the entry is still pending, was made by someone else, is in the checker's projects and is not a move request.
 * Returns false when any of that does not hold; the caller then takes the full path, which explains why.
 */
async function decideFast(u: User, id: number, to: 'approved' | 'rejected', reason?: string): Promise<boolean> {
  if (!canCheck(u)) return false;
  const params: unknown[] = [id, u.id, reason ?? null, to === 'approved' ? 'approve' : 'reject', JSON.stringify({ status: to })];
  // as scopeOk(): a project-restricted checker may only decide entries of their own projects (never company-level ones)
  const scope = u.restrictProjects ? `AND project_id = ANY($${params.push(u.projectIds)}::int[])` : '';
  const set = to === 'approved' ? `status='approved', approved_by=$2, approved_at=now()` : `status='rejected', rejected_by=$2, rejected_at=now(), reject_reason=$3`;
  const r = await q1<{ id: number }>(
    `WITH upd AS (
       UPDATE transactions SET ${set}
        WHERE id=$1 AND status='pending' AND created_by IS DISTINCT FROM $2 AND source_txn_id IS NULL ${scope}
        RETURNING id),
     log AS (
       INSERT INTO audit_log(entity, entity_id, action, user_id, reason, old_values, new_values)
       SELECT 'transaction', upd.id::text, $4, $2, $3, '{"status":"pending"}'::jsonb, $5::jsonb FROM upd)
     SELECT id FROM upd`,
    params,
  );
  return !!r;
}

export async function approveEntry(u: User, id: number) {
  if (await decideFast(u, id, 'approved')) return;
  return tx(async (c) => {
    const cur = await q1<any>('SELECT * FROM transactions WHERE id=$1 FOR UPDATE', [id], c);
    if (!cur) throw new ValidationError('Entry not found.');
    if (cur.created_by === u.id) throw new PermissionError('You cannot approve your own entry.');
    // a repeated request (double click, retry) finds the row already approved by this user: nothing to do again
    if (cur.status === 'approved' && cur.approved_by === u.id) return;
    if (cur.status !== 'pending') throw new ValidationError(`This entry is no longer pending: it is already ${cur.status}.`);
    assert(canApproveTxn(u, cur), 'Only a checker can approve pending entries.');
    await approveInTx(c, u.id, id);
  });
}

/**
 * Marks a pending entry approved inside an open transaction, with its audit record. A move request also marks its
 * undistributed expense as moved. Callers check who may approve: approveEntry() for checkers (never their own
 * entry), and entries an admin makes, which count at once.
 */
export async function approveInTx(c: PoolClient, userId: number, id: number, reason?: string) {
  const cur = await q1<any>('SELECT id, type, status, source_txn_id FROM transactions WHERE id=$1 FOR UPDATE', [id], c);
  if (!cur || cur.status !== 'pending') return;
  if (cur.source_txn_id) {
    const src = await q1<any>('SELECT * FROM transactions WHERE id=$1 FOR UPDATE', [cur.source_txn_id], c);
    if (!src || src.status !== 'approved' || src.moved_to_txn_id) throw new ValidationError('The undistributed expense this entry moves is no longer available to move.');
    await q('UPDATE transactions SET moved_to_txn_id=$1 WHERE id=$2', [id, src.id], c);
    await audit({ entity: 'transaction', entityId: src.id, action: 'moved', userId, newValues: { moved_to_txn_id: id, type: cur.type } }, c);
  }
  await q(`UPDATE transactions SET status='approved', approved_by=$1, approved_at=now() WHERE id=$2`, [userId, id], c);
  await audit({ entity: 'transaction', entityId: id, action: 'approve', userId, reason: reason ?? null, oldValues: { status: 'pending' }, newValues: { status: 'approved' } }, c);
}

/** Approves the admin's own entries that were saved as pending before admins' entries were approved at once. */
export async function approveOwnPendingAsAdmin(u: User): Promise<number> {
  assert(autoApproves(u), 'Only an admin can do that.');
  const ids = (await q<{ id: number }>(`SELECT id FROM transactions WHERE created_by=$1 AND status='pending' ORDER BY id`, [u.id])).map((r) => r.id);
  for (const id of ids) await tx((c) => approveInTx(c, u.id, id, 'Approved by the admin who entered it (admin entries need no checker)'));
  return ids.length;
}

export async function rejectEntry(u: User, id: number, reason: string) {
  if (!reason || reason.trim().length < 3) throw new ValidationError('A reason is required to reject an entry.');
  if (await decideFast(u, id, 'rejected', reason.trim())) return;
  return tx(async (c) => {
    const cur = await q1<any>('SELECT * FROM transactions WHERE id=$1 FOR UPDATE', [id], c);
    if (!cur) throw new ValidationError('Entry not found.');
    if (cur.created_by === u.id) throw new PermissionError('You cannot review your own entry.');
    if (cur.status === 'rejected' && cur.rejected_by === u.id) return; // repeated request
    if (cur.status !== 'pending') throw new ValidationError(`This entry is no longer pending: it is already ${cur.status}.`);
    assert(canApproveTxn(u, cur), 'Only a checker can reject pending entries.');
    await q(`UPDATE transactions SET status='rejected', rejected_by=$1, rejected_at=now(), reject_reason=$2 WHERE id=$3`, [u.id, reason.trim(), id], c);
    await audit({ entity: 'transaction', entityId: id, action: 'reject', userId: u.id, reason: reason.trim(), oldValues: { status: 'pending' }, newValues: { status: 'rejected' } }, c);
  });
}

export async function voidEntry(u: User, id: number, reason: string) {
  if (!reason || reason.trim().length < 3) throw new ValidationError('A reason is required to void an entry.');
  return tx(async (c) => {
    const cur = await q1<any>('SELECT * FROM transactions WHERE id=$1 FOR UPDATE', [id], c);
    if (!cur) throw new ValidationError('Entry not found.');
    if (cur.status === 'voided') return; // repeated request: already voided
    assert(canVoidTxn(u, cur), 'Only an admin can void an approved entry.');
    if (cur.moved_to_txn_id) throw new ValidationError('This undistributed expense has been moved. Void the purchase/expense it was moved into first.');
    if (cur.source_txn_id) {
      await q('UPDATE transactions SET moved_to_txn_id=NULL WHERE id=$1 AND moved_to_txn_id=$2', [cur.source_txn_id, id], c);
      await audit({ entity: 'transaction', entityId: cur.source_txn_id, action: 'unmoved', userId: u.id, reason: `Entry #${id} voided` }, c);
    }
    await q(`UPDATE transactions SET status='voided', voided_by=$1, voided_at=now(), void_reason=$2 WHERE id=$3`, [u.id, reason.trim(), id], c);
    await audit({ entity: 'transaction', entityId: id, action: 'void', userId: u.id, reason: reason.trim(), oldValues: { status: 'approved' }, newValues: { status: 'voided' } }, c);
  });
}

/** Creates a PENDING purchase/expense that moves an approved undistributed expense into the settlement. */
export async function moveUndistributed(u: User, id: number, toType: 'purchase' | 'expense', headId: number | null) {
  assert(canMake(u), 'Only makers can request a move.');
  if (!['purchase', 'expense'].includes(toType)) throw new ValidationError('Move into Purchase or Expense.');
  const src = await getTxn(id);
  if (!src || src.type !== 'undistributed') throw new ValidationError('Entry not found.');
  scopeCheck(u, src.project_id);
  if (src.status !== 'approved') throw new ValidationError('Only an approved undistributed expense can be moved.');
  if (src.moved_to_txn_id) throw new ValidationError('This expense has already been moved.');
  const open = await q1('SELECT id FROM transactions WHERE source_txn_id=$1 AND status IN (\'pending\',\'approved\')', [id]);
  if (open) throw new ValidationError(`A move is already waiting for approval (entry #${open.id}).`);
  const input: EntryInput = {
    type: toType, project_id: src.project_id, txn_date: src.txn_date, particular: src.particular, client_id: null,
    head_id: headId ?? src.head_id, currency: src.currency, foreign_amount: src.foreign_amount, exchange_rate: src.exchange_rate,
    amount: src.amount, paid_by: 'partner', partner_id: src.partner_id, method: src.method, account_id: null, to_account_id: null,
    comments: [src.comments, `Moved from Undistributed #${src.serial_no}`].filter(Boolean).join(' · '), shares: [],
  };
  return createEntry(u, input, [], { source_txn_id: id }, `move:${id}`);
}

// Vercel functions accept request bodies up to 4.5 MB by default, so keep uploads under that there.
export const MAX_MB = Number(process.env.MAX_UPLOAD_MB || (process.env.VERCEL ? 4 : 10));
const MAX_FILE = MAX_MB * 1024 * 1024;
const OK_MIME = /^(application\/pdf|image\/(png|jpe?g|gif|webp|heic))$/;

export async function saveFiles(c: PoolClient, txnId: number, files: File[], userId: number) {
  for (const f of files) {
    if (!f || typeof f === 'string' || !f.size) continue;
    if (f.size > MAX_FILE) throw new ValidationError(`${f.name} is larger than ${MAX_MB} MB. Compress or scan it at a lower resolution.`);
    if (!OK_MIME.test(f.type)) throw new ValidationError(`${f.name}: only PDF or image files can be attached.`);
    const buf = Buffer.from(await f.arrayBuffer());
    await q('INSERT INTO attachments(transaction_id, filename, mime, size, data, uploaded_by) VALUES ($1,$2,$3,$4,$5,$6)',
      [txnId, f.name.slice(0, 200), f.type, f.size, buf, userId], c);
    await audit({ entity: 'transaction', entityId: txnId, action: 'attach', userId, newValues: { filename: f.name, size: f.size } }, c);
  }
}
