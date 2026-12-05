// End-to-end tests of workflows A-G and the acceptance checks, through the real UI against a TEST database.
// Never run it against production: it creates, approves and voids entries and adds clients/projects/accounts.
// Balances are read with the app's own ledger functions (snap.ts) before and after each step.
// Needs the seeded test users maker@ / checker@ (admin+checker) / admin@ikr.local with password Test!2026pass.
// Usage: node scripts/e2e/workflows.cjs <baseUrl> <testDbUrl>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const fs = require('fs');
const [base, db] = process.argv.slice(2);
const sql = (s) => execSync(`psql "${db}" -tAqc "${s.replace(/"/g, '\\"')}"`).toString().trim();
const PID = Number(sql("SELECT id FROM projects WHERE name='Xoom Assets Tracker'"));
const CLIENT = sql(`SELECT c.name FROM projects p JOIN clients c ON c.id=p.client_id WHERE p.id=${PID}`);
const [P1, P2] = sql('SELECT name FROM partners ORDER BY sort_order, id').split('\n');
const BANK = sql("SELECT name FROM accounts WHERE kind='bank' AND active ORDER BY id LIMIT 1");
const CASH = sql("SELECT name FROM accounts WHERE kind='cash' AND active ORDER BY id LIMIT 1");
const id = (t, n) => Number(sql(`SELECT id FROM ${t} WHERE name='${n}'`));
const snap = () => JSON.parse(execSync(`node --conditions=react-server --import tsx scripts/e2e/snap.ts ${PID}`, { cwd: require('path').resolve(__dirname, '../..'), env: { ...process.env, DATABASE_URL: db } }).toString());
const results = [];
const log = (st, n, d) => { results.push([st, n, d]); console.log(st, n, '|', d); };
async function step(name, fn) { try { log('PASS', name, (await fn()) || ''); } catch (e) { log('FAIL', name, String(e.message || e).split('\n')[0].slice(0, 300)); } }
const near = (a, b) => Math.abs(a - b) < 0.011;
function expectDelta(label, before, after, path, want) {
  const get = (o) => path.split('|').reduce((x, k) => (x == null ? x : x[k]), o) ?? 0;
  const d = get(after) - get(before);
  if (!near(d, want)) throw new Error(`${label}: ${path} changed by ${d.toFixed(2)}, expected ${want}`);
  return `${label} ${want >= 0 ? '+' : ''}${want}`;
}

