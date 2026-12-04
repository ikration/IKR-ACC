'use client';
import { useEffect } from 'react';
/** Tiny toast store: any client code can call toast.ok(...) / toast.err(...); <Feedback /> shows them. */
export type Toast = { id: number; kind: 'ok' | 'err' | 'info'; text: string };

let seq = 0;
let items: Toast[] = [];
const subs = new Set<(t: Toast[]) => void>();
const emit = () => subs.forEach((f) => f(items));

export function subscribe(f: (t: Toast[]) => void) {
  subs.add(f);
  f(items);
  return () => { subs.delete(f); };
}

export function dismiss(id: number) {
  items = items.filter((t) => t.id !== id);
  emit();
}

function push(kind: Toast['kind'], text: string) {
  // the same message twice in a row (e.g. a double render) shows once
  if (items.some((t) => t.kind === kind && t.text === text)) return;
  const t = { id: ++seq, kind, text };
  items = [...items.slice(-3), t];
  emit();
  // errors stay longer, so they can be read
  setTimeout(() => dismiss(t.id), kind === 'err' ? 9000 : 4000);
}

export const toast = {
  ok: (text: string) => push('ok', text),
  err: (text: string) => push('err', text),
  info: (text: string) => push('info', text),
};

/** Shows a toast whenever a form's action state carries a new error or success message. */
export function useStateToast(s: { error?: string; ok?: string } | undefined | null) {
  useEffect(() => {
    if (s?.error) toast.err(s.error);
    else if (s?.ok) toast.ok(s.ok);
  }, [s]);
}
