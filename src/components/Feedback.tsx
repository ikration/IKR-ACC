'use client';
/**
 * Global feedback for every click and request, mounted once in the root layout:
 *  - a thin progress bar at the top while any request (page load, action, API call) is running
 *  - any submit button is disabled at once and shows a spinner and "Saving…" / "Approving…", so it cannot be
 *    clicked twice (no change needed in each form; a button can set its own text with data-busy-text)
 *  - export links marked data-download are fetched in the background with the same busy state and a toast
 *  - toasts: green on success, red with the real message on failure (from ?ok= / ?err= after a server action,
 *    from toast.ok/err in client code, and for network errors), so nothing fails silently
 *  - "Still working…" with Retry when a request takes more than 10 seconds
 *  - requests slower than 1 second are reported to /api/perf (Admin → Performance)
 */
import { Suspense, useEffect, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { dismiss, subscribe, toast, type Toast } from './toast';

type Req = { id: number; start: number; kind: 'page' | 'action' | 'api'; name: string; label?: string };

const SLOW_MS = 1000;
const STILL_WORKING_MS = 10_000;

const inflight = new Map<number, Req>();
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((f) => f());
let seq = 0;
let lastLabel = '';
let lastStart = -1e9;

function header(init: RequestInit | undefined, input: RequestInfo | URL, name: string): string | null {
  const h = init?.headers ?? (input instanceof Request ? input.headers : undefined);
  if (!h) return null;
  if (h instanceof Headers) return h.get(name);
  if (Array.isArray(h)) return h.find(([k]) => k.toLowerCase() === name)?.[1] ?? null;
  const k = Object.keys(h).find((x) => x.toLowerCase() === name);
  return k ? (h as Record<string, string>)[k] : null;
}

function classify(input: RequestInfo | URL, init?: RequestInit): Omit<Req, 'id' | 'start'> | null {
  const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const url = new URL(raw, location.href);
  if (url.origin !== location.origin || url.pathname === '/api/perf') return null;
  if (header(init, input, 'next-router-prefetch')) return null; // background prefetch: not something the user waits for
  url.searchParams.delete('_rsc');
  const name = url.pathname + (url.search ? url.search : '');
  if (header(init, input, 'next-action')) return { kind: 'action', name: location.pathname, label: lastLabel || undefined };
  if (header(init, input, 'rsc')) return { kind: 'page', name };
  return { kind: 'api', name };
}

function report(r: Req, ms: number) {
  try {
    const body = JSON.stringify({ kind: r.kind, name: r.name, ms: Math.round(ms), label: r.label });
    if (!navigator.sendBeacon?.('/api/perf', new Blob([body], { type: 'application/json' }))) {
      void fetch('/api/perf', { method: 'POST', body, keepalive: true, headers: { 'content-type': 'application/json' } }).catch(() => {});
    }
  } catch { /* reporting must never break the page */ }
}

/** Messages already shown from an action's redirect header, so the ?ok/?err on the next page is not shown twice. */
const announced = new Map<string, number>();
const seen = (kind: string, msg: string) => { const t = announced.get(kind + msg); return t != null && Date.now() - t < 10_000; };
function announceRedirect(h: string | null) {
  if (!h) return;
  try {
    const u = new URL(h.split(';')[0], location.origin);
    const ok = u.searchParams.get('ok'), err = u.searchParams.get('err');
    if (ok && !seen('ok', ok)) { announced.set('ok' + ok, Date.now()); toast.ok(ok); }
    if (err && !seen('err', err)) { announced.set('err' + err, Date.now()); toast.err(err); }
  } catch { /* not a URL: the page will show the message */ }
}

function install() {
  const w = window as any;
  if (w.__ikrFetchPatched) return;
  w.__ikrFetchPatched = true;
  const orig = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const c = classify(input, init);
    if (!c) return orig(input, init);
    const r: Req = { id: ++seq, start: performance.now(), ...c };
    lastStart = r.start;
    if (busy.size) sawRequest = true;
    inflight.set(r.id, r);
    changed();
    const done = () => {
      if (!inflight.has(r.id)) return;
      const ms = performance.now() - r.start;
      inflight.delete(r.id);
      changed();
      if (ms > SLOW_MS) report(r, ms);
    };
    try {
      const res = await orig(input, init);
      if (!res.ok && r.kind === 'action') toast.err(`The server could not finish this (error ${res.status}). Please try again.`);
      // a finished server action that redirects says where to in a header: show its ?ok / ?err message now,
      // instead of after the next page has rendered (the server has already confirmed by this point)
      if (res.ok && r.kind === 'action') announceRedirect(res.headers.get('x-action-redirect'));
      // pages and actions stream: the request is only finished when the whole answer has arrived
      if (res.body && r.kind !== 'api') {
        const reader = res.clone().body!.getReader();
        void (async () => { try { while (!(await reader.read()).done); } catch { /* aborted */ } done(); })();
      } else done();
      return res;
    } catch (e: any) {
      done();
      if (e?.name !== 'AbortError') toast.err(`Network error: ${e?.message || 'the server did not answer'}. Check your connection and try again.`);
      throw e;
    }
  };
}

