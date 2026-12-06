import 'server-only';
import { parseEntryForm, type EntryInput } from './txn';
import { HttpError } from './mobileapi';

const MAX_FILES = 5;

/**
 * Reads an entry sent by the app: multipart form data (with receipt photos or PDFs as `files`) or JSON. Both become
 * the same fields as the web form (`share_<partnerId>` for a custom split), parsed by the same parseEntryForm.
 */
export async function readEntry(req: Request): Promise<{ input: EntryInput; files: File[]; requestKey: string | null }> {
  const ct = req.headers.get('content-type') || '';
  let fd: FormData;
  if (ct.includes('multipart/form-data')) {
    fd = await req.formData();
  } else {
    let b: Record<string, unknown>;
    try { b = await req.json(); } catch { throw new HttpError(400, 'The request was not valid JSON.'); }
    fd = new FormData();
    for (const [k, v] of Object.entries(b ?? {})) {
      if (k === 'shares' && v && typeof v === 'object') {
        for (const [pid, pct] of Object.entries(v as Record<string, unknown>)) fd.set(`share_${Number(pid)}`, String(pct ?? ''));
      } else if (v !== null && v !== undefined) fd.set(k, String(v));
    }
  }
  const files = fd.getAll('files').filter((f): f is File => typeof f !== 'string' && f.size > 0);
  if (files.length > MAX_FILES) throw new HttpError(422, `Attach at most ${MAX_FILES} files to one entry.`);
  const rk = String(fd.get('request_key') ?? '').trim();
  return { input: parseEntryForm(fd), files, requestKey: rk || null };
}
