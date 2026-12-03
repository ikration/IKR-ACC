import Link from 'next/link';
import { requireAdminPage } from '@/lib/adminguard';
import { q } from '@/lib/db';
import { fmtDateTime } from '@/lib/format';
import { Flash, PageHead } from '@/components/ui';
import { UserForm } from '@/components/UserForm';

export default async function Users({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireAdminPage();
  const sp = await searchParams;
  const users = await q<any>(`SELECT u.*, ARRAY(SELECT r.code FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=u.id ORDER BY r.code) AS roles,
     ARRAY(SELECT p.name FROM user_projects up JOIN projects p ON p.id=up.project_id WHERE up.user_id=u.id) AS projects FROM users u ORDER BY u.active DESC, u.name`);
  const projects = await q<any>('SELECT id, name FROM projects ORDER BY name');
  return (
    <>
      <PageHead title="Users & roles" />
      <Flash sp={sp} />
      <div className="tablewrap"><table>
        <thead><tr><th>Name</th><th>E-mail</th><th>Roles</th><th>Projects</th><th>2FA</th><th>Status</th><th>Last sign-in</th></tr></thead>
        <tbody>{users.map((x) => (
          <tr key={x.id}>
            <td><Link href={`/admin/users/${x.id}`}>{x.name}</Link></td><td>{x.email}</td><td>{x.roles.join(', ')}</td>
            <td>{x.restrict_projects ? x.projects.join(', ') : 'All'}</td><td>{x.totp_enabled ? '✓' : ''}</td>
            <td>{!x.active ? <span className="badge b-voided">Inactive</span> : x.locked_until && new Date(x.locked_until) > new Date() ? <span className="badge b-rejected">Locked</span> : <span className="badge b-approved">Active</span>}</td>
            <td>{fmtDateTime(x.last_login_at)}</td>
          </tr>
        ))}</tbody>
      </table></div>
      <h2>Add a user</h2>
      <UserForm projects={projects} />
    </>
  );
}
