import type { Role, User } from './types';
import { PermissionError } from './errors';

export const has = (u: User, r: Role) => u.roles.includes(r);
export const isAdmin = (u: User) => has(u, 'admin');
export const canMake = (u: User) => has(u, 'maker');
export const canCheck = (u: User) => has(u, 'checker');

export function canSeeProject(u: User, projectId: number | null | undefined): boolean {
  if (!u.restrictProjects) return true;
  if (projectId == null) return false; // company-level entries are hidden from project-restricted users
  return u.projectIds.includes(projectId);
}

/** Company-wide views (bank & cash, partner totals) need an unrestricted user. */
export const canSeeCompany = (u: User) => !u.restrictProjects;

export function assert(cond: unknown, msg = 'You are not allowed to do that.'): asserts cond {
  if (!cond) throw new PermissionError(msg);
}

/** SQL fragment restricting transactions/projects for a project-restricted user. */
export function projectFilter(u: User, col: string, params: unknown[]): string {
  if (!u.restrictProjects) return 'TRUE';
  params.push(u.projectIds);
  return `${col} = ANY($${params.length}::int[])`;
}

type TxnLike = { status: string; created_by: number | null; project_id: number | null };

const scopeOk = (u: User, t: TxnLike) => (t.project_id == null ? canSeeCompany(u) : canSeeProject(u, t.project_id));

export function canEditTxn(u: User, t: TxnLike) {
  return canMake(u) && t.created_by === u.id && (t.status === 'pending' || t.status === 'rejected') && scopeOk(u, t);
}
export function canApproveTxn(u: User, t: TxnLike) {
  return canCheck(u) && t.status === 'pending' && t.created_by !== u.id && scopeOk(u, t);
}
export function canVoidTxn(u: User, t: TxnLike) {
  return isAdmin(u) && t.status === 'approved' && scopeOk(u, t);
}

/** Shows the Add Entry button: makers open the form; an admin without the Maker role is offered to add it. */
export const canAddEntry = (u: User) => canMake(u) || isAdmin(u);

/** Entries made by an admin are approved when saved; entries by other makers wait for a different checker. */
export const autoApproves = (u: User) => isAdmin(u);
