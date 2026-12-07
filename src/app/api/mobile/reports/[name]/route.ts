import { reportFor, REPORTS } from '@/lib/reports';
import { readParams } from '@/lib/reportparams';
import { HttpError, mobileUser, route } from '@/lib/mobileapi';

/**
 * One report as JSON (KPIs, charts and tables), with the same filters as the web page: period or from/to, project,
 * client, head, partner, account, status. Excel and PDF come from /api/reports/<name>?format=xlsx|pdf with the same
 * query and the Bearer token.
 */
export const GET = route('reports:get', async (req, ctx: { params: Promise<{ name: string }> }) => {
  const u = await mobileUser();
  const { name } = await ctx.params;
  if (!REPORTS[name]) throw new HttpError(404, 'Unknown report.');
  const url = new URL(req.url);
  const p = readParams((k) => url.searchParams.get(k));
  const report = await reportFor(name, u, p);
  // the screen draws at most 300 rows per table; the export has them all
  const tables = report.tables.map((t) => ({ ...t, total_rows: t.rows.length, rows: t.rows.slice(0, 300) }));
  return { ...report, tables, params: { from: p.from ?? null, to: p.to ?? null } };
});