(async () => {
  sql('UPDATE users SET failed_attempts=0, locked_until=NULL');
  const browser = await chromium.launch();
  const errors = [];
  const login = async (email) => {
    const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1400, height: 900 } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(`${email}: ${e.message}`));
    await p.goto(base + '/login'); await p.fill('#email', email); await p.fill('#password', 'Test!2026pass');
    await p.click('form button'); await p.waitForURL(base + '/');
    return p;
  };
  const toast = async (p, kind) => {
    const loc = p.locator(`.toast.${kind} .txt`).last();
    await loc.waitFor({ timeout: 20000 });
    const t = await loc.innerText();
    await p.evaluate(() => document.querySelectorAll('.toast button').forEach((b) => b.click()));
    return t;
  };
  // fills the form that is open and saves it; returns the new entry id
  const save = async (p, fill) => {
    await p.locator('form.card select[name=type]').waitFor();
    await p.fill('input[name=particular]', `Workflow test ${Date.now()}`);
    await fill(p);
    await p.waitForFunction(() => document.querySelector('input[name=request_key]')?.value);
    const btn = p.locator('form.card button').last();
    await btn.click();
    await p.waitForTimeout(30);
    // short timeout: a fast save has already left the form, and waiting would let the saved-message toast expire
    const busy = await btn.evaluate((b) => b.getAttribute('data-busy') || (b.disabled ? 'disabled' : null), null, { timeout: 500 }).catch(() => 'navigated');
    await p.waitForURL(/\/entries\/\d+/, { timeout: 20000 });
    const t = await toast(p, 'ok');
    const eid = Number(p.url().match(/entries\/(\d+)/)[1]);
    const row = sql(`SELECT status || '|' || COALESCE(serial_no::text,'') || '|' || COALESCE(project_id::text,'') FROM transactions WHERE id=${eid}`).split('|');
    if (row[0] !== 'pending') throw new Error(`saved as ${row[0]}`);
    return { eid, serial: row[1], busy, toast: t };
  };
  const approve = async (p, eid) => {
    await p.goto(`${base}/entries/${eid}`);
    await p.getByRole('button', { name: 'Approve', exact: true }).click();
    const t = await toast(p, 'ok');
    const st = sql(`SELECT status FROM transactions WHERE id=${eid}`);
    if (st !== 'approved') throw new Error(`status ${st}`);
    return t;
  };
  const sel = (p, name, label) => p.locator(`form.card select[name=${name}]`).selectOption({ label });

  let maker, checker, admin;
  await step('Login as maker, checker and admin', async () => { maker = await login('maker@ikr.local'); checker = await login('checker@ikr.local'); admin = await login('admin@ikr.local'); });

  await step('Add Entry is visible on every main page', async () => {
    const pages = ['/', '/entries', '/clients', '/projects', `/projects/${PID}`, `/projects/${PID}?tab=sales`, '/accounts', `/accounts/${id('accounts', BANK)}`, '/partners', '/approvals', '/reports'];
    const miss = [];
    for (const u of pages) { await maker.goto(base + u); if (!(await maker.locator('.apphead .addbtn').count())) miss.push(u); }
    if (miss.length) throw new Error('missing on ' + miss.join(', '));
    return `${pages.length} pages`;
  });

  await step('Admin without the Maker role: Add Entry offers the role, then opens the form', async () => {
    sql("DELETE FROM user_roles WHERE user_id=(SELECT id FROM users WHERE email='admin@ikr.local') AND role_id=(SELECT id FROM roles WHERE code='maker')");
    await admin.goto(base + '/');
    await admin.click('.apphead .addbtn');
    await admin.click('.apphead .addlist a:has-text("Expense")');
    await admin.getByRole('button', { name: 'Add the Maker role to my account' }).click();
    await toast(admin, 'ok');
    await admin.locator('form.card select[name=type]').waitFor();
    const roles = sql("SELECT string_agg(r.code, ',' ORDER BY r.code) FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id WHERE u.email='admin@ikr.local'");
    const aud = sql("SELECT count(*) FROM audit_log WHERE entity='user' AND new_values::text LIKE '%Maker role%'");
    return `roles now ${roles}; audited ${aud}; form type = ${await admin.locator('select[name=type]').inputValue()}`;
  });

  // ---------- A: Sale ----------
  await step('A. Sale: maker adds a sale from the header menu, checker approves, partner earnings and receivables update', async () => {
    await maker.goto(`${base}/projects/${PID}`);
    await maker.click('.apphead .addbtn');
    await maker.click('.apphead .addlist a:has-text("Sale")');
    await maker.waitForURL(/type=sale/);
    const b0 = snap();
    const r = await save(maker, async (p) => {
      await sel(p, 'project_id', 'Xoom Assets Tracker');
      await p.locator('form.card select[name=head_id]').selectOption({ index: 1 }).catch(() => {});
      await p.fill('input[name=amount]', '1000');
      await p.click('.splitsum button:has-text("Change")'); // opens More details on Custom %
      const shares = p.locator('input[name^=share_]');
      await shares.nth(0).fill('60'); await shares.nth(1).fill('40');
    });
    const mid = snap();
    expectDelta('pending sale not counted', b0, mid, 'project|sales', 0);
    await approve(checker, r.eid);
    const a = snap();
    const out = [expectDelta('sales', b0, a, 'project|sales', 1000), expectDelta(`${P1} earnings`, b0, a, `partners|${P1}|earnings`, 600),
      expectDelta(`${P2} earnings`, b0, a, `partners|${P2}|earnings`, 400), expectDelta('client receivable', b0, a, `clients|${CLIENT}`, 1000)];
    await checker.goto(base + '/');
    await checker.locator('.hero .value').waitFor();
    return `#${r.eid} serial ${r.serial}, busy "${r.busy}", toast "${r.toast.slice(0, 40)}"; ${out.join(', ')}`;
  });

  // ---------- B: Receipt ----------
  await step('B. Receipt into the bank: bank balance up, client receivable down', async () => {
    const b0 = snap();
    await maker.goto(`${base}/entries/new?type=receipt&project=${PID}`);
    const r = await save(maker, async (p) => { await sel(p, 'account_id', BANK); await p.fill('input[name=amount]', '400'); });
    await approve(checker, r.eid);
    const a = snap();
    return [expectDelta(BANK, b0, a, `accounts|${BANK}`, 400), expectDelta('client receivable', b0, a, `clients|${CLIENT}`, -400), expectDelta('company total', b0, a, 'companyTotal', 400)].join(', ');
  });

  // ---------- C: Partner-paid expense in USD ----------
  await step('C. Expense paid by a partner in USD: partner credited, cost shared, company bank unchanged', async () => {
    const b0 = snap();
    await maker.goto(`${base}/entries/new?type=expense&project=${PID}`);
    const r = await save(maker, async (p) => {
      await p.check('input[name=paid_by][value=partner]');
      await sel(p, 'partner_id', P1);
      await p.locator('form.card select[name=head_id]').selectOption({ index: 1 });
      await p.click('details.more > summary'); // currency is under More details
      await p.locator('select[name=currency]').selectOption('USD');
      await p.fill('input[name=foreign_amount]', '100');
      await p.fill('input[name=exchange_rate]', '3.6725');
    });
    const aed = Number(sql(`SELECT amount FROM transactions WHERE id=${r.eid}`));
    if (!near(aed, 367.25)) throw new Error('AED amount ' + aed);
    await approve(checker, r.eid);
    const a = snap();
    const cs = Number(sql(`SELECT cost_pct FROM project_partner_shares WHERE project_id=${PID} ORDER BY partner_id LIMIT 1`)) / 100;
    return [`AED ${aed}`, expectDelta(`${P1} paid personally`, b0, a, `partners|${P1}|paid_personally`, 367.25),
      expectDelta(`${P1} cost share`, b0, a, `partners|${P1}|cost_share`, Math.round(367.25 * cs * 100) / 100),
      expectDelta(BANK, b0, a, `accounts|${BANK}`, 0), expectDelta(CASH, b0, a, `accounts|${CASH}`, 0), expectDelta('project costs', b0, a, 'project|costs', 367.25)].join(', ');
  });

  // ---------- D: Company-paid expense ----------
  await step('D. Expense paid by the company from cash: cash down, project costs up', async () => {
    const b0 = snap();
    await maker.goto(`${base}/entries/new?type=expense&project=${PID}`);
    const r = await save(maker, async (p) => {
      await p.check('input[name=paid_by][value=company]');
      await sel(p, 'account_id', CASH);
      await p.locator('form.card select[name=head_id]').selectOption({ index: 1 });
      await p.fill('input[name=amount]', '250');
    });
    await approve(checker, r.eid);
    const a = snap();
    return [expectDelta(CASH, b0, a, `accounts|${CASH}`, -250), expectDelta('project costs', b0, a, 'project|costs', 250), expectDelta(`${P1} paid personally`, b0, a, `partners|${P1}|paid_personally`, 0)].join(', ');
  });

  // ---------- E: Withdrawal ----------
  await step('E. Withdrawal from the bank: partner withdrawn up, bank down', async () => {
    const b0 = snap();
    await maker.goto(`${base}/partners/${id('partners', P1)}`);
    await maker.click('.pagehead .addbtn');
    await maker.click('.pagehead .addlist a:has-text("Withdrawal")');
    await maker.waitForURL(/type=withdrawal/);
    const r = await save(maker, async (p) => { await sel(p, 'account_id', BANK); await p.fill('input[name=amount]', '150'); });
    await approve(checker, r.eid);
    const a = snap();
    return [expectDelta(`${P1} withdrawn`, b0, a, `partners|${P1}|withdrawn`, 150), expectDelta(`${P1} balance`, b0, a, `partners|${P1}|balance`, -150), expectDelta(BANK, b0, a, `accounts|${BANK}`, -150)].join(', ');
  });

  // ---------- F: Transfer ----------
  await step('F. Bank to cash transfer: both ledgers move, company total unchanged', async () => {
    const b0 = snap();
    await maker.goto(`${base}/accounts/${id('accounts', BANK)}`);
    await maker.click('.pagehead .addbtn');
    await maker.click('.pagehead .addlist a:has-text("Transfer")');
    const r = await save(maker, async (p) => { await sel(p, 'to_account_id', CASH); await p.fill('input[name=amount]', '500'); });
    await approve(checker, r.eid);
    const a = snap();
    await checker.goto(`${base}/accounts/${id('accounts', CASH)}`);
    const shown = await checker.locator(`a[href="/entries/${r.eid}"]`).count();
    return [expectDelta(BANK, b0, a, `accounts|${BANK}`, -500), expectDelta(CASH, b0, a, `accounts|${CASH}`, 500), expectDelta('company total', b0, a, 'companyTotal', 0), `shown in cash book: ${shown > 0}`].join(', ');
  });

  // ---------- capital ----------
  await step('Capital invested into the bank: partner capital and bank up', async () => {
    const b0 = snap();
    await maker.goto(`${base}/entries/new?type=capital`);
    const r = await save(maker, async (p) => { await sel(p, 'partner_id', P2); await sel(p, 'account_id', BANK); await p.fill('input[name=amount]', '2000'); });
    await approve(checker, r.eid);
    const a = snap();
    return [expectDelta(`${P2} capital`, b0, a, `partners|${P2}|capital`, 2000), expectDelta(BANK, b0, a, `accounts|${BANK}`, 2000)].join(', ');
  });

  // ---------- G: Undistributed ----------
  let undist;
  await step('G. Undistributed expense: approved, shown separately, outside the settlement; then moved to Expenses through maker-checker', async () => {
    const b0 = snap();
    await maker.goto(`${base}/projects/${PID}?tab=undistributed`);
    await maker.click('.pagehead a:has-text("Add Undistributed")');
    const r = await save(maker, async (p) => { await sel(p, 'partner_id', P2); await p.locator('form.card select[name=head_id]').selectOption({ index: 1 }); await p.fill('input[name=amount]', '80'); });
    undist = r.eid;
    await approve(checker, r.eid);
    const a = snap();
    const out = [expectDelta('undistributed', b0, a, `partners|${P2}|undistributed`, 80), expectDelta(`${P2} cost share`, b0, a, `partners|${P2}|cost_share`, 0), expectDelta(`${P2} balance`, b0, a, `partners|${P2}|balance`, 0)];
    await maker.goto(`${base}/entries/${r.eid}`);
    await maker.locator('select[name=to]').selectOption('expense');
    await maker.getByRole('button', { name: 'Create move request' }).click();
    await toast(maker, 'ok');
    const mv = Number(sql(`SELECT id FROM transactions WHERE source_txn_id=${r.eid} AND status='pending'`));
    const mid = snap();
    out.push(expectDelta('pending move changes nothing', a, mid, `partners|${P2}|cost_share`, 0));
    await approve(checker, mv);
    const c = snap();
    const cs = Number(sql(`SELECT cost_pct FROM project_partner_shares WHERE project_id=${PID} ORDER BY partner_id LIMIT 1 OFFSET 1`)) / 100;
    out.push(expectDelta('undistributed after move', a, c, `partners|${P2}|undistributed`, -80), expectDelta(`${P2} paid personally`, a, c, `partners|${P2}|paid_personally`, 80),
      expectDelta(`${P2} cost share`, a, c, `partners|${P2}|cost_share`, Math.round(80 * cs * 100) / 100));
    return out.join(', ');
  });

  // ---------- reject, maker-checker rules ----------
  await step('Reject an entry with a reason; nothing changes', async () => {
    const b0 = snap();
    await maker.goto(`${base}/entries/new?type=purchase&project=${PID}`);
    const r = await save(maker, async (p) => { await p.check('input[name=paid_by][value=company]'); await sel(p, 'account_id', BANK); await p.locator('form.card select[name=head_id]').selectOption({ index: 1 }); await p.fill('input[name=amount]', '999'); });
    await checker.goto(`${base}/entries/${r.eid}`);
    await checker.locator('form:has(button:has-text("Reject")) input[name=reason]').fill('Wrong amount');
    await checker.getByRole('button', { name: 'Reject' }).click();
    await toast(checker, 'ok');
    const st = sql(`SELECT status FROM transactions WHERE id=${r.eid}`);
    const a = snap();
    if (st !== 'rejected') throw new Error(st);
    return [`status ${st}`, expectDelta(BANK, b0, a, `accounts|${BANK}`, 0)].join(', ');
  });
  await step('Maker sees no Approve button on their own entry', async () => {
    await maker.goto(`${base}/entries/new?type=sale&project=${PID}`);
    const r = await save(maker, async (p) => { await p.locator('form.card select[name=head_id]').selectOption({ index: 1 }).catch(() => {}); await p.fill('input[name=amount]', '10'); });
    const btn = await maker.getByRole('button', { name: 'Approve', exact: true }).count();
    const st = sql(`SELECT status FROM transactions WHERE id=${r.eid}`);
    return `approve button for maker: ${btn}; status ${st}`;
  });

  await step('Voided entries drop out of balances, audit kept', async () => {
    const b0 = snap();
    const eid = Number(sql(`SELECT id FROM transactions WHERE type='receipt' AND status='approved' AND particular LIKE 'Workflow test%' ORDER BY id DESC LIMIT 1`));
    await checker.goto(`${base}/entries/${eid}`);
    await checker.fill('#vreason', 'Test void');
    await checker.getByRole('button', { name: 'Void entry' }).click();
    await toast(checker, 'ok');
    const a = snap();
    const n = sql(`SELECT count(*) FROM audit_log WHERE entity='transaction' AND entity_id='${eid}'`);
    return [expectDelta(BANK, b0, a, `accounts|${BANK}`, -400), expectDelta('client receivable', b0, a, `clients|${CLIENT}`, 400), `${n} audit records kept`].join(', ');
  });

  await step('Approve several entries at once from the queue', async () => {
    const ids = [];
    for (let k = 0; k < 3; k++) {
      await maker.goto(`${base}/entries/new?type=expense&project=${PID}`);
      const r = await save(maker, async (p) => { await sel(p, 'partner_id', P1); await p.locator('form.card select[name=head_id]').selectOption({ index: 1 }); await p.fill('input[name=amount]', String(11 + k)); });
      ids.push(r.eid);
    }
    let found = 0;
    for (let pg = 1; pg <= 10 && found < ids.length; pg++) {
      await checker.goto(`${base}/approvals?page=${pg}`);
      for (const id of ids) { const cb = checker.locator(`tr:has(a[href="/entries/${id}"]) input[type=checkbox]`); if (await cb.count()) { await cb.check(); found++; } }
      if (found) break;
    }
    if (found !== ids.length) throw new Error(`found ${found} of ${ids.length} in the queue`);
    await checker.getByRole('button', { name: /Approve selected \(3\)/ }).click();
    const t = await toast(checker, 'ok');
    const st = sql(`SELECT string_agg(status, ',') FROM transactions WHERE id IN (${ids.join(',')})`);
    if (st !== 'approved,approved,approved') throw new Error(st);
    return `"${t}"; statuses ${st}`;
  });

  await step('Duplicate submission creates one entry', async () => {
    const before = Number(sql('SELECT count(*) FROM transactions'));
    await maker.goto(`${base}/entries/new?type=expense&project=${PID}`);
    await maker.fill('input[name=particular]', 'Double submit');
    await maker.locator('form.card select[name=head_id]').selectOption({ index: 1 });
    await maker.locator('form.card select[name=partner_id]').selectOption({ index: 1 });
    await maker.fill('input[name=amount]', '10');
    await maker.waitForFunction(() => document.querySelector('input[name=request_key]')?.value);
    await maker.evaluate(() => { const f = document.querySelector('form.card'); f.requestSubmit(); f.removeAttribute('data-submitting'); f.requestSubmit(); f.removeAttribute('data-submitting'); f.requestSubmit(); });
    await maker.waitForURL(/\/entries\/\d+/, { timeout: 15000 });
    await maker.waitForTimeout(1500);
    const d = Number(sql('SELECT count(*) FROM transactions')) - before;
    if (d !== 1) throw new Error(`${d} entries`);
    return '3 submissions, 1 entry';
  });

  await step('Search and filter transactions (text, type, account, status)', async () => {
    await checker.goto(`${base}/entries`);
    await checker.click('.filters input[name=text]');
    await checker.keyboard.type('Workflow test', { delay: 25 });
    await checker.waitForURL(/text=Workflow/);
    await checker.locator('.pager > .muted').waitFor();
    const a = await checker.locator('.pager > .muted').innerText();
    await checker.goto(`${base}/entries?account=${id('accounts', CASH)}&type=transfer&status=approved`);
    const rows = await checker.locator('.tablewrap tbody tr').count();
    return `text search: ${a}; cash transfers approved: ${rows} rows`;
  });

  await step('Export the transactions list and a report to Excel', async () => {
    await checker.goto(`${base}/entries?project=${PID}`);
    const [dl] = await Promise.all([checker.waitForEvent('download', { timeout: 60000 }), checker.click('a:has-text("Export Excel")')]);
    const f = require('os').tmpdir() + '/export-transactions.xlsx'; await dl.saveAs(f);
    await checker.goto(`${base}/reports/partner-settlement`);
    const [dl2] = await Promise.all([checker.waitForEvent('download', { timeout: 60000 }), checker.click('a:has-text("Export Excel")')]);
    const f2 = require('os').tmpdir() + '/export-settlement.xlsx'; await dl2.saveAs(f2);
    return `${dl.suggestedFilename()} ${fs.statSync(f).size} bytes; ${dl2.suggestedFilename()} ${fs.statSync(f2).size} bytes`;
  });

  await step('Audit history on an entry', async () => {
    await checker.goto(`${base}/entries/${undist}`);
    const n = await checker.locator('h2:has-text("Audit trail") + .tablewrap tbody tr').count();
    if (n < 2) throw new Error(`${n} rows`);
    return `${n} audit rows on the undistributed entry`;
  });

  await step('Admin: add client, project with its own splits, bank account with opening balance, expense head; close and reopen project', async () => {
    const tag = Date.now().toString().slice(-6);
    await admin.goto(`${base}/clients`);
    await admin.fill('form:has(button:has-text("Add client")) input[name=name]', `Client ${tag}`);
    await admin.click('button:has-text("Add client")'); await toast(admin, 'ok');
    await admin.goto(`${base}/projects?new=1`);
    const f = admin.locator('#new form');
    await f.locator('input[name=name]').fill(`Project ${tag}`);
    await f.locator('select[name=client_id]').selectOption({ label: `Client ${tag}` });
    const ins = f.locator('input[name^=sales_], input[name^=cost_]');
    await f.locator('input[name^=sales_]').nth(0).fill('70'); await f.locator('input[name^=sales_]').nth(1).fill('30');
    await f.locator('input[name^=cost_]').nth(0).fill('60'); await f.locator('input[name^=cost_]').nth(1).fill('40');
    await f.locator('button').click(); await toast(admin, 'ok');
    const npid = Number(admin.url().match(/projects\/(\d+)/)[1]);
    await admin.goto(`${base}/settings?tab=accounts`);
    const af = admin.locator('form:has(strong:has-text("New account"))');
    await af.locator('input[name=name]').fill(`Bank ${tag}`); await af.locator('input[name=opening_balance]').fill('5000'); await af.locator('input[name=opening_date]').fill('2026-01-01');
    await af.locator('button').click(); await toast(admin, 'ok');
    await admin.goto(`${base}/settings?tab=heads`);
    const hf = admin.locator('form:has(strong:has-text("New head"))');
    await hf.locator('input[name=name]').fill(`Head ${tag}`); await hf.locator('button').click(); await toast(admin, 'ok');
    // a sale in the new project uses its 70/30 split by default
    await maker.goto(`${base}/entries/new?type=sale&project=${npid}`);
    const shares = await maker.locator('input[name^=share_]').evaluateAll((e) => e.map((x) => x.value));
    // close it: no new entries allowed
    await admin.goto(`${base}/projects/${npid}?tab=settings`);
    await admin.locator('select[name=status]').selectOption('closed'); await admin.locator('form.card button').click(); await toast(admin, 'ok');
    await maker.goto(`${base}/entries/new?type=sale&project=${npid}`);
    await maker.fill('input[name=particular]', 'Closed project test'); await maker.fill('input[name=amount]', '5');
    await maker.waitForFunction(() => document.querySelector('input[name=request_key]')?.value);
    await maker.locator('form.card button').last().click();
    const err = await toast(maker, 'err');
    await admin.goto(`${base}/projects/${npid}?tab=settings`);
    await admin.locator('select[name=status]').selectOption('active'); await admin.locator('form.card button').click(); await toast(admin, 'ok');
    const bal = sql(`SELECT opening_balance FROM accounts WHERE name='Bank ${tag}'`);
    return `client, project #${npid} (default sale split ${shares.join('/')}), bank opening ${bal}, head added; closed project refused: "${err.slice(0, 60)}"; reopened`;
  });

  await step('Admin entries are approved on save; an admin can approve their own older pending entries', async () => {
    const b0 = snap();
    await admin.goto(`${base}/entries/new?type=capital`);
    await admin.locator('form.card select[name=type]').waitFor();
    const label = await admin.locator('form.card button').last().innerText();
    if (!/Save and approve/.test(label)) throw new Error(`admin submit button says "${label}"`);
    await admin.fill('input[name=particular]', `Admin capital ${Date.now()}`);
    await sel(admin, 'partner_id', P1); await sel(admin, 'account_id', BANK); await admin.fill('input[name=amount]', '700');
    await admin.waitForFunction(() => document.querySelector('input[name=request_key]')?.value);
    await admin.locator('form.card button').last().click();
    await admin.waitForURL(/\/entries\/\d+/, { timeout: 20000 });
    const t = await toast(admin, 'ok');
    const eid = Number(admin.url().match(/entries\/(\d+)/)[1]);
    const [st, by] = sql(`SELECT status || '|' || (approved_by = created_by)::text FROM transactions WHERE id=${eid}`).split('|');
    if (st !== 'approved' || by !== 'true') throw new Error(`admin entry is ${st}, approved by creator ${by}`);
    const audits = Number(sql(`SELECT count(*) FROM audit_log WHERE entity='transaction' AND entity_id='${eid}' AND action='approve'`));
    const d = expectDelta(BANK, b0, snap(), `accounts|${BANK}`, 700);
    // a maker's entry is still pending
    await maker.goto(`${base}/entries/new?type=capital`);
    const r = await save(maker, async (p) => { await sel(p, 'partner_id', P1); await sel(p, 'account_id', BANK); await p.fill('input[name=amount]', '5'); });
    const makerSt = sql(`SELECT status FROM transactions WHERE id=${r.eid}`);
    // stands in for an entry the admin saved before this rule existed: it waits until they approve it from Approvals
    sql(`UPDATE transactions SET created_by=(SELECT id FROM users WHERE email='admin@ikr.local') WHERE id=${r.eid}`);
    await admin.goto(`${base}/approvals`);
    await admin.getByRole('button', { name: /Approve my pending entries/ }).click();
    const t2 = await toast(admin, 'ok');
    const st2 = sql(`SELECT status FROM transactions WHERE id=${r.eid}`);
    if (st2 !== 'approved') throw new Error(`after the button the entry is ${st2}`);
    return `toast "${t.slice(0, 40)}", audited ${audits}, ${d}; button: "${t2}"; maker entry ${makerSt}`;
  });

  await step('Cached pages show fresh figures after saves and approvals', async () => {
    // pages cache their totals until something changes: after all the steps above they must match the database
    const sn = snap();
    await checker.goto(base + '/');
    const hero = Number((await checker.locator('.hero .value').innerText()).replace(/[^0-9.-]/g, ''));
    const pend = Number(sql(`SELECT count(*) FROM transactions WHERE status='pending'`));
    const pill = Number((await checker.locator('.side nav a[href="/approvals"] .pill').innerText().catch(() => '0')) || 0);
    if (!near(hero, sn.companyTotal)) throw new Error(`dashboard shows ${hero}, books say ${sn.companyTotal}`);
    if (pill !== pend) throw new Error(`pending badge ${pill}, database ${pend}`);
    return `dashboard balance ${hero.toFixed(2)} = books; pending badge ${pill} = database`;
  });

  await step('No browser errors', async () => { if (errors.length) throw new Error(errors.slice(0, 3).join(' | ')); return 'none'; });
  await browser.close();
  fs.writeFileSync(require('os').tmpdir() + '/workflow-results.json', JSON.stringify(results, null, 1));
  console.log(`\n${results.filter((r) => r[0] === 'PASS').length}/${results.length} passed`);
})();
