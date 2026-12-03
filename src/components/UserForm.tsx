import { saveUserAction } from '@/app/(app)/admin/actions';

export function UserForm({ user, projects }: { user?: any; projects: { id: number; name: string }[] }) {
  const roles = user?.roles ?? ['maker'];
  const pids: number[] = user?.project_ids ?? [];
  return (
    <form action={saveUserAction} className="card">
      {user && <input type="hidden" name="id" value={user.id} />}
      <div className="row">
        <div className="field"><label>Name</label><input name="name" defaultValue={user?.name} required /></div>
        <div className="field"><label>E-mail (sign-in)</label><input name="email" type="email" defaultValue={user?.email} required /></div>
        {!user && <div className="field"><label>Temporary password</label><input name="password" type="text" required minLength={10} /><div className="hint">They must change it at first sign-in.</div></div>}
      </div>
      <div className="field"><label>Roles</label>
        <div className="inline-form">
          {[['maker', 'Maker — creates entries'], ['checker', 'Checker — approves/rejects others’ entries'], ['admin', 'Admin — master data, users, void'], ['viewer', 'Viewer — read-only reports']].map(([r, l]) => (
            <label key={r} className="check"><input type="checkbox" name={`role_${r}`} defaultChecked={roles.includes(r)} /> {l}</label>
          ))}
        </div>
        <div className="hint">A user can hold more than one role. Even with both Maker and Checker, nobody can approve their own entry.</div>
      </div>
      <div className="field">
        <label className="check"><input type="checkbox" name="restrict_projects" defaultChecked={user?.restrict_projects} /> Restrict to selected projects</label>
        <div className="inline-form" style={{ marginTop: '.4rem' }}>
          {projects.map((p) => <label key={p.id} className="check"><input type="checkbox" name="projects" value={p.id} defaultChecked={pids.includes(p.id)} /> {p.name}</label>)}
        </div>
        <div className="hint">Restricted users see only these projects; company bank/cash and partner-wide totals are hidden from them.</div>
      </div>
      {user && <div className="field"><label className="check"><input type="checkbox" name="active" defaultChecked={user.active} /> Active (untick to block sign-in)</label></div>}
      <button>{user ? 'Save user' : 'Create user'}</button>
    </form>
  );
}