/* ---------- busy buttons ---------- */
const VERBS: [RegExp, string][] = [
  [/^sign ?in|^log ?in/i, 'Signing in…'], [/^verify/i, 'Verifying…'], [/^approve/i, 'Approving…'], [/^reject/i, 'Rejecting…'],
  [/^update/i, 'Updating…'], [/^(save|set )/i, 'Saving…'], [/^submit/i, 'Submitting…'], [/^send/i, 'Sending…'], [/^export|excel|pdf|download/i, 'Preparing export…'],
  [/^import|^commit/i, 'Importing…'], [/^read workbook/i, 'Reading workbook…'], [/^upload|preview/i, 'Uploading…'], [/^discard/i, 'Discarding…'],
  [/^delete|^remove/i, 'Deleting…'], [/^void/i, 'Voiding…'], [/^transfer/i, 'Processing transfer…'], [/reconcil/i, 'Reconciling…'], [/^unlock/i, 'Unlocking…'],
  [/^(create|add|\+)/i, 'Creating…'], [/^(apply|search|filter)/i, 'Loading…'], [/^run/i, 'Running…'], [/^ask/i, 'Thinking…'],
  [/^sign ?out|^log ?out/i, 'Signing out…'], [/^move/i, 'Moving…'], [/^(match|reconcile)/i, 'Saving…'],
];
const busyText = (el: HTMLElement) => {
  if (el.dataset.busyText) return el.dataset.busyText;
  const t = (el.textContent || '').trim();
  return VERBS.find(([re]) => re.test(t))?.[1] ?? 'Working…';
};
const busy = new Set<HTMLElement>();
let busySince = 0;
let sawRequest = false;

function setBusy(el: HTMLElement) {
  const cs = getComputedStyle(el);
  el.style.setProperty('--busy-fs', cs.fontSize);
  el.style.setProperty('--busy-ink', cs.color);
  el.dataset.busy = busyText(el);
  el.setAttribute('aria-busy', 'true');
  if (el instanceof HTMLButtonElement) el.disabled = true;
  busy.add(el);
  busySince = performance.now();
  // React may already have sent the request before this runs (it reads the form first)
  sawRequest = inflight.size > 0 || busySince - lastStart < 100;
  lastLabel = (el.textContent || '').trim().slice(0, 60);
}

function clearBusy() {
  for (const el of busy) {
    delete el.dataset.busy;
    el.removeAttribute('aria-busy');
    if (el instanceof HTMLButtonElement) el.disabled = false;
  }
  busy.clear();
  document.querySelectorAll('form[data-submitting]').forEach((f) => f.removeAttribute('data-submitting'));
  lastLabel = '';
}

function onSubmit(e: SubmitEvent) {
  const form = e.target as HTMLFormElement;
  if (form.dataset.feedback === 'off') return;
  if (form.dataset.submitting) { // second click while the first is running: ignore it
    e.preventDefault();
    e.stopImmediatePropagation();
    return;
  }
  const btn = (e.submitter as HTMLElement | null) ?? form.querySelector<HTMLElement>('button[type=submit], button:not([type])');
  form.dataset.submitting = '1';
  // after React and the browser have read the form (a disabled button would drop out of the form data)
  setTimeout(() => { if (btn) setBusy(btn); else busySince = performance.now(); }, 0);
}

