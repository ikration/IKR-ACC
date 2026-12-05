'use server';
import { q, q1, tx } from '@/lib/db';
import { audit, diff } from '@/lib/audit';
import { clientIp, hashPassword, passwordProblem, requireUserApi } from '@/lib/auth';
import { act, b, n, s } from '@/lib/actionkit';
import { PermissionError, ValidationError } from '@/lib/errors';
import { isAdmin } from '@/lib/perms';
import { getSettings, setSetting } from '@/lib/settings';
import { createResetLink } from '@/lib/resets';
import { withMsg } from '@/lib/flash';
import { invalidate, TAG } from '@/lib/cache';

/** Where a master-data form returns to: the page it was sent from (Clients or Settings), else the default. */
function backTo(fd: FormData, def: string) {
  const v = String(fd.get('back') ?? '');
  return /^\/(clients|settings)(\?[\w=&-]*)?$/.test(v) ? v : def;
}

async function admin() {
  const u = await requireUserApi();
  if (!isAdmin(u)) throw new PermissionError('Only an admin can do that.');
  return u;
}

/* ---------- projects & clients ---------- */
export async function saveProjectAction(fd: FormData) {
  const id = n(fd, 'id');
  return act(id ? `/projects/${id}?tab=settings` : '/projects', async () => {
    const u = await admin();
    const name = s(fd, 'name');
    const code = s(fd, 'code').toUpperCase().replace(/[^A-Z0-9-]/g, '') || name.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
    if (!name) throw new ValidationError('Enter the project name.');
    let clientId = n(fd, 'client_id');
    const newClient = s(fd, 'new_client');
    return tx(async (c) => {
      if (newClient) {
        await q('INSERT INTO clients(name) VALUES ($1) ON CONFLICT (name) DO NOTHING', [newClient], c);
        clientId = (await q1<any>('SELECT id FROM clients WHERE name=$1', [newClient], c)).id;
        await audit({ entity: 'client', entityId: clientId, action: 'create', userId: u.id, newValues: { name: newClient } }, c);
      }
      const partners = await q<any>('SELECT id FROM partners ORDER BY sort_order', [], c);
      const splits = partners.map((p) => ({ partner_id: p.id, sales_pct: n(fd, `sales_${p.id}`) ?? 0, cost_pct: n(fd, `cost_${p.id}`) ?? 0 }));
      const st = splits.reduce((x, y) => x + y.sales_pct, 0), ct = splits.reduce((x, y) => x + y.cost_pct, 0);
      if (Math.abs(st - 100) > 0.0001 || Math.abs(ct - 100) > 0.0001) throw new ValidationError(`Default splits must each total 100% (sales ${st}%, cost ${ct}%).`);
      const vals = { name, code, client_id: clientId, status: s(fd, 'status') === 'closed' ? 'closed' : 'active', notes: s(fd, 'notes') || null,
        segment: s(fd, 'segment') === 'trading' ? 'trading' : 'service' };
      let pid = id;
      if (id) {
        const old = await q1<any>('SELECT name, code, client_id, status, notes, segment FROM projects WHERE id=$1', [id], c);
        const oldSplits = await q<any>('SELECT partner_id, sales_pct, cost_pct FROM project_partner_shares WHERE project_id=$1 ORDER BY partner_id', [id], c);
        if (old.segment !== vals.segment && await q1('SELECT 1 FROM transactions t JOIN trade_lines l ON l.transaction_id = t.id WHERE t.project_id = $1 LIMIT 1', [id], c)) {
          throw new ValidationError('This project already has trading entries with items, so it must stay a Trading project.');
        }
        await q('UPDATE projects SET name=$2, code=$3, client_id=$4, status=$5, notes=$6, segment=$7 WHERE id=$1', [id, vals.name, vals.code, vals.client_id, vals.status, vals.notes, vals.segment], c);
        const d = diff({ ...old, splits: oldSplits }, { ...vals, splits });
        await audit({ entity: 'project', entityId: id, action: 'update', userId: u.id, oldValues: d.old, newValues: d.new }, c);
      } else {
        pid = (await q1<any>('INSERT INTO projects(name, code, client_id, status, notes, segment) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id', [vals.name, vals.code, vals.client_id, vals.status, vals.notes, vals.segment], c)).id;
        await audit({ entity: 'project', entityId: pid, action: 'create', userId: u.id, newValues: { ...vals, splits } }, c);
      }
      await q('DELETE FROM project_partner_shares WHERE project_id=$1', [pid], c);
      for (const sp of splits) await q('INSERT INTO project_partner_shares(project_id, partner_id, sales_pct, cost_pct) VALUES ($1,$2,$3,$4)', [pid, sp.partner_id, sp.sales_pct, sp.cost_pct], c);
      invalidate(TAG.master);
      return withMsg(`/projects/${pid}${id ? '?tab=settings' : ''}`, 'ok', id ? 'Project saved.' : 'Project created.');
    });
  });
}

