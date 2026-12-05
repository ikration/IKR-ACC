import { FilterForm } from '@/components/FilterForm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { q } from '@/lib/db';
import { accountLedgerPage } from '@/lib/ledger';
import { canSeeCompany } from '@/lib/perms';
import { fmtAmt, fmtDate, TYPE_LABELS } from '@/lib/format';
import { Flash, Money, PageHead, Pager } from '@/components/ui';
import { canAddEntry } from '@/lib/perms';
import { AddEntryMenu } from '@/components/AddEntryMenu';

import { date, int } from '@/components/Filters';
import { reconcileAction } from '../../entries/actions';
import { deleteBatchAction, manualMatchAction, uploadStatementAction } from '../actions';

export default async function AccountPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const u = await requireUser();
  if (!canSeeCompany(u)) notFound();
  const { id } = await params;
  if (!/^\d{1,9}$/.test(id)) notFound();
  const sp = await searchParams;
  const aid = Number(id);
  const tabIsLedger = sp.tab !== 'statement';
  const led = await accountLedgerPage(aid, { from: date(sp.from), to: date(sp.to), unreconciled: !!sp.unrec, page: tabIsLedger ? int(sp.page) ?? Number.MAX_SAFE_INTEGER : 1 }); // opens on the latest movements
  if (!led) notFound();
  const tab = sp.tab === 'statement' ? 'statement' : 'ledger';
  const canRec = u.roles.some((r) => r !== 'viewer');
  const lines = led.lines;
  const here = `/accounts/${aid}?${new URLSearchParams(Object.entries(sp).filter(([k]) => !['ok', 'err'].includes(k))).toString()}`;
  return (
    <>
      <PageHead title={`${led.account.name} ${led.account.kind === 'cash' ? 'cash book' : 'bank book'}`} sub={`Opening balance ${fmtAmt(led.account.opening_balance)} on ${fmtDate(led.account.opening_date)}`}>
        <Link className="btn secondary" href={`/reports/${led.account.kind === 'cash' ? 'cash-book' : 'bank-book'}?account=${aid}${sp.from ? `&from=${sp.from}` : ''}${sp.to ? `&to=${sp.to}` : ''}`}>Export…</Link>
        {canAddEntry(u) && <AddEntryMenu query={`account=${aid}&paid_by=company`} types={['receipt', 'purchase', 'expense', 'withdrawal', 'capital', 'transfer']} />}
      </PageHead>
      <Flash sp={sp} />
      <nav className="tabs">
        <Link href={`/accounts/${aid}`} className={tab === 'ledger' ? 'on' : ''}>Ledger</Link>
        <Link href={`/accounts/${aid}?tab=statement`} className={tab === 'statement' ? 'on' : ''}>Bank reconciliation</Link>
      </nav>
      {tab === 'ledger' ? (
        <>
          <FilterForm>
            <div className="field"><label>From</label><input type="date" name="from" defaultValue={sp.from} /></div>
            <div className="field"><label>To</label><input type="date" name="to" defaultValue={sp.to} /></div>
            <label className="check" style={{ alignSelf: 'center' }}><input type="checkbox" name="unrec" value="1" defaultChecked={!!sp.unrec} /> Unreconciled only</label>
            <button>Apply</button>
          </FilterForm>
          <div className="tablewrap sticky"><table>
            <thead><tr><th>Date</th><th>Type</th><th>Project</th><th className="wrap">Particular</th><th>Party</th><th className="num">In</th><th className="num">Out</th><th className="num">Balance</th><th>Reconciled</th></tr></thead>
            <tbody>
              {led.page === 1 && <tr><td colSpan={7}><strong>Opening balance</strong></td><td className="num"><Money v={led.opening} strong /></td><td /></tr>}
              {lines.map((l) => (
                <tr key={`${l.id}-${l.amt_in}`}>
                  <td>{fmtDate(l.txn_date)}</td><td>{TYPE_LABELS[l.type]}</td><td>{l.project ?? '—'}</td>
                  <td className="wrap"><Link prefetch={false} href={`/entries/${l.id}`}>{l.particular || '(no description)'}</Link>{l.comments && <div className="muted small">{l.comments}</div>}</td>
                  <td>{l.party}</td>
                  <td className="num">{l.amt_in ? fmtAmt(l.amt_in) : ''}</td><td className="num">{l.amt_out ? fmtAmt(l.amt_out) : ''}</td><td className="num"><Money v={l.balance} /></td>
                  <td>{canRec ? (
                    <form action={reconcileAction}><input type="hidden" name="id" value={l.id} /><input type="hidden" name="on" value={l.reconciled ? '0' : '1'} /><input type="hidden" name="back" value={here} />
                      <button className={`small ${l.reconciled ? '' : 'secondary'}`} title={l.reconciled ? 'Click to un-reconcile' : 'Mark reconciled'}>{l.reconciled ? '✓ Yes' : 'Mark'}</button></form>
                  ) : (l.reconciled ? '✓' : '')}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr><td colSpan={7}>Closing balance</td><td className="num"><Money v={led.closing} /></td><td /></tr></tfoot>
          </table></div>
          <Pager page={led.page} pages={led.pages} count={led.count} sp={sp} base={`/accounts/${aid}`} />
        </>
      ) : <Statement aid={aid} canRec={canRec} />}
    </>
  );
}

async function Statement({ aid, canRec }: { aid: number; canRec: boolean }) {
  const lines = await q<any>(`SELECT s.*, t.particular AS t_particular, t.serial_no AS t_serial FROM statement_lines s LEFT JOIN transactions t ON t.id=s.matched_txn_id WHERE s.account_id=$1 ORDER BY s.line_date DESC, s.id DESC LIMIT 500`, [aid]);
  const batches = [...new Set(lines.map((l) => l.batch))];
  return (
    <>
      {canRec && (
        <form action={uploadStatementAction} className="card" encType="multipart/form-data">
          <input type="hidden" name="account_id" value={aid} />
          <h3 style={{ marginTop: 0 }}>Upload bank statement (CSV)</h3>
          <p className="small muted">Needs a header row with a Date column, a description column, and either an Amount column (negative = money out) or Debit and Credit columns. Lines are matched to approved entries with the same amount and direction within 7 days, and those entries are marked reconciled.</p>
          <div className="inline-form"><input type="file" name="file" accept=".csv,text/csv" required /><button>Upload and match</button></div>
        </form>
      )}
      <div className="tablewrap"><table>
        <thead><tr><th>Date</th><th className="wrap">Statement description</th><th className="num">Amount</th><th>Matched entry</th>{canRec && <th>Match manually</th>}</tr></thead>
        <tbody>{lines.map((l) => (
          <tr key={l.id} className={l.matched_txn_id ? '' : 'pending'}>
            <td>{fmtDate(l.line_date)}</td><td className="wrap">{l.description}</td><td className="num"><Money v={l.amount} /></td>
            <td>{l.matched_txn_id ? <Link prefetch={false} href={`/entries/${l.matched_txn_id}`}>#{l.matched_txn_id} {l.t_particular}</Link> : <span className="badge b-pending">Unmatched</span>}</td>
            {canRec && <td><form action={manualMatchAction} className="inline-form"><input type="hidden" name="account_id" value={aid} /><input type="hidden" name="line_id" value={l.id} />
              <input name="txn_id" placeholder="Entry id" defaultValue={l.matched_txn_id ?? ''} style={{ minWidth: 80, width: 90 }} /><button className="small secondary">Save</button></form></td>}
          </tr>
        ))}
        {!lines.length && <tr><td colSpan={5} className="muted">No statement uploaded yet.</td></tr>}</tbody>
      </table></div>
      {canRec && batches.length > 0 && (
        <div className="card small">Uploads: {batches.map((b) => (
          <form key={b} action={deleteBatchAction} className="inline"><input type="hidden" name="account_id" value={aid} /><input type="hidden" name="batch" value={b} /> {b} <button className="small secondary">Remove</button>{' '}</form>
        ))}</div>
      )}
    </>
  );
}
