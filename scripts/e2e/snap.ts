// Prints the app's own computed figures (the same functions the pages use) as JSON, for before/after checks.
import { accountBalances, partnerSettlement, projectTotals, receivableTotals } from '../../src/lib/ledger';
const U: any = { id: 0, roles: ['viewer'], restrictProjects: false, projectIds: [] };
(async () => {
  const pid = Number(process.argv[2]);
  const [acc, set, setP, proj, recv] = await Promise.all([accountBalances(), partnerSettlement(U), partnerSettlement(U, { projectId: pid }), projectTotals(U, { projectId: pid }), receivableTotals(U)]);
  const out = {
    accounts: Object.fromEntries(acc.map((a) => [a.name, a.balance])),
    companyTotal: acc.filter((a) => a.active).reduce((s, a) => s + a.balance, 0),
    partners: Object.fromEntries(set.rows.map((r) => [r.partner, r])),
    projectPartners: Object.fromEntries(setP.rows.map((r) => [r.partner, r])),
    project: proj[0],
    clients: Object.fromEntries(recv.map((r) => [r.client, r.outstanding])),
  };
  console.log(JSON.stringify(out));
  process.exit(0);
})();
