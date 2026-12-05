'use client';
import { useActionState, useEffect, useMemo, useState } from 'react';
import type { EntryState } from '@/app/(app)/entries/actions';
import { useStateToast } from './toast';

type Opt = { id: number; name: string; [k: string]: any };
export type EntryLookups = {
  projects: Opt[]; clients: Opt[]; heads: Opt[]; partners: Opt[]; accounts: Opt[];
  shares: { project_id: number; partner_id: number; sales_pct: number; cost_pct: number }[];
  rates: Record<string, number>; methods: string[];
};
export type EntryValues = Partial<{
  type: string; project_id: number | null; txn_date: string; particular: string | null; client_id: number | null; head_id: number | null;
  currency: string; foreign_amount: number | null; exchange_rate: number | null; amount: number | null; paid_by: string | null;
  partner_id: number | null; method: string | null; account_id: number | null; to_account_id: number | null; comments: string | null;
  shares: { partner_id: number; share_pct: number }[];
}>;

const TYPES: [string, string][] = [
  ['sale', 'Sale'], ['receipt', 'Receipt'], ['purchase', 'Purchase'], ['expense', 'Expense'], ['undistributed', 'Undistributed Exp'],
  ['withdrawal', 'Withdrawal'], ['capital', 'Capital Invested'], ['transfer', 'Bank/Cash Transfer'],
];

