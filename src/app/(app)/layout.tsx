import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getUser } from '@/lib/auth';
import { pendingCount } from '@/lib/ledger';
import { NavLinks, Who } from '@/components/Nav';
import { Logo } from '@/components/Logo';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const u = await getUser();
  if (!u) redirect('/login');
  const pending = await pendingCount(u);
  return (
    <div className="shell">
      <aside className="side">
        <Link href="/" className="brand"><Logo size={30} /> IKR Accounts</Link>
        <NavLinks u={u} pending={pending} />
        <Who u={u} />
      </aside>
      <details className="mobilebar">
        <summary><span className="brandrow"><Logo size={24} /> IKR Accounts</span><span>☰ {pending > 0 && <span className="pill">{pending}</span>}</span></summary>
        <NavLinks u={u} pending={pending} />
        <div style={{ padding: '0 .75rem .75rem' }}><Who u={u} /></div>
      </details>
      <main className="main">{children}</main>
    </div>
  );
}
