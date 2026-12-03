'use server';
import { q, q1 } from '@/lib/db';
import { requireUserApi } from '@/lib/auth';
import { act, b, n, s } from '@/lib/actionkit';
import { PermissionError, ValidationError } from '@/lib/errors';
import { isAdmin } from '@/lib/perms';
import { commitImport, parseWorkbook, type Parsed } from '@/lib/importer';
import { withMsg } from '@/lib/flash';

async function admin() {
  const u = await requireUserApi();
  if (!isAdmin(u)) throw new PermissionError('Only an admin can import workbooks.');
  return u;
}

export async function uploadWorkbookAction(fd: FormData) {
  return act('/import', async () => {
    const u = await admin();
    const f = fd.get('file');
    if (!f || typeof f === 'string' || !f.size) throw new ValidationError('Choose an .xlsx file.');
    if (!/\.xlsx$/i.test(f.name)) throw new ValidationError('Only .xlsx workbooks can be imported (open .xls files in Excel and save as .xlsx).');
    if (f.size > 15 * 1024 * 1024) throw new ValidationError('The file is larger than 15 MB.');
    const projectId = n(fd, 'project_id');
    if (!projectId) throw new ValidationError('Choose the project to import into (create it first under Clients & projects if needed).');
    const partners = await q<any>('SELECT name, short_name, aliases FROM partners');
    let parsed: Parsed;
    try {
      parsed = await parseWorkbook(Buffer.from(await f.arrayBuffer()), partners);
    } catch {
      throw new ValidationError('Could not read this file as an Excel workbook.');
    }
    if (!parsed.rows.length) throw new ValidationError(`No entries found. ${parsed.warnings.join(' ')}`);
    const r = await q1<any>('INSERT INTO import_batches(filename, project_id, parsed, created_by) VALUES ($1,$2,$3,$4) RETURNING id', [f.name, projectId, JSON.stringify(parsed), u.id]);
    return withMsg(`/import?batch=${r.id}`, 'ok', 'Workbook read. Check the preview, then import.');
  });
}

export async function commitImportAction(fd: FormData) {
  const id = n(fd, 'batch');
  return act(`/import?batch=${id}`, async () => {
    const u = await admin();
    const batch = await q1<any>(`SELECT * FROM import_batches WHERE id=$1 AND status='preview'`, [id]);
    if (!batch) throw new ValidationError('This import was already done or discarded.');
    const accountId = n(fd, 'account_id');
    if (!accountId) throw new ValidationError('Choose the default bank account for receipts and withdrawals.');
    const count = await commitImport({ projectId: batch.project_id, parsed: batch.parsed, userId: u.id, defaultAccountId: accountId, replace: b(fd, 'replace'), filename: batch.filename });
    await q(`UPDATE import_batches SET status='committed', committed_at=now() WHERE id=$1`, [id]);
    return withMsg(`/import?batch=${id}`, 'ok', `${count} entries imported as approved, tagged "Imported from Excel".`);
  });
}

export async function discardImportAction(fd: FormData) {
  return act('/import', async () => {
    await admin();
    await q(`UPDATE import_batches SET status='discarded' WHERE id=$1 AND status='preview'`, [n(fd, 'batch')]);
    return 'Import discarded.';
  });
}