const r2 = (n: number) => Math.sign(n) * Math.round(Math.abs(n) * 100 + 1e-9) / 100;
const fmt = (n: number) => r2(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function EntryForm({ lk, initial, action, submitLabel, today, maxMb = 10, autoApprove = false }: {
  lk: EntryLookups; initial: EntryValues; action: (s: EntryState, fd: FormData) => Promise<EntryState>; submitLabel: string; today: string; maxMb?: number; autoApprove?: boolean;
}) {
  const [state, formAction, busy] = useActionState(action, undefined);
  useStateToast(state);
  const [requestKey, setRequestKey] = useState('');
  // made in the browser after hydration (a server-made value would differ from the client's)
  useEffect(() => { setRequestKey(crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`); }, []);
  const [type, setType] = useState(initial.type || 'purchase');
  const [projectId, setProjectId] = useState<string>(initial.project_id ? String(initial.project_id) : '');
  // a form opened from a project page starts with that project's client
  const [clientId, setClientId] = useState<string>(() => {
    if (initial.client_id) return String(initial.client_id);
    const p = initial.project_id ? lk.projects.find((x) => x.id === initial.project_id) : null;
    return p?.client_id ? String(p.client_id) : '';
  });
  const [currency, setCurrency] = useState(initial.currency || 'AED');
  const [foreign, setForeign] = useState(initial.foreign_amount != null ? String(initial.foreign_amount) : '');
  const [rate, setRate] = useState(initial.exchange_rate != null ? String(initial.exchange_rate) : '');
  const [amount, setAmount] = useState(initial.amount != null ? String(initial.amount) : '');
  const [paidBy, setPaidBy] = useState(initial.paid_by || 'partner');
  const [shares, setShares] = useState<Record<number, string>>(() => {
    const m: Record<number, string> = {};
    for (const s of initial.shares || []) m[s.partner_id] = String(s.share_pct);
    if (!initial.shares?.length && initial.project_id) {
      for (const s of lk.shares.filter((x) => x.project_id === initial.project_id)) m[s.partner_id] = String(initial.type === 'sale' ? s.sales_pct : s.cost_pct);
    }
    return m;
  });
  const [sharesTouched, setSharesTouched] = useState(!!initial.shares?.length);
  // Equal split (the default) or Custom %: the % boxes show only for Custom. A form that starts with an unequal
  // split (an existing entry, or a project whose default split is not equal) starts on Custom with those numbers.
  const isEqual = (m: Record<number, string>) => {
    const v = lk.partners.map((p) => Number(m[p.id]) || 0);
    return v.every((x) => Math.abs(x - v[0]) < 0.01);
  };
  const [splitMode, setSplitMode] = useState<'equal' | 'custom'>(() => (Object.keys(shares).length && !isEqual(shares) ? 'custom' : 'equal'));

  const needsProject = ['sale', 'receipt', 'purchase', 'expense', 'undistributed'].includes(type);
  const isCost = ['purchase', 'expense', 'undistributed'].includes(type);
  const hasSplit = ['sale', 'purchase', 'expense'].includes(type);

  const defaultShares = (pid: string, t: string) => {
    const m: Record<number, string> = {};
    for (const s of lk.shares.filter((x) => String(x.project_id) === pid)) m[s.partner_id] = String(t === 'sale' ? s.sales_pct : s.cost_pct);
    return m;
  };
  const onProject = (pid: string) => {
    setProjectId(pid);
    const p = lk.projects.find((x) => String(x.id) === pid);
    if (p?.client_id) setClientId(String(p.client_id));
    if (!sharesTouched) { const d = defaultShares(pid, type); setShares(d); setSplitMode(Object.keys(d).length && !isEqual(d) ? 'custom' : 'equal'); }
  };
  const onType = (t: string) => {
    setType(t);
    if (!sharesTouched && projectId) { const d = defaultShares(projectId, t); setShares(d); setSplitMode(Object.keys(d).length && !isEqual(d) ? 'custom' : 'equal'); }
  };
  const onCurrency = (c: string) => {
    setCurrency(c);
    if (c !== 'AED') setRate(String(lk.rates[c] ?? ''));
  };
  const aed = useMemo(() => {
    if (currency === 'AED') return Number(amount) || 0;
    return r2((Number(foreign) || 0) * (Number(rate) || 0));
  }, [currency, amount, foreign, rate]);
  const equalShares = useMemo(() => {
    const n = lk.partners.length || 1;
    const each = Math.floor(1000000 / n) / 10000;
    return Object.fromEntries(lk.partners.map((p, k) => [p.id, String(k === n - 1 ? Math.round((100 - each * (n - 1)) * 10000) / 10000 : each)]));
  }, [lk.partners]);
  const onSplitMode = (m: 'equal' | 'custom') => {
    setSplitMode(m);
    // Custom starts from the project's default split, or 50/50 when that is empty
    if (m === 'custom' && !Object.values(shares).some((v) => Number(v))) setShares(equalShares);
  };
  const splitTotal = lk.partners.reduce((s, p) => s + (Number(shares[p.id]) || 0), 0);

  // Quick form: the fields most entries need are always shown; currency, method, a custom split, comments and
  // attachments sit under "More details", which opens by itself when one of them is in use
  const [moreOpen, setMoreOpen] = useState(() => !!(initial.comments || initial.method || (initial.currency && initial.currency !== 'AED')));
  const showMore = moreOpen || currency !== 'AED' || splitMode === 'custom';

  const heads = lk.heads.filter((h) => h.active !== false && (type === 'sale' ? h.category === 'sale' : h.category === 'cost'));
  const activeAccounts = lk.accounts.filter((a) => a.active !== false);

  return (
    <form action={formAction} className="card" encType="multipart/form-data">
      {/* one key per form: the server creates at most one entry for it, however often it is submitted */}
      <input type="hidden" name="request_key" value={requestKey} />
      {state?.error && <div className="alert err" role="alert">{state.error}</div>}
      <div className="row">
        <div className="field">
          <label htmlFor="type">Transaction type</label>
          <select id="type" name="type" value={type} onChange={(e) => onType(e.target.value)}>
            {TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="txn_date">Date</label>
          <input id="txn_date" name="txn_date" type="date" defaultValue={initial.txn_date || today} required />
        </div>
        {type !== 'transfer' && (
          <div className="field">
            <label htmlFor="project_id">Project {needsProject ? '' : '(optional)'}</label>
            <select id="project_id" name="project_id" value={projectId} onChange={(e) => onProject(e.target.value)} required={needsProject}>
              <option value="">{needsProject ? 'Choose…' : '— Company level —'}</option>
              {lk.projects.map((p) => <option key={p.id} value={p.id}>{p.name}{p.status === 'closed' ? ' (closed)' : ''}</option>)}
            </select>
          </div>
        )}
      </div>

      <div className="field">
        <label htmlFor="particular">Particular</label>
        <input id="particular" name="particular" defaultValue={initial.particular || ''} placeholder="What is this entry for?" />
      </div>

      <div className="row">
        {(type === 'sale' || type === 'receipt') && (
          <div className="field">
            <label htmlFor="client_id">{type === 'sale' ? 'Customer' : 'Received from (client)'}</label>
            <select id="client_id" name="client_id" value={clientId} onChange={(e) => setClientId(e.target.value)} required>
              <option value="">Choose…</option>
              {lk.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
        )}
        {(type === 'sale' || isCost) && (
          <div className="field">
            <label htmlFor="head_id">Head</label>
            <select id="head_id" name="head_id" defaultValue={initial.head_id ? String(initial.head_id) : ''} required={type !== 'sale'}>
              <option value="">Choose…</option>
              {heads.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
            </select>
          </div>
        )}
      </div>

      {isCost && (
        <fieldset className="card" style={{ background: '#fafafa' }}>
          <legend><strong>Paid by</strong></legend>
          {type !== 'undistributed' ? (
            <div className="inline-form" style={{ marginBottom: '.7rem' }}>
              <label className="check choice"><input type="radio" name="paid_by" value="partner" checked={paidBy === 'partner'} onChange={() => setPaidBy('partner')} /> A partner (personal card / cash)</label>
              <label className="check choice"><input type="radio" name="paid_by" value="company" checked={paidBy === 'company'} onChange={() => setPaidBy('company')} /> The company (bank / cash account)</label>
            </div>
          ) : <input type="hidden" name="paid_by" value="partner" />}
          <div className="row">
            {(paidBy === 'partner' || type === 'undistributed') ? (
              <div className="field">
                <label htmlFor="partner_id">Partner who paid</label>
                <select id="partner_id" name="partner_id" defaultValue={initial.partner_id ? String(initial.partner_id) : ''} required>
                  <option value="">Choose…</option>
                  {lk.partners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
            ) : (
              <div className="field">
                <label htmlFor="account_id">Company account</label>
                <select id="account_id" name="account_id" defaultValue={initial.account_id ? String(initial.account_id) : ''} required>
                  <option value="">Choose…</option>
                  {activeAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </div>
            )}
          </div>
          {type === 'undistributed' && <p className="hint">Undistributed expenses are kept out of the partner settlement until they are moved into Purchase or Expense.</p>}
        </fieldset>
      )}

      {(type === 'withdrawal' || type === 'capital') && (
        <div className="row">
          <div className="field">
            <label htmlFor="partner_id">{type === 'withdrawal' ? 'Paid to partner' : 'Invested by partner'}</label>
            <select id="partner_id" name="partner_id" defaultValue={initial.partner_id ? String(initial.partner_id) : ''} required>
              <option value="">Choose…</option>
              {lk.partners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="account_id">{type === 'withdrawal' ? 'Paid from account' : 'Paid into account'}</label>
            <select id="account_id" name="account_id" defaultValue={initial.account_id ? String(initial.account_id) : ''} required>
              <option value="">Choose…</option>
              {activeAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
        </div>
      )}
      {type === 'receipt' && (
        <div className="field">
          <label htmlFor="account_id">Received into account</label>
          <select id="account_id" name="account_id" defaultValue={initial.account_id ? String(initial.account_id) : ''} required>
            <option value="">Choose…</option>
            {activeAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </div>
      )}
      {type === 'transfer' && (
        <div className="row">
          <div className="field">
            <label htmlFor="account_id">From account</label>
            <select id="account_id" name="account_id" defaultValue={initial.account_id ? String(initial.account_id) : ''} required>
              <option value="">Choose…</option>
              {activeAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="to_account_id">To account</label>
            <select id="to_account_id" name="to_account_id" defaultValue={initial.to_account_id ? String(initial.to_account_id) : ''} required>
              <option value="">Choose…</option>
              {activeAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
        </div>
      )}

      <div className="row">
        {currency === 'AED' ? (
          <div className="field">
            <label htmlFor="amount">Amount (AED)</label>
            <input id="amount" name="amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required />
          </div>
        ) : (
          <div className="field">
            <label>Amount (AED)</label>
            <input value={fmt(aed)} readOnly tabIndex={-1} />
            <div className="hint">{foreign || 0} {currency} × {rate || 0}, see More details</div>
          </div>
        )}
        {hasSplit && (
          <div className="field">
            <label>Split between partners</label>
            <div className="splitsum">
              {splitMode === 'equal' ? `Equal: ${lk.partners.map((p) => `${p.short_name || p.name} ${Number(equalShares[p.id])}%`).join(', ')}` : `Custom: ${lk.partners.map((p) => `${p.short_name || p.name} ${Number(shares[p.id]) || 0}%`).join(', ')}`}
              {' '}<button type="button" className="linkbtn" onClick={() => { setMoreOpen(true); onSplitMode(splitMode === 'equal' ? 'custom' : 'equal'); }}>{splitMode === 'equal' ? 'Change' : 'Use equal'}</button>
            </div>
          </div>
        )}
      </div>

      <details className="more" open={showMore} onToggle={(e) => setMoreOpen((e.target as HTMLDetailsElement).open)}>
        <summary>More details <span className="muted small">currency, payment method, split, comments, attachments</span></summary>
      <div className="row">
        <div className="field">
          <label htmlFor="currency">Currency</label>
          <select id="currency" name="currency" value={currency} onChange={(e) => onCurrency(e.target.value)}>
            {Object.keys(lk.rates).map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        {currency !== 'AED' && (
          <>
            <div className="field">
              <label htmlFor="foreign_amount">Amount in {currency}</label>
              <input id="foreign_amount" name="foreign_amount" inputMode="decimal" value={foreign} onChange={(e) => setForeign(e.target.value)} required />
            </div>
            <div className="field">
              <label htmlFor="exchange_rate">Rate (1 {currency} = ? AED)</label>
              <input id="exchange_rate" name="exchange_rate" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} required />
            </div>
          </>
        )}
        {(isCost || type === 'withdrawal' || type === 'capital') && (
          <div className="field">
            <label htmlFor="method">Payment method</label>
            <input id="method" name="method" list="methods" defaultValue={initial.method || ''} placeholder="Enbd CC, Mashreq CC, RAK, Transfer…" />
            <datalist id="methods">{lk.methods.map((m) => <option key={m} value={m} />)}</datalist>
          </div>
        )}
      </div>

      {hasSplit && (
        <fieldset className="card" style={{ background: '#fafafa' }}>
          <legend><strong>{type === 'sale' ? 'Sales split (earnings)' : 'Cost split'}</strong></legend>
          <div className="inline-form" role="radiogroup" aria-label="How to split between partners" style={{ marginBottom: '.7rem' }}>
            <label className="check choice"><input type="radio" name="split_mode" value="equal" checked={splitMode === 'equal'} onChange={() => onSplitMode('equal')} /> Equal</label>
            <label className="check choice"><input type="radio" name="split_mode" value="custom" checked={splitMode === 'custom'} onChange={() => onSplitMode('custom')} /> Custom %</label>
          </div>
          {splitMode === 'equal' ? (
            <>
              {lk.partners.map((p) => <input key={p.id} type="hidden" name={`share_${p.id}`} value={equalShares[p.id]} />)}
              <div className="hint">{lk.partners.map((p) => `${p.name} ${Number(equalShares[p.id])}% = AED ${fmt((aed * Number(equalShares[p.id])) / 100)}`).join(' · ')}</div>
            </>
          ) : (
            <>
              <div className="row">
                {lk.partners.map((p) => (
                  <div className="field" key={p.id}>
                    <label htmlFor={`share_${p.id}`}>{p.name} %</label>
                    <input id={`share_${p.id}`} name={`share_${p.id}`} inputMode="decimal" value={shares[p.id] ?? ''} required
                      onChange={(e) => { setSharesTouched(true); setShares({ ...shares, [p.id]: e.target.value }); }} />
                    <div className="hint">= AED {fmt((aed * (Number(shares[p.id]) || 0)) / 100)}</div>
                  </div>
                ))}
              </div>
              <div className={Math.abs(splitTotal - 100) > 0.0001 ? 'alert err small' : 'hint'}>Total {splitTotal}% {Math.abs(splitTotal - 100) > 0.0001 ? '— must be 100%' : ''}</div>
            </>
          )}
        </fieldset>
      )}

      <div className="field">
        <label htmlFor="comments">Comments</label>
        <textarea id="comments" name="comments" defaultValue={initial.comments || ''} placeholder="Cheque no., invoice no., notes" />
      </div>
      <div className="field">
        <label htmlFor="files">Attach receipt / invoice (PDF or image, max {maxMb} MB each)</label>
        <input id="files" name="files" type="file" multiple accept="application/pdf,image/*" />
      </div>
      </details>
      <div className="actions">
        <button disabled={busy} data-busy-text={type === 'transfer' ? 'Processing transfer…' : 'Saving…'}>{busy ? 'Saving…' : submitLabel}</button>
        <span className="muted small">{autoApprove ? 'You are an admin: your entries are approved as soon as you save them.' : 'Saved entries are PENDING until a checker approves them.'}</span>
      </div>
    </form>
  );
}
