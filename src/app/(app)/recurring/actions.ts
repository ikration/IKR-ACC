'use server';
import { q, q1 } from '@/lib/db';
import { audit } from '@/lib/audit';
import { requireUserApi } from '@/lib/auth';
import { act, n, s } from '@/lib/actionkit';
import { PermissionError, ValidationError } from '@/lib/errors';
import { canMake, canSeeProject, isAdmin } from '@/lib/perms';
import { runRecurring } from '@/lib/recurring';

async function who() {
  const u = await requireUserApi();
  if (!canMake(u) && !isAdmin(u)) throw new PermissionError('Only makers and admins manage recurring entries.');
  return u;
}

export async function saveTemplateAction(fd: FormData) {
  return act('/recurring', async () => {
    const u = await who();
    const type = s(fd, 'type');
    if (!['sale', 'purchase', 'expense'].includes(type)) throw new ValidationError('Recurring entries can be Sales (AMC, hosting invoices) or Purchase/Expense (subscriptions).');
    const projectId = n(fd, 'project_id');
    if (!projectId || !canSeeProject(u, projectId)) throw new ValidationError('Choose a project.');
    const day = n(fd, 'day_of_month') ?? 1;
    if (day < 1 || day > 28) throw new ValidationError('Day must be 1–28.');
    const currency = s(fd, 'currency') || 'AED';
    const data = {
      type, project_id: projectId, particular: s(fd, 'particular'), head_id: n(fd, 'head_id'), client_id: n(fd, 'client_id'),
      currency, amount: currency === 'AED' ? n(fd, 'amount') : null, foreign_amount: currency !== 'AED' ? n(fd, 'amount') : null, exchange_rate: n(fd, 'exchange_rate'),
      paid_by: type === 'sale' ? null : s(fd, 'paid_by') || 'partner', partner_id: n(fd, 'partner_id'), account_id: n(fd, 'account_id'), method: s(fd, 'method') || null, comments: s(fd, 'comments') || null,
    };
    if (!(Number(data.amount ?? data.foreign_amount) > 0)) throw new ValidationError('Enter the amount.');
    const name = s(fd, 'name') || data.particular;
    const r = await q1<any>('INSERT INTO recurring_templates(name, day_of_month, data, created_by) VALUES ($1,$2,$3,$4) RETURNING id', [name, day, JSON.stringify(data), u.id]);
    await audit({ entity: 'recurring', entityId: r.id, action: 'create', userId: u.id, newValues: { name, day, ...data } });
  }, 'Recurring entry saved. A pending draft will be created on that day each month.');
}

export async function toggleTemplateAction(fd: FormData) {
  return act('/recurring', async () => {
    const u = await who();
    const id = n(fd, 'id');
    const t = await q1<any>('SELECT * FROM recurring_templates WHERE id=$1', [id]);
    if (!t) throw new ValidationError('Not found.');
    if (!isAdmin(u) && t.created_by !== u.id) throw new PermissionError('Only the creator or an admin can change this.');
    await q('UPDATE recurring_templates SET active = NOT active WHERE id=$1', [id]);
    await audit({ entity: 'recurring', entityId: id, action: t.active ? 'paused' : 'resumed', userId: u.id });
  }, 'Updated.');
}

export async function runNowAction() {
  return act('/recurring', async () => {
    await who();
    const r = await runRecurring();
    return `${r.created} draft(s) created.${r.errors.length ? ' Problems: ' + r.errors.join('; ') : ''}`;
  });
}
