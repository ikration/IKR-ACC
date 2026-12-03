import 'server-only';
import { q } from './db';
import type { User } from './types';
import { partnerSettlement, type Filters, type PartnerSettlement } from './ledger';
import { projectFilter } from './perms';

/** Settlement per project for every partner, plus a company-level line for entries without a project. */
export async function settlementByProject(u: User, f: Filters = {}) {
  const params: unknown[] = [];
  const projects = await q<any>(`SELECT p.id, p.name, p.status FROM projects p WHERE ${projectFilter(u, 'p.id', params)} ORDER BY p.status, p.name`, params);
  const all = await partnerSettlement(u, { ...f, projectId: undefined });
  const byProject: { project_id: number | null; project: string; rows: PartnerSettlement[] }[] = [];
  const keys: (keyof PartnerSettlement)[] = ['earnings', 'cost_share', 'net_earnings', 'paid_personally', 'capital', 'personal_invested', 'total_due', 'withdrawn', 'balance', 'undistributed'];
  const rest = all.rows.map((r) => ({ ...r }));
  for (const p of projects) {
    const s = await partnerSettlement(u, { ...f, projectId: p.id });
    byProject.push({ project_id: p.id, project: p.name, rows: s.rows });
    for (const r of s.rows) {
      const x = rest.find((y) => y.partner_id === r.partner_id)!;
      for (const k of keys) (x as any)[k] -= r[k] as number;
    }
  }
  if (rest.some((r) => keys.some((k) => Math.abs(r[k] as number) > 0.004))) byProject.push({ project_id: null, project: 'Company level (no project)', rows: rest });
  return { all, byProject };
}
