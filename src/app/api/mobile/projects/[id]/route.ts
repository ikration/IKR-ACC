import { q1 } from '@/lib/db';
import { partnerSettlement, projectTotals } from '@/lib/ledger';
import { masterData } from '@/lib/queries';
import { canAddEntry, canSeeProject } from '@/lib/perms';
import { HttpError, intParam, mobileUser, route } from '@/lib/mobileapi';

/** A project's header, totals, default partner split and partner settlement. Its entries come from /transactions?project=. */
export const GET = route('projects:get', async (_req, ctx: { params: Promise<{ id: string }> }) => {
  const u = await mobileUser();
  const pid = intParam((await ctx.params).id);
  if (!pid || !canSeeProject(u, pid)) throw new HttpError(404, 'Project not found.');
  const [project, md, totals, settle] = await Promise.all([
    q1<any>('SELECT p.id, p.code, p.name, p.status, p.segment, p.client_id, c.name AS client FROM projects p LEFT JOIN clients c ON c.id=p.client_id WHERE p.id=$1', [pid]),
    masterData(), projectTotals(u, { projectId: pid }), partnerSettlement(u, { projectId: pid }),
  ]);
  if (!project) throw new HttpError(404, 'Project not found.');
  const partners = md.partners.map((p: any) => {
    const s = md.shares.find((x: any) => x.project_id === pid && x.partner_id === p.id);
    return { id: p.id, name: p.name, short_name: p.short_name, sales_pct: s?.sales_pct ?? null, cost_pct: s?.cost_pct ?? null };
  });
  return { project, partners, totals: totals[0] ?? null, settlement: settle, canAdd: canAddEntry(u) && project.status === 'active' };
});
