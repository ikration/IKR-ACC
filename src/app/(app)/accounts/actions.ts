'use server';
import crypto from 'node:crypto';
import { q, q1, tx } from '@/lib/db';
import { audit } from '@/lib/audit';
import { requireUserApi } from '@/lib/auth';
import { act, n } from '@/lib/actionkit';
import { PermissionError, ValidationError } from '@/lib/errors';
import { canSeeCompany } from '@/lib/perms';
import { parseStatement } from '@/lib/csv';

async function reconciler() {
  const u = await requireUserApi();
  if (!canSeeCompany(u) || !u.roles.some((r) => r === 'admin' || r === 'checker' || r === 'maker')) throw new PermissionError('You cannot reconcile accounts.');
  return u;
}

/** Signed movement of a transaction on an account: + in, - out. */
const MOVE_SQL = `
  SELECT t.id, t.txn_date, t.reconciled,
    CASE WHEN (t.type IN ('receipt','capital') AND t.account_id=$1) OR (t.type='transfer' AND t.to_account_id=$1) THEN t.amount
         ELSE -t.amount END AS signed
  FROM transactions t
  WHERE t.status='approved' AND (
    (t.account_id=$1 AND (t.type IN ('receipt','capital','withdrawal','transfer') OR (t.type IN ('purchase','expense','undistributed') AND t.paid_by='company')))
    OR (t.type='transfer' AND t.to_account_id=$1))`;

export async function uploadStatementAction(fd: FormData) {
  const accountId = Number(fd.get('account_id'));
  return act(`/accounts/${accountId}?tab=statement`, async () => {
    const u = await reconciler();
    const f = fd.get('file');
    if (!f || typeof f === 'string' || !f.size) throw new ValidationError('Choose a CSV file.');
    if (f.size > 5 * 1024 * 1024) throw new ValidationError('The CSV is larger than 5 MB.');
    const { lines, error } = parseStatement(await f.text());
    if (error) throw new ValidationError(error);
    if (!lines.length) throw new ValidationError('No statement lines were found in the file.');
    const batch = `${new Date().toISOString().slice(0, 10)}-${crypto.randomBytes(3).toString('hex')}`;
    const matched = await tx(async (c) => {
      for (const l of lines) {
        await q('INSERT INTO statement_lines(account_id, batch, line_date, description, amount, uploaded_by) VALUES ($1,$2,$3,$4,$5,$6)', [accountId, batch, l.date, l.description, l.amount, u.id], c);
      }
      return autoMatch(c, accountId, u.id);
    });
    await audit({ entity: 'account', entityId: accountId, action: 'statement_upload', userId: u.id, reason: `${lines.length} lines, ${matched} matched (${f.name})` });
    return `${lines.length} statement lines uploaded; ${matched} matched to entries and marked reconciled.`;
  });
}

/** Same amount and direction, date within ±7 days, closest date first. */
async function autoMatch(c: any, accountId: number, userId: number) {
  const open = await q<any>('SELECT * FROM statement_lines WHERE account_id=$1 AND matched_txn_id IS NULL ORDER BY line_date', [accountId], c);
  const moves = await q<any>(`${MOVE_SQL} AND NOT t.reconciled AND t.id NOT IN (SELECT matched_txn_id FROM statement_lines WHERE matched_txn_id IS NOT NULL)`, [accountId], c);
  let n = 0;
  for (const l of open) {
    const day = (d: string) => new Date(d + 'T00:00:00Z').getTime() / 86400000;
    const cands = moves.filter((m: any) => !m.used && Math.abs(m.signed - l.amount) < 0.005 && Math.abs(day(m.txn_date) - day(l.line_date)) <= 7)
      .sort((a: any, b: any) => Math.abs(day(a.txn_date) - day(l.line_date)) - Math.abs(day(b.txn_date) - day(l.line_date)));
    if (!cands.length) continue;
    const m = cands[0];
    m.used = true;
    await q('UPDATE statement_lines SET matched_txn_id=$2 WHERE id=$1', [l.id, m.id], c);
    await q('UPDATE transactions SET reconciled=true, reconciled_at=now(), reconciled_by=$2 WHERE id=$1', [m.id, userId], c);
    await audit({ entity: 'transaction', entityId: m.id, action: 'reconciled', userId, reason: `Matched statement line ${l.line_date} ${l.description}` }, c);
    n++;
  }
  return n;
}

export async function manualMatchAction(fd: FormData) {
  const accountId = Number(fd.get('account_id'));
  return act(`/accounts/${accountId}?tab=statement`, async () => {
    const u = await reconciler();
    const lineId = n(fd, 'line_id');
    const txnId = n(fd, 'txn_id');
    const line = await q1<any>('SELECT * FROM statement_lines WHERE id=$1 AND account_id=$2', [lineId, accountId]);
    if (!line) throw new ValidationError('Statement line not found.');
    if (!txnId) {
      await q('UPDATE statement_lines SET matched_txn_id=NULL WHERE id=$1', [lineId]);
      return 'Match removed.';
    }
    const mv = await q1<any>(`${MOVE_SQL} AND t.id=$2`, [accountId, txnId]);
    if (!mv) throw new ValidationError(`Entry #${txnId} is not an approved movement on this account.`);
    await q('UPDATE statement_lines SET matched_txn_id=$2 WHERE id=$1', [lineId, txnId]);
    await q('UPDATE transactions SET reconciled=true, reconciled_at=now(), reconciled_by=$2 WHERE id=$1', [txnId, u.id]);
    await audit({ entity: 'transaction', entityId: txnId, action: 'reconciled', userId: u.id, reason: `Manually matched to statement line ${line.line_date}` });
    return 'Matched and marked reconciled.';
  });
}

export async function deleteBatchAction(fd: FormData) {
  const accountId = Number(fd.get('account_id'));
  return act(`/accounts/${accountId}?tab=statement`, async () => {
    const u = await reconciler();
    const batch = String(fd.get('batch'));
    await q('DELETE FROM statement_lines WHERE account_id=$1 AND batch=$2', [accountId, batch]);
    await audit({ entity: 'account', entityId: accountId, action: 'statement_removed', userId: u.id, reason: `Batch ${batch} removed (entries stay reconciled)` });
    return 'Statement upload removed. Entries already marked reconciled stay reconciled.';
  });
}
