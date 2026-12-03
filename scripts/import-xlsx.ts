/**
 * Imports one or more project workbooks from the command line.
 *   npm run import:xlsx -- "<Project name>=path/to/file.xlsx" ... [--replace]
 * Each file goes into the named project as approved entries tagged "Imported from Excel",
 * then the result is compared with the workbook's Overview sheet.
 */
import './_boot';
import fs from 'node:fs';
import { pool, q, q1 } from '../src/lib/db';
import { commitImport, parseWorkbook } from '../src/lib/importer';
import { partnerSettlement, projectTotals } from '../src/lib/ledger';
import { fmtAmt } from '../src/lib/format';
import type { User } from '../src/lib/types';

const SYSTEM: User = { id: 0, email: 'system', name: 'system', roles: ['viewer'], restrictProjects: false, projectIds: [], totpEnabled: false, mustChangePassword: false };

async function main() {
  const replace = process.argv.includes('--replace');
  const specs = process.argv.slice(2).filter((a) => a.includes('='));
  const admin = await q1<any>(`SELECT u.id FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id WHERE r.code='admin' ORDER BY u.id LIMIT 1`);
  const adcb = await q1<any>(`SELECT id FROM accounts WHERE kind='bank' ORDER BY id LIMIT 1`);
  const partners = await q<any>('SELECT name, short_name, aliases FROM partners');
  let failures = 0;
  for (const spec of specs) {
    const [name, file] = spec.split('=');
    const project = await q1<any>('SELECT id, name FROM projects WHERE name=$1 OR code=$1', [name]);
    if (!project) throw new Error(`Unknown project ${name}`);
    const parsed = await parseWorkbook(fs.readFileSync(file), partners);
    const n = await commitImport({ projectId: project.id, parsed, userId: admin.id, defaultAccountId: adcb.id, replace, filename: file.split('/').pop()! });
    console.log(`\n== ${project.name}: ${n} entries imported`, parsed.sheets);
    for (const w of parsed.warnings) console.log('  warning:', w);
    const { rows } = await partnerSettlement(SYSTEM, { projectId: project.id });
    const [tot] = await projectTotals(SYSTEM, { projectId: project.id });
    for (const o of parsed.overview) {
      let got: number | undefined;
      const r = rows.find((x) => x.partner === o.partner);
      if (o.label === 'Received from clients') got = tot.received;
      else if (o.label === 'Cash flow balance') got = tot.cash_balance;
      else if (r) got = ({ Earnings: r.earnings, 'Cost share': r.cost_share, 'Personal invested': r.personal_invested, Withdrawn: r.withdrawn, 'Balance to pay': r.balance } as any)[o.label];
      const ok = got !== undefined && fmtAmt(got) === fmtAmt(o.expected);
      if (!ok) failures++;
      console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${(o.label + (o.partner ? ' · ' + o.partner : '')).padEnd(45)} workbook ${fmtAmt(o.expected).padStart(10)}  portal ${fmtAmt(got).padStart(10)}`);
    }
  }
  process.exitCode = failures ? 1 : 0;
}
main().finally(() => pool.end());