export async function saveClientAction(fd: FormData) {
  return act(backTo(fd, '/settings?tab=clients'), async () => {
    const u = await admin();
    const id = n(fd, 'id');
    const vals = { name: s(fd, 'name'), contact: s(fd, 'contact') || null, email: s(fd, 'email') || null, phone: s(fd, 'phone') || null, active: id ? b(fd, 'active') : true };
    if (!vals.name) throw new ValidationError('Enter the client name.');
    if (id) {
      const old = await q1<any>('SELECT name, contact, email, phone, active FROM clients WHERE id=$1', [id]);
      await q('UPDATE clients SET name=$2, contact=$3, email=$4, phone=$5, active=$6 WHERE id=$1', [id, vals.name, vals.contact, vals.email, vals.phone, vals.active]);
      const d = diff(old, vals);
      await audit({ entity: 'client', entityId: id, action: 'update', userId: u.id, oldValues: d.old, newValues: d.new });
    } else {
      const r = await q1<any>('INSERT INTO clients(name, contact, email, phone) VALUES ($1,$2,$3,$4) RETURNING id', [vals.name, vals.contact, vals.email, vals.phone]);
      await audit({ entity: 'client', entityId: r.id, action: 'create', userId: u.id, newValues: vals });
    }
    invalidate(TAG.master);
  }, 'Client saved.');
}

/* ---------- accounts, partners, heads ---------- */
export async function saveAccountAction(fd: FormData) {
  return act(backTo(fd, '/settings?tab=accounts'), async () => {
    const u = await admin();
    const id = n(fd, 'id');
    const vals = {
      name: s(fd, 'name'), kind: s(fd, 'kind') === 'cash' ? 'cash' : 'bank', bank_name: s(fd, 'bank_name') || null, account_no: s(fd, 'account_no') || null,
      opening_balance: n(fd, 'opening_balance') ?? 0, opening_date: s(fd, 'opening_date') || new Date().toISOString().slice(0, 10), active: id ? b(fd, 'active') : true,
    };
    if (!vals.name) throw new ValidationError('Enter the account name.');
    if (id) {
      const old = await q1<any>('SELECT name, kind, bank_name, account_no, opening_balance, opening_date, active FROM accounts WHERE id=$1', [id]);
      await q('UPDATE accounts SET name=$2, kind=$3, bank_name=$4, account_no=$5, opening_balance=$6, opening_date=$7, active=$8 WHERE id=$1',
        [id, vals.name, vals.kind, vals.bank_name, vals.account_no, vals.opening_balance, vals.opening_date, vals.active]);
      const d = diff(old, vals);
      await audit({ entity: 'account', entityId: id, action: 'update', userId: u.id, oldValues: d.old, newValues: d.new });
    } else {
      const r = await q1<any>('INSERT INTO accounts(name, kind, bank_name, account_no, opening_balance, opening_date) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id',
        [vals.name, vals.kind, vals.bank_name, vals.account_no, vals.opening_balance, vals.opening_date]);
      await audit({ entity: 'account', entityId: r.id, action: 'create', userId: u.id, newValues: vals });
    }
    invalidate(TAG.master);
  }, 'Account saved.');
}

export async function savePartnerAction(fd: FormData) {
  return act(backTo(fd, '/settings?tab=partners'), async () => {
    const u = await admin();
    const id = n(fd, 'id');
    const aliases = s(fd, 'aliases').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
    const vals = { name: s(fd, 'name'), short_name: s(fd, 'short_name') || s(fd, 'name'), aliases, active: id ? b(fd, 'active') : true };
    if (!vals.name) throw new ValidationError('Enter the partner name.');
    if (id) {
      const old = await q1<any>('SELECT name, short_name, aliases, active FROM partners WHERE id=$1', [id]);
      await q('UPDATE partners SET name=$2, short_name=$3, aliases=$4, active=$5 WHERE id=$1', [id, vals.name, vals.short_name, vals.aliases, vals.active]);
      const d = diff(old, vals);
      await audit({ entity: 'partner', entityId: id, action: 'update', userId: u.id, oldValues: d.old, newValues: d.new });
      invalidate(TAG.master);
    } else {
      const r = await q1<any>('INSERT INTO partners(name, short_name, aliases, sort_order) VALUES ($1,$2,$3,(SELECT COALESCE(MAX(sort_order),0)+1 FROM partners)) RETURNING id', [vals.name, vals.short_name, vals.aliases]);
      await audit({ entity: 'partner', entityId: r.id, action: 'create', userId: u.id, newValues: vals });
      invalidate(TAG.master);
      return 'Partner added. Set their share on each project (Projects → Settings) so the splits total 100%.';
    }
  }, 'Partner saved.');
}

