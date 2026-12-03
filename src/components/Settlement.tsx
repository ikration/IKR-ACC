import { Money } from './ui';
import type { PartnerSettlement, ProjectTotals } from '@/lib/ledger';

const LINES: [keyof PartnerSettlement, string, boolean?][] = [
  ['earnings', 'Earnings (sales × share %)'],
  ['cost_share', 'Cost share (Purchase + Expenses × cost %)'],
  ['net_earnings', 'Net earnings', true],
  ['paid_personally', 'Costs paid personally'],
  ['capital', 'Capital invested'],
  ['personal_invested', 'Personal invested', true],
  ['total_due', 'Total due (net earnings + personal invested)', true],
  ['withdrawn', 'Withdrawn'],
  ['balance', 'Balance to pay', true],
];

export function SettlementTable({ rows, total }: { rows: PartnerSettlement[]; total?: PartnerSettlement }) {
  return (
    <div className="tablewrap">
      <table>
        <thead><tr><th>Partner settlement</th>{rows.map((r) => <th key={r.partner_id} className="num">{r.partner}</th>)}{total && <th className="num">Total</th>}</tr></thead>
        <tbody>
          {LINES.map(([k, label, bold]) => (
            <tr key={k}>
              <td>{bold ? <strong>{label}</strong> : label}</td>
              {rows.map((r) => <td key={r.partner_id} className="num"><Money v={r[k] as number} strong={bold} /></td>)}
              {total && <td className="num"><Money v={total[k] as number} strong={bold} /></td>}
            </tr>
          ))}
          <tr>
            <td className="muted">Undistributed exp. paid (awaiting decision, not included above)</td>
            {rows.map((r) => <td key={r.partner_id} className="num muted"><Money v={r.undistributed} /></td>)}
            {total && <td className="num muted"><Money v={total.undistributed} /></td>}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export function CashFlow({ t, rows }: { t: ProjectTotals; rows: PartnerSettlement[] }) {
  return (
    <div className="tablewrap">
      <table>
        <thead><tr><th>Cash flow (company account)</th><th className="num">AED</th></tr></thead>
        <tbody>
          <tr><td colSpan={2}><strong>Inflow</strong></td></tr>
          {rows.map((r) => <tr key={`c${r.partner_id}`}><td>Invested in company by {r.partner}</td><td className="num"><Money v={r.capital} /></td></tr>)}
          <tr><td>Received from clients</td><td className="num"><Money v={t.received} /></td></tr>
          <tr><td><strong>Total inflow</strong></td><td className="num"><Money v={t.inflow} strong /></td></tr>
          <tr><td colSpan={2}><strong>Outflow</strong></td></tr>
          {rows.map((r) => <tr key={`w${r.partner_id}`}><td>Withdrawn by {r.partner}</td><td className="num"><Money v={r.withdrawn} /></td></tr>)}
          <tr><td>Costs paid from company account</td><td className="num"><Money v={t.costs_company} /></td></tr>
          <tr><td><strong>Total outflow</strong></td><td className="num"><Money v={t.outflow} strong /></td></tr>
        </tbody>
        <tfoot><tr><td>Balance</td><td className="num"><Money v={t.cash_balance} /></td></tr></tfoot>
      </table>
    </div>
  );
}
