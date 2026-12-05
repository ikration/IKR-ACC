'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { logoutAction } from '@/app/(auth)/actions';
import { Icon } from './Icon';

export type NavFlags = { admin: boolean; maker: boolean; checker: boolean; company: boolean; name: string; roles: string[] };

type Item = { href: string; label: string; icon: string; show: boolean; match?: string[]; badge?: number; more?: boolean };

export function navItems(f: NavFlags, pending: number): Item[] {
  return [
    { href: '/', label: 'Dashboard', icon: 'dashboard', show: true },
    { href: '/entries', label: 'Transactions', icon: 'txn', show: true },
    { href: '/clients', label: 'Clients', icon: 'clients', show: true, more: true },
    { href: '/projects', label: 'Projects', icon: 'projects', show: true },
    { href: '/shared', label: 'Shared Costs', icon: 'shared', show: true, more: true },
    { href: '/trading', label: 'Trading', icon: 'trading', show: true, more: true },
    { href: '/accounts', label: 'Bank & Cash', icon: 'bank', show: f.company },
    { href: '/partners', label: 'Partner Accounts', icon: 'partners', show: f.company },
    { href: '/approvals', label: 'Approvals', icon: 'approvals', show: f.checker || f.maker, badge: pending },
    { href: '/reports', label: 'Reports', icon: 'reports', show: true },
    { href: '/recurring', label: 'Recurring Entries', icon: 'recurring', show: f.admin || f.maker, more: true },
    { href: '/import', label: 'Import / Export', icon: 'importexport', show: f.company, more: true },
    { href: '/admin/users', label: 'Users & Roles', icon: 'users', show: f.admin, more: true },
    { href: '/settings', label: 'Settings', icon: 'settings', show: f.admin, match: ['/settings', '/admin/setup', '/admin/audit', '/admin/performance'], more: true },
    { href: '/assistant', label: 'AI Assistant', icon: 'assistant', show: true, more: true },
  ];
}

export function NavLinks({ f, pending }: { f: NavFlags; pending: number }) {
  const path = usePathname() || '/';
  // prefetch a section only when the pointer or focus reaches its link: prefetching all 13 on every page view
  // would start 13 server renders (each reading the session and the pending count) that nobody asked for
  const [hot, setHot] = useState<Set<string>>(() => new Set());
  const warm = (h: string) => setHot((s) => (s.has(h) ? s : new Set(s).add(h)));
  const on = (i: Item) => (i.match ?? [i.href]).some((m) => (m === '/' ? path === '/' : path === m || path.startsWith(m + '/')));
  const items = navItems(f, pending).filter((i) => i.show);
  const main = items.filter((i) => !i.more), more = items.filter((i) => i.more);
  const link = (i: Item) => (
    <Link key={i.href} href={i.href} className={on(i) ? 'on' : ''} aria-current={on(i) ? 'page' : undefined}
      prefetch={hot.has(i.href) ? null : false} onMouseEnter={() => warm(i.href)} onFocus={() => warm(i.href)} onTouchStart={() => warm(i.href)}>
      <span className="lbl"><Icon name={i.icon} /> {i.label}</span>
      {!!i.badge && <span className="pill">{i.badge}</span>}
    </Link>
  );
  return (
    <nav>
      {main.map(link)}
      {/* less frequent sections fold away; the group opens by itself when one of them is the current page */}
      {more.length > 0 && (
        <details className="navmore" open={more.some(on) || undefined}>
          <summary>More</summary>
          {more.map(link)}
        </details>
      )}
    </nav>
  );
}

export function Who({ f }: { f: NavFlags }) {
  const initials = f.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');
  return (
    <div className="who">
      <Link href="/profile" className="avatarrow"><span className="avatar">{initials || '?'}</span><span><strong>{f.name}</strong><span className="muted small">{f.roles.join(', ')}</span></span></Link>
      <form action={logoutAction}><button className="linkbtn">Sign out</button></form>
    </div>
  );
}
