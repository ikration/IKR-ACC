'use client';
import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { Icon } from './Icon';
import { ENTRY_TYPES, GUIDED_ENTRIES } from '@/lib/entrytypes';


/** The "+ Add Entry" button: one click opens the list of the 8 entry types, the next opens the form for that type. */
export function AddEntryMenu({ query = '', types, label = 'Add Entry', align = 'right' }: { query?: string; types?: string[]; label?: string; align?: 'left' | 'right' }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: Event) => { if (ref.current?.open && !ref.current.contains(e.target as Node)) ref.current.open = false; };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && ref.current) ref.current.open = false; };
    document.addEventListener('click', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('click', close); document.removeEventListener('keydown', esc); };
  }, []);
  const list = types ? ENTRY_TYPES.filter((t) => types.includes(t[0])) : ENTRY_TYPES;
  return (
    <details className={`addmenu ${align}`} ref={ref}>
      <summary className="btn addbtn"><Icon name="plus" size={16} /> {label}</summary>
      <div className="addlist" role="menu">
        {list.map(([k, l, d]) => (
          <Link key={k} role="menuitem" href={`/entries/new?type=${k}${query ? `&${query}` : ''}`} onClick={() => { if (ref.current) ref.current.open = false; }}>
            <strong>{l}</strong><span>{d}</span>
          </Link>
        ))}
        {!types && <div className="addsep">Guided entries</div>}
        {!types && GUIDED_ENTRIES.map(([href, l, d]) => (
          <Link key={href} role="menuitem" href={href} onClick={() => { if (ref.current) ref.current.open = false; }}>
            <strong>{l}</strong><span>{d}</span>
          </Link>
        ))}
      </div>
    </details>
  );
}
