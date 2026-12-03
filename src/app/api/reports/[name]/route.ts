import { getUser } from '@/lib/auth';
import { buildReport, REPORTS } from '@/lib/reports';
import { readParams } from '@/lib/reportparams';
import { toPdf, toXlsx } from '@/lib/exporters';
import { PermissionError } from '@/lib/errors';
import { audit } from '@/lib/audit';

export async function GET(req: Request, ctx: { params: Promise<{ name: string }> }) {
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
    throw e;
  }
  const fmt = url.searchParams.get('format') === 'pdf' ? 'pdf' : 'xlsx';
  const body = fmt === 'pdf' ? await toPdf(report) : await toXlsx(report);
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
