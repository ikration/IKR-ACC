'use client';
import { useActionState, useEffect, useState } from 'react';
import type { EntryState } from '@/app/(app)/entries/actions';
import type { EntryLookups } from './EntryForm';
import { useStateToast } from './toast';

type ItemOpt = { id: number; name: string; unit: string; sale_price: number | null; avg_cost: number; available: number };
type Line = { key: number; item: string; qty: string; rate: string };

const r2 = (n: number) => Math.sign(n) * Math.round(Math.abs(n) * 100 + 1e-9) / 100;
const fmt = (n: number) => r2(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fq = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 4 });

/** Trading purchase (goods into stock) or trading sale (goods out of stock), with item lines. */
export function TradeForm({ kind, lk, items, tradingProjects, headId, action, today, maxMb = 10, autoApprove = false }: {
  kind: 'sale' | 'purchase'; lk: EntryLookups; items: ItemOpt[]; tradingProjects: { id: number; name: string; client_id: number | null }[];
  headId: number | null; action: (s: EntryState, fd: FormData) => Promise<EntryState>; today: string; maxMb?: number; autoApprove?: boolean;
}) {
  const [state, formAction, busy] = useActionState(action, undefined);
  useStateToast(state);
  const [requestKey, setRequestKey] = useState('');
  useEffect(() => { setRequestKey(crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`); }, []);
  const [currency, setCurrency] = useState('AED');
  const [rate, setRate] = useState('');
  const [paidBy, setPaidBy] = useState('company');
  const [lines, setLines] = useState<Line[]>([{ key: 1, item: '', qty: '', rate: '' }]);
  const sale = kind === 'sale';
  const fx = currency === 'AED' ? 1 : Number(rate) || 0;
  const total = lines.reduce((s, l) => s + r2((Number(l.qty) || 0) * (Number(l.rate) || 0)), 0);
  const cost = sale ? lines.reduce((s, l) => s + (Number(l.qty) || 0) * (items.find((i) => String(i.id) === l.item)?.avg_cost ?? 0), 0) : 0;

  const setLine = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const onItem = (key: number, id: string) => {
    const it = items.find((i) => String(i.id) === id);
    // a sale starts at the item's selling price; a purchase at its last average cost
    const def = it ? (sale ? it.sale_price : it.avg_cost || null) : null;
    setLine(key, { item: id, ...(def ? { rate: String(r2(fx > 0 ? def / fx : def)) } : {}) });
  };
  const onCurrency = (c: string) => { setCurrency(c); setRate(c === 'AED' ? '' : String(lk.rates[c] ?? '')); };
  const heads = lk.heads.filter((h) => h.active !== false && h.category === (sale ? 'sale' : 'cost'));
  const accounts = lk.accounts.filter((a) => a.active !== false);
  const one = tradingProjects.length === 1 ? tradingProjects[0] : null;

  return (
    <form action={formAction} className="card" encType="multipart/form-data">
      <input type="hidden" name="request_key" value={requestKey} />
      <input type="hidden" name="kind" value={kind} />
      {state?.error && <div className="alert err" role="alert">{state.error}</div>}
      <div className="row">
        <div className="field"><label htmlFor="txn_date">Date</label><input id="txn_date" name="txn_date" type="date" defaultValue={today} required /></div>
        <div className="field">
          <label htmlFor="project_id">Trading project</label>
          <select id="project_id" name="project_id" defaultValue={one ? String(one.id) : ''} required>
            {!one && <option value="">Choose…</option>}
            {tradingProjects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        {sale ? (
          <div className="field">
            <label htmlFor="client_id">Customer</label>
            <select id="client_id" name="client_id" required defaultValue="">
              <option value="">Choose…</option>
              {lk.clients.filter((c) => c.active !== false).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
        ) : null}
        <div className="field">
          <label htmlFor="head_id">Head</label>
          <select id="head_id" name="head_id" defaultValue={headId ? String(headId) : ''} required={!sale}>
            <option value="">{sale ? '(optional)' : 'Choose…'}</option>
            {heads.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
          </select>
        </div>
      </div>
      <div className="field">
        <label htmlFor="particular">{sale ? 'Invoice / particular' : 'Supplier and bill no.'}</label>
        <input id="particular" name="particular" placeholder={sale ? 'e.g. Invoice INV-104' : 'e.g. ABC Trading LLC, bill 5521'} required={!sale} />
      </div>
      <div className="row">
        <div className="field">
          <label htmlFor="currency">Currency</label>
          <select id="currency" name="currency" value={currency} onChange={(e) => onCurrency(e.target.value)}>
            {Object.keys(lk.rates).map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        {currency !== 'AED' && <div className="field"><label htmlFor="exchange_rate">Rate (1 {currency} = ? AED)</label><input id="exchange_rate" name="exchange_rate" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} required /></div>}
      </div>

      <h3>Items</h3>
      <div className="tablewrap"><table className="lines">
        <thead><tr><th>Item</th>{sale && <th className="num">In stock</th>}<th className="num" style={{ width: 120 }}>Qty</th><th className="num" style={{ width: 150 }}>Rate ({currency})</th><th className="num">Amount ({currency})</th><th style={{ width: 40 }} /></tr></thead>
        <tbody>{lines.map((l) => {
          const it = items.find((i) => String(i.id) === l.item);
          const over = sale && it && (Number(l.qty) || 0) > it.available + 1e-9;
          return (
            <tr key={l.key}>
              <td><select name="line_item" value={l.item} onChange={(e) => onItem(l.key, e.target.value)} required aria-label="Item">
                <option value="">Choose item…</option>
                {items.map((i) => <option key={i.id} value={i.id} disabled={lines.some((x) => x.key !== l.key && x.item === String(i.id))}>{i.name}{sale ? ` (${fq(i.available)} ${i.unit})` : ''}</option>)}
              </select></td>
              {sale && <td className={`num ${over ? 'neg' : ''}`}>{it ? `${fq(it.available)} ${it.unit}` : ''}</td>}
              <td className="num"><input name="line_qty" inputMode="decimal" value={l.qty} onChange={(e) => setLine(l.key, { qty: e.target.value })} required aria-label="Quantity" /></td>
              <td className="num"><input name="line_rate" inputMode="decimal" value={l.rate} onChange={(e) => setLine(l.key, { rate: e.target.value })} required aria-label="Rate" /></td>
              <td className="num">{fmt((Number(l.qty) || 0) * (Number(l.rate) || 0))}</td>
              <td>{lines.length > 1 && <button type="button" className="linkbtn" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} aria-label="Remove line">✕</button>}</td>
            </tr>
          );
        })}</tbody>
        <tfoot><tr><td colSpan={sale ? 4 : 3}><button type="button" className="secondary" onClick={() => setLines((ls) => [...ls, { key: Math.max(...ls.map((x) => x.key)) + 1, item: '', qty: '', rate: '' }])}>+ Add item line</button></td>
          <td className="num"><strong>{fmt(total)}</strong>{currency !== 'AED' && <div className="hint">= AED {fmt(total * fx)}</div>}</td><td /></tr></tfoot>
      </table></div>
      {!items.length && <div className="alert warn">No items yet. Create your items first under Trading → Items.</div>}
      {sale && total > 0 && <p className="hint">Estimated cost of these goods AED {fmt(cost)} · estimated gross profit AED {fmt(total * fx - cost)} (at today&apos;s average cost).</p>}

      {!sale && (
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
            <div className="field"><label htmlFor="method">Method</label><input id="method" name="method" list="methods" /><datalist id="methods">{lk.methods.map((m) => <option key={m} value={m} />)}</datalist></div>
          </div>
        </fieldset>
      )}
      {sale && <p className="hint">When the customer pays, record a normal <strong>Receipt</strong> in the same trading project.</p>}

      <div className="field"><label htmlFor="comments">Comments</label><textarea id="comments" name="comments" /></div>
      <div className="field"><label htmlFor="files">Attach {sale ? 'invoice' : 'supplier bill'} (PDF or image, max {maxMb} MB each)</label><input id="files" name="files" type="file" multiple accept="application/pdf,image/*" /></div>
      <div className="actions">
        <button disabled={busy || !items.length} data-busy-text="Saving…">{busy ? 'Saving…' : `Save ${sale ? 'sale' : 'purchase'} ${autoApprove ? 'and approve' : 'as pending'}`}</button>
        <span className="muted small">{autoApprove ? 'You are an admin: stock and profit change as soon as you save.' : 'Stock and profit change once a checker approves it.'}</span>
      </div>
    </form>
  );
}