async function onClick(e: MouseEvent) {
  const a = (e.target as HTMLElement).closest?.('a[data-download]') as HTMLAnchorElement | null;
  if (!a || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  if (a.dataset.busy) return;
  setBusy(a);
  try {
    const res = await fetch(a.href);
    if (!res.ok) throw new Error((await res.text()).slice(0, 300) || `error ${res.status}`);
    const blob = await res.blob();
    const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') || '')?.[1] || 'export';
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    toast.ok(`Exported ${name}`);
  } catch (err: any) {
    toast.err(`Export failed: ${err?.message || err}`);
  } finally {
    clearBusy();
  }
}

/* ---------- UI ---------- */
function useInflight() {
  const [, force] = useState(0);
  useEffect(() => {
    const f = () => force((x) => x + 1);
    listeners.add(f);
    return () => { listeners.delete(f); };
  }, []);
  return inflight;
}

function ProgressAndRetry() {
  const reqs = useInflight();
  const [now, setNow] = useState(0);
  const [dismissedAt, setDismissedAt] = useState(0);
  const active = reqs.size > 0;
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(performance.now()), 500);
    return () => clearInterval(t);
  }, [active]);
  // release busy buttons once their request has finished (the page has its answer)
  useEffect(() => {
    if (active || !busy.size) return;
    const t = setTimeout(() => { if (!inflight.size && (sawRequest || performance.now() - busySince > 2000)) clearBusy(); }, sawRequest ? 120 : 2000);
    return () => clearTimeout(t);
  });
  const oldest = Math.min(...[...reqs.values()].map((r) => r.start));
  const slow = active && now - oldest > STILL_WORKING_MS && oldest > dismissedAt;
  return (
    <>
      <div className={`topbar${active ? ' on' : ''}`} aria-hidden />
      {slow && (
        <div className="stillworking" role="status">
          <span className="spin" aria-hidden /> Still working… the server is taking longer than usual.
          <button type="button" className="small" onClick={() => location.reload()}>Retry</button>
          <button type="button" className="small secondary" onClick={() => setDismissedAt(performance.now())}>Keep waiting</button>
        </div>
      )}
    </>
  );
}

function Toasts() {
  const [list, setList] = useState<Toast[]>([]);
  useEffect(() => subscribe(setList), []);
  return (
    <div className="toasts">
      {list.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`} role={t.kind === 'err' ? 'alert' : 'status'}>
          <span className="ico" aria-hidden>{t.kind === 'err' ? '!' : t.kind === 'ok' ? '✓' : 'i'}</span>
          <span className="txt">{t.text}</span>
          <button type="button" aria-label="Close" onClick={() => dismiss(t.id)}>×</button>
        </div>
      ))}
    </div>
  );
}

/** Turns ?ok= / ?err= (set by server actions after they finish) into a toast, then removes them from the address bar. */
function UrlMessages() {
  const sp = useSearchParams();
  const path = usePathname();
  const ok = sp.get('ok'), err = sp.get('err');
  useEffect(() => {
    clearBusy();
    if (!ok && !err) return;
    if (ok && !seen('ok', ok)) toast.ok(ok);
    if (err && !seen('err', err)) toast.err(err);
    announced.clear();
    const u = new URL(location.href);
    u.searchParams.delete('ok');
    u.searchParams.delete('err');
    history.replaceState(history.state, '', u.pathname + u.search + u.hash);
  }, [ok, err, path]);
  return null;
}

export function Feedback() {
  useEffect(() => {
    install();
    window.addEventListener('submit', onSubmit, true);
    window.addEventListener('click', onClick, true);
    const onShow = (e: PageTransitionEvent) => { if (e.persisted) clearBusy(); }; // back button restores a page with busy buttons
    window.addEventListener('pageshow', onShow);
    return () => {
      window.removeEventListener('submit', onSubmit, true);
      window.removeEventListener('click', onClick, true);
      window.removeEventListener('pageshow', onShow);
    };
  }, []);
  return (
    <>
      <ProgressAndRetry />
      <Toasts />
      <Suspense fallback={null}><UrlMessages /></Suspense>
    </>
  );
}
