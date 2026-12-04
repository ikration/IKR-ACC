import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { accountBalances } from '@/lib/ledger';
import { canAddEntry, canSeeCompany, isAdmin } from '@/lib/perms';
import { AddEntryMenu } from '@/components/AddEntryMenu';

import { fmtDate } from '@/lib/format';
import { Money, PageHead } from '@/components/ui';

export default async function Accounts() {
  const u = await requireUser();
  if (!canSeeCompany(u)) return <div className="alert err">Bank and cash accounts are visible only to users with access to all projects.</div>;
  const rows = await accountBalances();
  const total = rows.filter((r) => r.active).reduce((s, r) => s + r.balance, 0);
  return (
    <>
      <PageHead title="Bank & cash" sub="Money in: client receipts, capital invested, transfers in. Money out: withdrawals, costs paid by the company, transfers out. Costs a partner paid personally never reduce these balances.">
        {isAdmin(u) && <Link className="btn secondary" href="/settings?tab=accounts">+ New account</Link>}
        {canAddEntry(u) && <AddEntryMenu types={['receipt', 'expense', 'withdrawal', 'capital', 'transfer']} />}
      </PageHead>
      <div className="tablewrap"><table>
        <thead><tr><th>Account</th><th>Type</th><th>Opening (date)</th><th className="num">Money in</th><th className="num">Money out</th><th className="num">Balance</th><th>Unreconciled</th></tr></thead>
        <tbody>{rows.map((a) => (
          <tr key={a.id}>
            <td><Link href={`/accounts/${a.id}`}><strong>{a.name}</strong></Link>{!a.active && <span className="badge b-muted"> inactive</span>}{a.bank_name && <div className="muted small">{a.bank_name} {a.account_no}</div>}</td>
            <td>{a.kind}</td><td><Money v={a.opening_balance} /> <span className="muted small">({fmtDate(a.opening_date)})</span></td>
            <td className="num"><Money v={a.money_in} /></td><td className="num"><Money v={a.money_out} /></td><td className="num"><Money v={a.balance} strong /></td>
            <td>{a.unreconciled > 0 ? <span className="badge b-pending">{a.unreconciled}</span> : <span className="badge b-approved">0</span>}</td>
          </tr>
        ))}</tbody>
        <tfoot><tr><td colSpan={5}>Total bank + cash</td><td className="num"><Money v={total} /></td><td /></tr></tfoot>
      </table></div>
      <p className="muted small">Opening balances and new accounts are managed by an admin under Settings → Bank &amp; cash accounts.</p>
    </>
  );
}
