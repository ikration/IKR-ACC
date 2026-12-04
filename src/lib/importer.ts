import ExcelJS from 'exceljs';
import { invalidate, TAG } from './cache';
import { ValidationError } from './errors';
import type { PoolClient } from 'pg';
import { q, q1, tx } from './db';
import { audit } from './audit';

/**
 * Reads the old per-project workbooks: sheets Sales, Receipts, Purchase Cost, Expenses, Withrawal, Additionl Exp,
 * each with a header row whose first cell starts "S. no.". Columns are found by their header text, so extra or
 * moved columns are tolerated. The Overview sheet is read only to cross-check the imported totals.
 */

export const IMPORT_TAG = 'Imported from Excel';

type Cell = string | number | Date | null;
export type ParsedRow = {
  sheet: string; rowNo: number; type: string; txn_date: string; particular: string | null; client: string | null; head: string | null;
  amount: number; currency: string; foreign_amount: number | null; exchange_rate: number | null; partner: string | null; method: string | null;
  account: string | null; comments: string | null; shares: { partner: string; pct: number }[] | null;
};
export type OverviewCheck = { label: string; partner: string | null; expected: number };
export type Parsed = { rows: ParsedRow[]; warnings: string[]; overview: OverviewCheck[]; sheets: Record<string, number> };

const norm = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim();
const SHEETS: Record<string, string> = {
  sales: 'sale', receipts: 'receipt', receipt: 'receipt', 'purchase cost': 'purchase', purchase: 'purchase', expenses: 'expense', expense: 'expense',
  withrawal: 'withdrawal', withdrawal: 'withdrawal', withdrawals: 'withdrawal', 'additionl exp': 'undistributed', 'additional exp': 'undistributed',
  'undistributed exp': 'undistributed', undistributed: 'undistributed',
};

function cellValue(v: any): Cell {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v;
  if (typeof v === 'object') {
    if ('result' in v) return cellValue(v.result);
    if ('richText' in v) return v.richText.map((t: any) => t.text).join('');
    if ('text' in v) return String(v.text);
    if ('error' in v) return null;
    return null;
  }
  if (typeof v === 'string') return v.trim() === '' ? null : v;
  return v as number;
}

