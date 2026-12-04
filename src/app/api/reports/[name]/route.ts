import { timed } from '@/lib/reqlog';
import { getUser } from '@/lib/auth';
import { buildReport, REPORTS } from '@/lib/reports';
import { readParams } from '@/lib/reportparams';
import { toPdf, toXlsx } from '@/lib/exporters';
import { PermissionError } from '@/lib/errors';
import { audit } from '@/lib/audit';
import { logSlow } from '@/lib/db';

export async function GET(req: Request, ctx: { params: Promise<{ name: string }> }) {
  return timed('GET', '/api/reports', () => handle(req, ctx), (r) => r.status);
}

async function handle(req: Request, ctx: { params: Promise<{ name: string }> }): Promise<Response> {
  const u = await getUser();
  if (!u) return new Response('Sign in first', { status: 401 });
  const { name } = await ctx.params;
  if (!REPORTS[name]) return new Response('Unknown report', { status: 404 });
  const url = new URL(req.url);
  let report;
  try {
    report = await buildReport(name, u, readParams((k) => url.searchParams.get(k)));
  } catch (e) {
    if (e instanceof PermissionError) return new Response(e.message, { status: 403 });
    console.error('[report failed]', name, e);
    return new Response(`The report could not be built: ${e instanceof Error ? e.message : String(e)}`, { status: 500 });
  }
  const fmt = url.searchParams.get('format') === 'pdf' ? 'pdf' : 'xlsx';
  const t0 = performance.now();
  let body: Buffer | Uint8Array;
  try {
    body = fmt === 'pdf' ? await toPdf(report) : await toXlsx(report);
  } catch (e) {
    console.error('[export failed]', name, fmt, e);
    return new Response(`The ${fmt.toUpperCase()} file could not be created: ${e instanceof Error ? e.message : String(e)}`, { status: 500 });
  }
  const ms = performance.now() - t0;
  if (ms > 1000) logSlow('api', `/api/reports/${name}`, ms, fmt);
  await audit({ entity: 'report', entityId: name, action: `export_${fmt}`, userId: u.id, newValues: Object.fromEntries(url.searchParams) });
  const file = `${name}-${new Date().toISOString().slice(0, 10)}.${fmt}`;
  return new Response(new Uint8Array(body), {
    headers: {
      'Content-Type': fmt === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${file}"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