export async function saveHeadAction(fd: FormData) {
  return act(backTo(fd, '/settings?tab=heads'), async () => {
    const u = await admin();
    const id = n(fd, 'id');
    const vals = { name: s(fd, 'name'), category: s(fd, 'category') === 'sale' ? 'sale' : 'cost', active: id ? b(fd, 'active') : true };
    if (!vals.name) throw new ValidationError('Enter the head name.');
    if (id) {
      const old = await q1<any>('SELECT name, category, active FROM heads WHERE id=$1', [id]);
      await q('UPDATE heads SET name=$2, category=$3, active=$4 WHERE id=$1', [id, vals.name, vals.category, vals.active]);
      const d = diff(old, vals);
      await audit({ entity: 'head', entityId: id, action: 'update', userId: u.id, oldValues: d.old, newValues: d.new });
    } else {
      const r = await q1<any>('INSERT INTO heads(name, category) VALUES ($1,$2) RETURNING id', [vals.name, vals.category]);
      await audit({ entity: 'head', entityId: r.id, action: 'create', userId: u.id, newValues: vals });
    }
    invalidate(TAG.master);
  }, 'Head saved.');
}

export async function saveSettingsAction(fd: FormData) {
  return act(backTo(fd, '/settings?tab=settings'), async () => {
    const u = await admin();
    const old = await getSettings();
    const rates: Record<string, number> = { AED: 1 };
    for (const line of s(fd, 'rates').split('\n')) {
      const m = line.trim().toUpperCase().match(/^([A-Z]{3})\s*[=:,\s]\s*([0-9.]+)$/);
      if (m && m[1] !== 'AED') rates[m[1]] = Number(m[2]);
      else if (line.trim() && !/^AED/i.test(line.trim())) throw new ValidationError(`Could not read the rate line "${line.trim()}". Use e.g. USD = 3.6725`);
    }
    const methods = s(fd, 'methods').split('\n').map((x) => x.trim()).filter(Boolean);
    const idle = Math.min(Math.max(n(fd, 'session_idle_minutes') ?? 30, 5), 480);
    const lock = Math.min(Math.max(n(fd, 'lockout_threshold') ?? 5, 3), 20);
    const lockMin = Math.min(Math.max(n(fd, 'lockout_minutes') ?? 15, 1), 1440);
    const next = { company_name: s(fd, 'company_name') || old.company_name, exchange_rates: rates, methods, session_idle_minutes: idle, lockout_threshold: lock, lockout_minutes: lockMin };
    for (const [k, v] of Object.entries(next)) await setSetting(k, v);
    const d = diff(old as any, next);
    await audit({ entity: 'settings', action: 'update', userId: u.id, oldValues: d.old, newValues: d.new });
  }, 'Settings saved.');
}

/* ---------- users ---------- */
const ROLES = ['admin', 'checker', 'maker', 'viewer'];