function toNum(v: Cell): number | null {
  if (v === null) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (v instanceof Date) return null;
  const m = String(v).replace(/,/g, '').match(/-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
function toDate(v: Cell): string | null {
  if (v === null) return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'number') { // Excel serial
    const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000);
    return d.toISOString().slice(0, 10);
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{1,2})[-/ ]([A-Za-z]{3})[A-Za-z]*[-/ ](\d{2,4})$/);
  if (m) {
    const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    const mo = MONTHS[m[2].toLowerCase()];
    if (mo) return `${y}-${String(mo).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/); // dd/mm/yyyy (UAE)
  if (m) {
    const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  return null;
}

const str = (v: Cell) => (v === null ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).trim() || null);

/** "INR 13154", "13154 INR", "$30.61" or a bare number (currency inferred from the AED rate). */
function parseForeign(raw: Cell, aed: number): { currency: string; foreign_amount: number | null; exchange_rate: number | null; note: string | null } {
  if (raw === null) return { currency: 'AED', foreign_amount: null, exchange_rate: null, note: null };
  const amt = toNum(raw);
  let code: string | null = null;
  if (typeof raw === 'string') {
    const m = raw.toUpperCase().match(/\b(USD|INR|EUR|GBP|SAR|AED)\b/);
    if (m) code = m[1];
    else if (raw.includes('$')) code = 'USD';
    else if (raw.includes('₹')) code = 'INR';
  }
  if (!amt || amt <= 0) return { currency: 'AED', foreign_amount: null, exchange_rate: null, note: `Currency paid: ${raw}` };
  const rate = aed / amt;
  if (!code) {
    if (rate > 2.5 && rate < 5) code = 'USD';
    else if (rate > 0.02 && rate < 0.06) code = 'INR';
    else if (Math.abs(rate - 1) < 0.001) code = 'AED';
  }
  if (!code) return { currency: 'AED', foreign_amount: null, exchange_rate: null, note: `Currency paid: ${raw}` };
  if (code === 'AED') return { currency: 'AED', foreign_amount: null, exchange_rate: null, note: null };
  return { currency: code, foreign_amount: amt, exchange_rate: rate, note: null };
}

function sheetRows(ws: ExcelJS.Worksheet): Cell[][] {
  const out: Cell[][] = [];
  ws.eachRow({ includeEmpty: true }, (row, n) => {
    const vals: Cell[] = [];
    const max = Math.max(row.cellCount, 0);
    for (let c = 1; c <= max; c++) vals.push(cellValue(row.getCell(c).value));
    out[n - 1] = vals;
  });
  for (let i = 0; i < out.length; i++) if (!out[i]) out[i] = [];
  return out;
}

function findCol(headers: string[], ...tests: RegExp[]): number {
  for (const t of tests) {
    const i = headers.findIndex((h) => t.test(h));
    if (i >= 0) return i;
  }
  return -1;
}

export async function parseWorkbook(buf: Buffer | ArrayBuffer, partnerNames: { name: string; short_name: string; aliases: string[] }[]): Promise<Parsed> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as any);
  const rows: ParsedRow[] = [];
  const warnings: string[] = [];
  const sheets: Record<string, number> = {};
  const partnerKey = (h: string) => {
    for (const p of partnerNames) {
      for (const a of [p.name, p.short_name, ...p.aliases].map(norm)) if (a && h.includes(a)) return p.name;
    }
    return null;
  };

  for (const ws of wb.worksheets) {
    const type = SHEETS[norm(ws.name)];
    if (!type) continue;
    const data = sheetRows(ws);
    const hi = data.findIndex((r) => r.length && /^s\s*no/.test(norm(r[0])));
    if (hi < 0) { warnings.push(`Sheet "${ws.name}": no header row starting "S. no." found; skipped.`); continue; }
    const H = data[hi].map(norm);
    const col = {
      date: findCol(H, /^date/),
      particular: findCol(H, /^particular/, /description/),
      customer: findCol(H, /^customer/, /^client/),
      head: findCol(H, /^head/),
      account: findCol(H, /^account/, /received/),
      comments: findCol(H, /^comment/, /^remark/),
      whom: findCol(H, /by whom/, /paid by/, /^partner/),
      method: findCol(H, /^method/, /^mode/),
      currency: findCol(H, /currency/, /^usd/, /foreign/),
      amount: type === 'sale' ? findCol(H, /project amount/, /^amount/) : findCol(H, /amount aed/, /aed/, /^amount/),
    };
    const shareCols: { partner: string; col: number }[] = [];
    if (type === 'sale') {
      H.forEach((h, i) => {
        if (/share/.test(h) || h.includes('%')) {
          const p = partnerKey(h);
          if (p) shareCols.push({ partner: p, col: i });
        }
      });
    }
    let count = 0;
    for (let r = hi + 1; r < data.length; r++) {
      const row = data[r];
      const get = (i: number) => (i >= 0 ? row[i] ?? null : null);
      const amount = toNum(get(col.amount));
      const date = toDate(get(col.date));
      const particular = str(get(col.particular));
      if (!amount && !date && !particular) continue;
      if (!amount || amount <= 0) { warnings.push(`${ws.name} row ${r + 1}: no amount; skipped.`); continue; }
      if (!date) { warnings.push(`${ws.name} row ${r + 1}: no valid date; skipped.`); continue; }
      const fx = type === 'purchase' || type === 'expense' || type === 'undistributed' ? parseForeign(get(col.currency), amount)
        : { currency: 'AED', foreign_amount: null, exchange_rate: null, note: null };
      const whomRaw = str(get(col.whom));
      const partner = whomRaw ? partnerKey(norm(whomRaw)) : null;
      if ((type === 'purchase' || type === 'expense' || type === 'undistributed' || type === 'withdrawal') && !partner) {
        warnings.push(`${ws.name} row ${r + 1}: "By Whom" (${whomRaw ?? 'blank'}) is not a known partner; skipped.`);
        continue;
      }
      let shares: ParsedRow['shares'] = null;
      if (type === 'sale' && shareCols.length) {
        shares = shareCols.map((s) => {
          let pct = toNum(get(s.col)) ?? 0;
          if (pct <= 1.000001) pct = pct * 100;
          return { partner: s.partner, pct: Math.round(pct * 10000) / 10000 };
        });
        const tot = shares.reduce((x, y) => x + y.pct, 0);
        if (Math.abs(tot - 100) > 0.01) { warnings.push(`${ws.name} row ${r + 1}: shares add up to ${tot}%, project default used.`); shares = null; }
      }
      rows.push({
        sheet: ws.name, rowNo: r + 1, type, txn_date: date, particular, client: str(get(col.customer)), head: str(get(col.head)),
        amount, currency: fx.currency, foreign_amount: fx.foreign_amount, exchange_rate: fx.exchange_rate, partner,
        method: str(get(col.method)), account: str(get(col.account)), comments: [str(get(col.comments)), fx.note].filter(Boolean).join(' · ') || null, shares,
      });
      count++;
    }
    sheets[ws.name] = count;
  }

  // Overview: partner columns sit to the right of labels like "Earnings", "Balance To Pay"
  const overview: OverviewCheck[] = [];
  const ov = wb.worksheets.find((w) => norm(w.name) === 'overview');
  if (ov) {
    const data = sheetRows(ov);
    const hdr = data.find((r) => r.filter((c) => c && partnerKey(norm(c))).length >= 2);
    if (hdr) {
      const pcols = hdr.map((c, i) => ({ i, p: c ? partnerKey(norm(c)) : null })).filter((x) => x.p);
      const want: Record<string, string> = { earnings: 'Earnings', 'direct indirect expenses': 'Cost share', 'personal invested amount': 'Personal invested', withrawan: 'Withdrawn', withdrawn: 'Withdrawn', 'balance to pay': 'Balance to pay' };
      for (const r of data) {
        for (const { i, p } of pcols) {
          const label = want[norm(r[i])];
          const v = toNum(r[i + 1] ?? null);
          if (label && v !== null) overview.push({ label, partner: p, expected: v });
        }
        const l0 = norm(r[0]);
        if (l0 === 'received from clients') overview.push({ label: 'Received from clients', partner: null, expected: toNum(r[1] ?? null) ?? 0 });
        if (l0 === 'balance amount') overview.push({ label: 'Cash flow balance', partner: null, expected: toNum(r[1] ?? null) ?? 0 });
      }
    }
  }
  return { rows, warnings, overview, sheets };
}

/**
 * Inserts many entries in a few statements instead of several round trips per row: serial numbers are reserved
 * once per project and type (under the same lock as single entries), rows go in as one JSON array, shares as another.
 */
async function insertBatch(c: PoolClient, batch: { row: Record<string, any>; shares: { partner_id: number; share_pct: number; amount: number }[] }[]) {
  if (!batch.length) return;
  const next = new Map<string, number>();
  for (const b of batch) {
    const k = `${b.row.project_id ?? 0}:${b.row.type}`;
    if (!next.has(k)) {
      await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`serial:${k}`]);
      const r = await q1<{ n: number }>('SELECT COALESCE(MAX(serial_no),0)+1 AS n FROM transactions WHERE project_id IS NOT DISTINCT FROM $1 AND type=$2', [b.row.project_id ?? null, b.row.type], c);
      next.set(k, r!.n);
    }
    b.row.serial_no = next.get(k)!;
    next.set(k, b.row.serial_no + 1);
  }
  const cols = [...new Set(batch.flatMap((b) => Object.keys(b.row)))];
  for (let i = 0; i < batch.length; i += 500) {
    const part = batch.slice(i, i + 500);
    const ids = await q<{ id: number; project_id: number | null; type: string; serial_no: number }>(
      `INSERT INTO transactions(${cols.join(',')})
       SELECT ${cols.join(',')} FROM json_populate_recordset(NULL::transactions, $1::json)
       RETURNING id, project_id, type, serial_no`,
      [JSON.stringify(part.map((b) => b.row))], c);
    const idOf = new Map(ids.map((r) => [`${r.project_id ?? 0}:${r.type}:${r.serial_no}`, r.id]));
    const shares = part.flatMap((b) => b.shares.map((s) => ({ ...s, transaction_id: idOf.get(`${b.row.project_id ?? 0}:${b.row.type}:${b.row.serial_no}`) })));
    if (shares.some((s) => !s.transaction_id)) throw new Error('Import: could not match inserted rows');
    if (shares.length) {
      await q(`INSERT INTO transaction_shares(transaction_id, partner_id, share_pct, amount)
               SELECT transaction_id, partner_id, share_pct, amount FROM json_populate_recordset(NULL::transaction_shares, $1::json)`, [JSON.stringify(shares)], c);
    }
  }
}

const headKey = (s: string) => norm(s).replace(/clound/g, 'cloud').replace(/ expenses?$/, '').replace(/ exp$/, '');

/** Inserts parsed rows into a project as APPROVED, imported entries. */
export async function commitImport(opts: {
  projectId: number; parsed: Parsed; userId: number; defaultAccountId: number; replace: boolean; filename: string; batchId?: number;
}) {
  return tx(async (c: PoolClient) => {
    if (opts.batchId) {
      // claim the batch inside the transaction: a second click (or tab) waits, then finds it committed and stops
      const claimed = await q1('UPDATE import_batches SET status=\'committed\', committed_at=now() WHERE id=$1 AND status=\'preview\' RETURNING id', [opts.batchId], c);
      if (!claimed) throw new ValidationError('This workbook has already been imported (or was discarded).');
    }
    const project = await q1<any>('SELECT * FROM projects WHERE id=$1', [opts.projectId], c);
    if (!project) throw new Error('Project not found');
    if (opts.replace) {
      // only entries that came from an earlier import are replaced; entries made in the portal are kept
      const ids = (await q<{ id: number }>('SELECT id FROM transactions WHERE project_id=$1 AND imported', [project.id], c)).map((x) => x.id);
      await q('UPDATE transactions SET source_txn_id=NULL WHERE source_txn_id = ANY($1::int[])', [ids], c);
      await q('UPDATE transactions SET moved_to_txn_id=NULL WHERE moved_to_txn_id = ANY($1::int[]) OR id = ANY($1::int[])', [ids], c);
      await q('UPDATE statement_lines SET matched_txn_id=NULL WHERE matched_txn_id = ANY($1::int[])', [ids], c);
      await q('DELETE FROM transactions WHERE id = ANY($1::int[])', [ids], c);
      await audit({ entity: 'project', entityId: project.id, action: 'import_replace', userId: opts.userId, reason: `${ids.length} previously imported entries removed before import of ${opts.filename}` }, c);
    }
    const partners = await q<any>('SELECT id, name FROM partners', [], c);
    const pid = (name: string | null) => partners.find((p) => p.name === name)?.id ?? null;
    const defaults = await q<any>('SELECT partner_id, sales_pct, cost_pct FROM project_partner_shares WHERE project_id=$1', [project.id], c);
    const accounts = await q<any>('SELECT id, name, aliases FROM accounts', [], c);
    const acct = (name: string | null) => {
      if (!name) return opts.defaultAccountId;
      const n = norm(name);
      return accounts.find((a) => norm(a.name) === n || (a.aliases || []).map(norm).includes(n))?.id ?? opts.defaultAccountId;
    };
    const heads = await q<any>('SELECT id, name, category FROM heads', [], c);
    const head = async (name: string | null, category: 'sale' | 'cost') => {
      if (!name) return null;
      const k = headKey(name);
      let h = heads.find((x) => x.category === category && headKey(x.name) === k);
      if (!h) {
        h = await q1<any>('INSERT INTO heads(name, category) VALUES ($1,$2) ON CONFLICT (name, category) DO UPDATE SET name=EXCLUDED.name RETURNING id, name, category', [name.trim(), category], c);
        heads.push(h);
      }
      return h.id;
    };
    const clientIds = new Map<string, number>(); // each client name is looked up once, not once per row
    const client = async (name: string | null) => {
      if (!name) return project.client_id;
      const k = name.trim();
      if (!clientIds.has(k)) {
        await q('INSERT INTO clients(name) VALUES ($1) ON CONFLICT (name) DO NOTHING', [k], c);
        clientIds.set(k, (await q1<any>('SELECT id FROM clients WHERE name=$1', [k], c)).id);
      }
      return clientIds.get(k)!;
    };
    const meta = { status: 'approved', imported: true, tag: IMPORT_TAG, created_by: opts.userId, approved_by: opts.userId, approved_at: new Date() };
    let n = 0;
    const batch: { row: Record<string, any>; shares: { partner_id: number; share_pct: number; amount: number }[] }[] = [];
    for (const r of opts.parsed.rows) {
      const base: Record<string, any> = {
        type: r.type, project_id: project.id, txn_date: r.txn_date, particular: r.particular, comments: r.comments, client_id: null, head_id: null,
        paid_by: null, partner_id: null, method: r.method, account_id: null, to_account_id: null, currency: r.currency,
        foreign_amount: r.foreign_amount, exchange_rate: r.exchange_rate, amount: r.amount,
      };
      let shares: { partner_id: number; share_pct: number; amount: number }[] = [];
      if (r.type === 'sale') {
        base.client_id = await client(r.client);
        base.head_id = await head(r.head, 'sale');
        const src = r.shares ? r.shares.map((s) => ({ partner_id: pid(s.partner), share_pct: s.pct })) : defaults.map((d) => ({ partner_id: d.partner_id, share_pct: d.sales_pct }));
        shares = src.filter((s) => s.partner_id).map((s) => ({ partner_id: s.partner_id!, share_pct: s.share_pct, amount: (r.amount * s.share_pct) / 100 }));
      } else if (r.type === 'receipt') {
        base.client_id = await client(r.client);
        base.account_id = acct(r.account);
      } else if (r.type === 'withdrawal') {
        base.partner_id = pid(r.partner);
        base.account_id = acct(r.account);
      } else {
        base.head_id = await head(r.head, 'cost');
        base.paid_by = 'partner';
        base.partner_id = pid(r.partner);
        if (r.type !== 'undistributed') shares = defaults.map((d) => ({ partner_id: d.partner_id, share_pct: d.cost_pct, amount: (r.amount * d.cost_pct) / 100 }));
      }
      batch.push({ row: { ...base, ...meta }, shares });
      n++;
    }
    await insertBatch(c, batch);
    invalidate(TAG.master); // the import may add heads and clients
    await audit({ entity: 'project', entityId: project.id, action: 'import', userId: opts.userId, reason: `${n} entries imported from ${opts.filename}`, newValues: { sheets: opts.parsed.sheets } }, c);
    return n;
  });
}

/** Compares the portal's figures for a project with the numbers read from the workbook's Overview sheet. */
export async function overviewChecks(projectId: number, overview: OverviewCheck[]) {
  const { partnerSettlement, projectTotals } = await import('./ledger');
  const SYSTEM = { id: 0, email: 'system', name: 'system', roles: ['viewer'] as any, restrictProjects: false, projectIds: [], totpEnabled: false, mustChangePassword: false };
  const { rows } = await partnerSettlement(SYSTEM, { projectId });
  const [tot] = await projectTotals(SYSTEM, { projectId });
  return overview.map((o) => {
    const r = rows.find((x) => x.partner === o.partner);
    let got: number | undefined;
    if (o.label === 'Received from clients') got = tot.received;
    else if (o.label === 'Cash flow balance') got = tot.cash_balance;
    else if (r) got = ({ Earnings: r.earnings, 'Cost share': r.cost_share, 'Personal invested': r.personal_invested, Withdrawn: r.withdrawn, 'Balance to pay': r.balance } as Record<string, number>)[o.label];
    const ok = got !== undefined && Math.abs(Math.round(got * 100) - Math.round(o.expected * 100)) <= 0;
    return { ...o, got: got ?? null, ok };
  });
}
