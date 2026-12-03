/**
 * Verifies the books against the Xoom Assets Tracker test case. Exit code 1 on any mismatch.
 * Usage: npm run verify:xoom
 */
import './_boot';
import { pool, q1 } from '../src/lib/db';
import { partnerSettlement, projectTotals } from '../src/lib/ledger';
import { fmtAmt } from '../src/lib/format';
import type { User } from '../src/lib/types';

const SYSTEM: User = { id: 0, email: 'system', name: 'system', roles: ['viewer'], restrictProjects: false, projectIds: [], totpEnabled: false, mustChangePassword: false };

async function main() {
  const p = await q1<any>(`SELECT id FROM projects WHERE name='Xoom Assets Tracker'`);
  if (!p) throw new Error('Project "Xoom Assets Tracker" not found');
  const [tot] = await projectTotals(SYSTEM, { projectId: p.id });
  const { rows } = await partnerSettlement(SYSTEM, { projectId: p.id });
  const kagi = rows.find((r) => /kagi/i.test(r.partner))!;
  const hm = rows.find((r) => /mahid|husain m/i.test(r.partner))!;
  const checks: [string, number, number][] = [
    ['Sales', tot.sales, 10830],
    ['Husain Kagi earnings', kagi.earnings, 5865],
    ['Husain M earnings', hm.earnings, 4965],
    ['Purchase + Expenses', tot.costs, 3855.62],
    ['Husain Kagi cost share', kagi.cost_share, 1927.81],
    ['Husain M cost share', hm.cost_share, 1927.81],
    ['Husain Kagi paid personally', kagi.paid_personally, 459.55],
    ['Husain M paid personally', hm.paid_personally, 3396.06],
    ['Husain Kagi total due', kagi.total_due, 4396.74],
    ['Husain M total due', hm.total_due, 6433.26],
    ['Husain Kagi balance to pay', kagi.balance, 0],
    ['Husain M balance to pay', hm.balance, 0],
    ['ADCB balance from project (cash flow)', tot.cash_balance, 0],
  ];
  let bad = 0;
  for (const [label, got, want] of checks) {
    const ok = fmtAmt(got) === fmtAmt(want);
    if (!ok) bad++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${label.padEnd(40)} expected ${fmtAmt(want).padStart(10)}  got ${fmtAmt(got).padStart(10)}`);
  }
  console.log(bad ? `\n${bad} check(s) failed` : '\nAll Xoom test-case checks passed');
  process.exitCode = bad ? 1 : 0;
}
main().finally(() => pool.end());