export async function saveUserAction(fd: FormData) {
  const id = n(fd, 'id');
  return act(id ? `/admin/users/${id}` : '/admin/users', async () => {
    const u = await admin();
    const email = s(fd, 'email').toLowerCase();
    const name = s(fd, 'name');
    if (!/^[^@\s]+@[^@\s]+$/.test(email)) throw new ValidationError('Enter a valid e-mail.');
    if (!name) throw new ValidationError('Enter the name.');
    const roles = ROLES.filter((r) => fd.get(`role_${r}`) === 'on');
    if (!roles.length) throw new ValidationError('Give the user at least one role.');
    const restrict = b(fd, 'restrict_projects');
    const projectIds = fd.getAll('projects').map(Number).filter(Boolean);
    if (restrict && !projectIds.length) throw new ValidationError('Pick at least one project, or untick "Restrict to projects".');
    const active = id ? b(fd, 'active') : true;
    return tx(async (c) => {
      let uid = id;
      if (id) {
        if (id === u.id && (!roles.includes('admin') || !active)) throw new ValidationError('You cannot remove your own admin role or deactivate yourself.');
        const old = await q1<any>(`SELECT u.email, u.name, u.active, u.restrict_projects,
          ARRAY(SELECT r.code FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=u.id ORDER BY r.code) AS roles,
          ARRAY(SELECT project_id FROM user_projects WHERE user_id=u.id ORDER BY project_id) AS projects FROM users u WHERE u.id=$1`, [id], c);
        await q('UPDATE users SET email=$2, name=$3, active=$4, restrict_projects=$5 WHERE id=$1', [id, email, name, active, restrict], c);
        if (!active) await q('DELETE FROM sessions WHERE user_id=$1', [id], c);
        const d = diff(old, { email, name, active, restrict_projects: restrict, roles: [...roles].sort(), projects: restrict ? [...projectIds].sort((a, b) => a - b) : [] });
        await audit({ entity: 'user', entityId: id, action: 'update', userId: u.id, oldValues: d.old, newValues: d.new }, c);
      } else {
        const pw = s(fd, 'password');
        const prob = passwordProblem(pw);
        if (prob) throw new ValidationError(prob);
        uid = (await q1<any>('INSERT INTO users(email, name, password_hash, restrict_projects, must_change_password) VALUES ($1,$2,$3,$4,true) RETURNING id',
          [email, name, await hashPassword(pw), restrict], c)).id;
        await audit({ entity: 'user', entityId: uid, action: 'create', userId: u.id, newValues: { email, name, roles, restrict_projects: restrict, projects: projectIds } }, c);
      }
      await q('DELETE FROM user_roles WHERE user_id=$1', [uid], c);
      await q('INSERT INTO user_roles(user_id, role_id) SELECT $1, id FROM roles WHERE code = ANY($2::text[])', [uid, roles], c);
      await q('DELETE FROM user_projects WHERE user_id=$1', [uid], c);
      if (restrict) for (const p of projectIds) await q('INSERT INTO user_projects(user_id, project_id) VALUES ($1,$2)', [uid, p], c);
      return withMsg(`/admin/users/${uid}`, 'ok', id ? 'User saved.' : 'User created. They must change the password at first sign-in.');
    });
  });
}

export async function userSecurityAction(fd: FormData) {
  const id = Number(fd.get('id'));
  const what = s(fd, 'what');
  return act(`/admin/users/${id}`, async () => {
    const u = await admin();
    const ip = await clientIp();
    if (what === 'unlock') {
      await q('UPDATE users SET locked_until=NULL, failed_attempts=0 WHERE id=$1', [id]);
      await audit({ entity: 'user', entityId: id, action: 'unlocked', userId: u.id, ip });
      return 'Account unlocked.';
    }
    if (what === 'reset2fa') {
      await q('UPDATE users SET totp_enabled=false, totp_secret=NULL WHERE id=$1', [id]);
      await audit({ entity: 'user', entityId: id, action: '2fa_reset_by_admin', userId: u.id, ip });
      return 'Two-step verification removed. The user can set it up again from their profile.';
    }
    if (what === 'resetlink') {
      const link = await createResetLink(id);
      await audit({ entity: 'user', entityId: id, action: 'reset_link_created', userId: u.id, ip });
      return `Reset link (valid 1 hour, send it to the user privately): ${link}`;
    }
    if (what === 'logout') {
      await q('DELETE FROM sessions WHERE user_id=$1', [id]);
      await audit({ entity: 'user', entityId: id, action: 'sessions_revoked', userId: u.id, ip });
      return 'All sessions for this user were signed out.';
    }
    throw new ValidationError('Unknown action.');
  });
}

/** An admin without the Maker role adds it to their own account (audited). Approval rules are unchanged:
 *  nobody can approve an entry they created, so another checker still has to approve it. */
export async function grantSelfMakerAction(fd: FormData) {
  const back = s(fd, 'back') || '/entries/new';
  const to = back.startsWith('/entries/new') ? back : '/entries/new';
  return act(to, async () => {
    const u = await admin();
    await tx(async (c) => {
      await q(`INSERT INTO user_roles(user_id, role_id) SELECT $1, id FROM roles WHERE code='maker' ON CONFLICT DO NOTHING`, [u.id], c);
      await audit({ entity: 'user', entityId: u.id, action: 'update', userId: u.id, oldValues: { roles: u.roles }, newValues: { roles: [...new Set([...u.roles, 'maker'])].sort(), reason: 'Admin added the Maker role to own account' } }, c);
    });
    return withMsg(to, 'ok', 'Maker role added. You can now record entries; another checker approves them.');
  });
}
