'use client';
import { useActionState, useEffect, useMemo, useState } from 'react';
import type { EntryState } from '@/app/(app)/entries/actions';
import type { EntryLookups } from './EntryForm';
import { useStateToast } from './toast';
import { splitAmount, type SplitMethod } from '@/lib/split';

const r2 = (n: number) => Math.sign(n) * Math.round(Math.abs(n) * 100 + 1e-9) / 100;
const fmt = (n: number) => r2(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** One bill (e.g. a cloud server used by 3 projects) split across projects: equally, by % or by fixed amounts. */
export function SharedCostForm({ lk, action, today, maxMb = 10, initialProjects = [], autoApprove = false }: {
  lk: EntryLookups; action: (s: EntryState, fd: FormData) => Promise<EntryState>; today: string; maxMb?: number; autoApprove?: boolean; initialProjects?: number[];
}) {
  const [state, formAction, busy] = useActionState(action, undefined);
  useStateToast(state);
  const [requestKey, setRequestKey] = useState('');
  useEffect(() => { setRequestKey(crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`); }, []);
  const [type, setType] = useState('expense');
  const [currency, setCurrency] = useState('USD' in lk.rates ? 'USD' : 'AED');
  const [amount, setAmount] = useState('');
  const [rate, setRate] = useState(String(lk.rates['USD'] ?? ''));
  const [paidBy, setPaidBy] = useState('company');
  const [method, setMethod] = useState<SplitMethod>('equal');
  const [picked, setPicked] = useState<number[]>(initialProjects);
  const [values, setValues] = useState<Record<number, string>>({});

  const projects = lk.projects.filter((p) => p.status !== 'closed');
  const foreign = currency !== 'AED';
  const total = Number(amount) || 0;
  const fx = foreign ? Number(rate) || 0 : 1;
  const split = useMemo(() => splitAmount(total, method, picked.map((id) => Number(values[id]) || 0)), [total, method, picked, values]);
  const parts = 'parts' in split ? split.parts : null;

  const toggle = (id: number) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const onCurrency = (c: string) => { setCurrency(c); if (c !== 'AED') setRate(String(lk.rates[c] ?? '')); };
  const evenPct = () => {
    const n = picked.length;
    if (!n) return;
    const each = Math.floor(10000 / n) / 100;
    setValues(Object.fromEntries(picked.map((id, k) => [id, String(k === n - 1 ? r2(100 - each * (n - 1)) : each)])));
  };
  const heads = lk.heads.filter((h) => h.active !== false && h.category === 'cost');
  const accounts = lk.accounts.filter((a) => a.active !== false);

  return (
    <form action={formAction} className="card" encType="multipart/form-data">
      <input type="hidden" name="request_key" value={requestKey} />
      {state?.error && <div className="alert err" role="alert">{state.error}</div>}

      <h3 style={{ marginTop: 0 }}>1. The bill</h3>
      <div className="row">
        <div className="field">
          <label htmlFor="type">Cost type</label>
          <select id="type" name="type" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="expense">Expense</option><option value="purchase">Purchase Cost (direct project cost)</option>
          </select>
        </div>
        <div className="field"><label htmlFor="txn_date">Date</label><input id="txn_date" name="txn_date" type="date" defaultValue={today} required /></div>
        <div className="field">
          <label htmlFor="head_id">Head</label>
          <select id="head_id" name="head_id" required defaultValue="">
            <option value="">Choose…</option>
            {heads.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
          </select>
        </div>
      </div>
      <div className="field"><label htmlFor="particular">Particular / vendor</label><input id="particular" name="particular" placeholder="e.g. Contabo cloud server, December" required /></div>
      <div className="row">
        <div className="field">
          <label htmlFor="currency">Currency</label>
          <select id="currency" name="currency" value={currency} onChange={(e) => onCurrency(e.target.value)}>
            {Object.keys(lk.rates).map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="amt">Bill total ({currency})</label>
          <input id="amt" name={foreign ? 'foreign_amount' : 'amount'} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required />
        </div>
        {foreign && <div className="field"><label htmlFor="exchange_rate">Rate (1 {currency} = ? AED)</label><input id="exchange_rate" name="exchange_rate" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} required /></div>}
        {foreign && <div className="field"><label>Total (AED)</label><input value={fmt(total * fx)} readOnly tabIndex={-1} /></div>}
      </div>

      <fieldset className="card" style={{ background: '#fafafa' }}>
        <legend><strong>Paid by</strong></legend>
        <div className="inline-form" style={{ marginBottom: '.7rem' }}>
          <label className="check choice"><input type="radio" name="paid_by" value="company" checked={paidBy === 'company'} onChange={() => setPaidBy('company')} /> The company (bank / cash account)</label>
          <label className="check choice"><input type="radio" name="paid_by" value="partner" checked={paidBy === 'partner'} onChange={() => setPaidBy('partner')} /> A partner (personal card / cash)</label>
        </div>
        <div className="row">
          {paidBy === 'partner' ? (
            <div className="field"><label htmlFor="partner_id">Partner who paid</label>
              <select id="partner_id" name="partner_id" required defaultValue=""><option value="">Choose…</option>{lk.partners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
          ) : (
            <div className="field"><label htmlFor="account_id">Company account</label>
              <select id="account_id" name="account_id" required defaultValue=""><option value="">Choose…</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
          )}
          <div className="field"><label htmlFor="method">Method</label><input id="method" name="method" list="methods" placeholder="Card, transfer…" /><datalist id="methods">{lk.methods.map((m) => <option key={m} value={m} />)}</datalist></div>
        </div>
      </fieldset>

      <h3>2. Projects that share it</h3>
      <div className="segtabs" role="radiogroup" aria-label="How to split">
        {([['equal', 'Equal split'], ['percent', 'By %'], ['amount', 'Fixed amounts']] as [SplitMethod, string][]).map(([k, l]) => (
          <label key={k} className="check choice"><input type="radio" name="split_method" value={k} checked={method === k} onChange={() => { setMethod(k); if (k === 'percent') evenPct(); }} /> {l}</label>
        ))}
      </div>
      <div className="tablewrap"><table className="lines">
        <thead><tr><th style={{ width: 40 }} /><th>Project</th><th>Client</th>{method !== 'equal' && <th className="num" style={{ width: 150 }}>{method === 'percent' ? 'Share %' : `Amount (${currency})`}</th>}<th className="num">Share ({currency})</th>{foreign && <th className="num">Share (AED)</th>}</tr></thead>
        <tbody>{projects.map((p) => {
          const k = picked.indexOf(p.id);
          const on = k >= 0;
          return (
            <tr key={p.id} className={on ? '' : 'muted'}>
              <td><input type="checkbox" name="project" value={p.id} checked={on} onChange={() => toggle(p.id)} aria-label={`Share with ${p.name}`} /></td>
              <td><strong>{p.name}</strong> {p.segment === 'trading' && <span className="badge b-muted">Trading</span>}</td>
              <td>{lk.clients.find((c) => c.id === p.client_id)?.name ?? '—'}</td>
              {method !== 'equal' && <td className="num">{on && <input name={`value_${p.id}`} inputMode="decimal" value={values[p.id] ?? ''} onChange={(e) => setValues({ ...values, [p.id]: e.target.value })} required />}</td>}
              <td className="num">{on && parts ? fmt(parts[k]) : ''}</td>
              {foreign && <td className="num">{on && parts ? fmt(parts[k] * fx) : ''}</td>}
            </tr>
          );
        })}</tbody>
      </table></div>
      {picked.length > 0 && !parts && 'error' in split && total > 0 && <div className="alert warn small">{split.error}</div>}
      {parts && <p className="hint">{picked.length} projects · each share becomes its own pending {type === 'purchase' ? 'Purchase Cost' : 'Expense'} entry in that project, split between partners by the project&apos;s cost split.</p>}

      <h3>3. Notes and bill</h3>
      <div className="field"><label htmlFor="comments">Comments</label><textarea id="comments" name="comments" placeholder="Invoice no., period, notes" /></div>
      <div className="field"><label htmlFor="files">Attach the bill (PDF or image, max {maxMb} MB each)</label><input id="files" name="files" type="file" multiple accept="application/pdf,image/*" /></div>
      <div className="actions">
        <button disabled={busy || !parts} data-busy-text="Saving…">{busy ? 'Saving…' : 'Save shared cost'}</button>
        <span className="muted small">{autoApprove ? 'You are an admin: the entries are approved as soon as you save.' : 'Saved as PENDING entries until a checker approves them.'}</span>
      </div>
    </form>
  );
}
