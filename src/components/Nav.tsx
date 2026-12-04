import Link from 'next/link';
import type { User } from '@/lib/types';
import { logoutAction } from '@/app/(auth)/actions';

export function NavLinks({ u, pending }: { u: User; pending: number }) {
  const r = (x: string) => u.roles.includes(x as any);
  const company = !u.restrictProjects;
  return (
    <nav>
      <Link href="/">Dashboard</Link>
      {(r('checker') || r('maker')) && <Link href="/approvals">Approvals {pending > 0 && <span className="pill">{pending}</span>}</Link>}
      {r('maker') && <Link href="/entries/new">+ New entry</Link>}
      <Link href="/entries">All entries</Link>
      <div className="sect">Books</div>
      <Link href="/projects">Clients &amp; projects</Link>
      {company && <Link href="/accounts">Bank &amp; cash</Link>}
      {company && <Link href="/partners">Partner accounts</Link>}
      <Link href="/reports">Reports</Link>
      <Link href="/assistant">AI assistant</Link>
      {(r('admin') || r('maker')) && <div className="sect">Tools</div>}
      {r('admin') && <Link href="/import">Import Excel</Link>}
      {(r('admin') || r('maker')) && <Link href="/recurring">Recurring entries</Link>}
      {r('admin') && (
        <>
          <div className="sect">Admin</div>
          <Link href="/admin/users">Users &amp; roles</Link>
          <Link href="/admin/setup">Master data</Link>
          <Link href="/admin/audit">Audit log</Link>
          <Link href="/admin/performance">Performance</Link>
        </>
      )}
    </nav>
  );
}

export function Who({ u }: { u: User }) {
  return (
    <div className="who">
      <div><strong>{u.name}</strong></div>
      <div className="muted small" style={{ color: 'var(--side-muted)' }}>{u.roles.join(', ')}</div>
      <div style={{ marginTop: '.5rem', display: 'flex', gap: '1rem' }}>
        <Link href="/profile" style={{ color: 'var(--side-accent)' }}>Profile &amp; 2FA</Link>
        <form action={logoutAction}><button>Sign out</button></form>
      </div>
    </div>
  );
}
