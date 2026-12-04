import { notFound } from 'next/navigation';
import { requireAdminPage } from '@/lib/adminguard';
import { q, q1 } from '@/lib/db';
import { fmtDateTime } from '@/lib/format';
import { Flash, PageHead } from '@/components/ui';
import { UserForm } from '@/components/UserForm';
import { userSecurityAction } from '../../actions';

export default async function UserPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  await requireAdminPage();
  const { id } = await params;
  if (!/^\d{1,9}$/.test(id)) notFound();
  const sp = await searchParams;
  const user = await q1<any>(`SELECT u.*, ARRAY(SELECT r.code FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=u.id) AS roles,
     ARRAY(SELECT project_id FROM user_projects WHERE user_id=u.id) AS project_ids FROM users u WHERE u.id=$1`, [Number(id)]);
  if (!user) notFound();
  const projects = await q<any>('SELECT id, name FROM projects ORDER BY name');
  const log = await q<any>(`SELECT l.*, u.name AS who FROM audit_log l LEFT JOIN users u ON u.id=l.user_id WHERE l.entity='user' AND l.entity_id=$1 ORDER BY l.at DESC LIMIT 30`, [String(user.id)]);
  const locked = user.locked_until && new Date(user.locked_until) > new Date();
  const btn = (what: string, label: string) => (
    <form action={userSecurityAction} className="inline"><input type="hidden" name="id" value={user.id} /><input type="hidden" name="what" value={what} /><button className="secondary">{label}</button></form>
  );
  return (
    <>
      <PageHead title={user.name} sub={`${user.email} · created ${fmtDateTime(user.created_at)}`} />
      <Flash sp={sp} />
      <UserForm user={user} projects={projects} />
      <div className="card">
        <h3 style={{ marginTop: 0 }}>Security</h3>
        <p className="small">{locked ? <span className="badge b-rejected">Locked until {fmtDateTime(user.locked_until)}</span> : 'Not locked.'} · 2FA {user.totp_enabled ? 'on' : 'off'} · failed attempts {user.failed_attempts}</p>
        <div className="actions">
          {locked && btn('unlock', 'Unlock account')}
          {btn('resetlink', 'Create password-reset link')}
          {user.totp_enabled && btn('reset2fa', 'Remove 2FA (lost phone)')}
          {btn('logout', 'Sign out everywhere')}
        </div>
      </div>
      <h2>Account history</h2>
      <div className="tablewrap"><table>
        <thead><tr><th>When</th><th>By</th><th>Action</th><th className="wrap">Details</th><th>IP</th></tr></thead>
        <tbody>{log.map((l) => <tr key={l.id}><td>{fmtDateTime(l.at)}</td><td>{l.who}</td><td>{l.action}</td><td className="wrap">{l.reason}{l.new_values && <pre className="json">{JSON.stringify(l.new_values)}</pre>}</td><td>{l.ip}</td></tr>)}</tbody>
      </table></div>
    </>
  );
}
