'use client';
import Form from 'next/form';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';

/**
 * Filter form that navigates without a full page reload (the table shows skeleton rows while the server filters),
 * and searches as you type, 300 ms after the last key.
 */
export function FilterForm({ action, children }: { action?: string; children: React.ReactNode }) {
  const path = usePathname();
  const ref = useRef<HTMLFormElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const onInput = (e: React.FormEvent<HTMLFormElement>) => {
    const el = e.target as HTMLInputElement;
    if (el.name !== 'text') return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => ref.current?.requestSubmit(), 300);
  };
  return (
    <Form ref={ref} action={action || path} className="filters" onInput={onInput} data-feedback="off">
      {children}
    </Form>
  );
}
