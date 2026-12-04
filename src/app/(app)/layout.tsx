import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getUser } from '@/lib/auth';
import { pendingCount } from '@/lib/ledger';
import { canCheck, canMake, isAdmin } from '@/lib/perms';
import { NavLinks, Who, type NavFlags } from '@/components/Nav';
import { AddEntryMenu } from '@/components/AddEntryMenu';
import { Icon } from '@/components/Icon';
import { Logo } from '@/components/Logo';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const u = await getUser();
  if (!u) redirect('/login');
  const pending = await pendingCount(u);
  const f: NavFlags = { admin: isAdmin(u), maker: canMake(u), checker: canCheck(u), company: !u.restrictProjects, name: u.name, roles: u.roles };
  // makers can add entries; an admin without the Maker role gets the button too, and the form page offers to add the role
  const canAdd = f.maker || f.admin;
  return (
    <div className="shell">
      <aside className="side">
        <Link href="/" className="brand"><Logo size={30} /> <span>IKR <b>Accounts</b></span></Link>
        <NavLinks f={f} pending={pending} />
        <Who f={f} />
      </aside>
      <div className="content">
        <header className="apphead">
          <details className="mobilenav">
            <summary aria-label="Menu">☰ {pending > 0 && <span className="pill">{pending}</span>}</summary>
            <div className="mobilepanel"><NavLinks f={f} pending={pending} /><Who f={f} /></div>
          </details>
          <Link href="/" className="mobilebrand"><Logo size={24} /></Link>
          <form action="/entries" className="topsearch" role="search" data-feedback="off">
            <Icon name="search" size={16} />
            <input name="text" type="search" placeholder="Search transactions: text, client, project, #no, date" aria-label="Search transactions" autoComplete="off" />
          </form>
          {canAdd && <AddEntryMenu />}
          <Link href="/profile" className="topwho" title={u.email}><span className="avatar">{u.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('')}</span><span className="hide-sm">{u.name}</span></Link>
        </header>
        <main className="main">{children}</main>
      </div>
    </div>
  );
}
