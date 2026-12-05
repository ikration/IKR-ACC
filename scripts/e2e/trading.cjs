// End-to-end tests of segments, shared costs and trading through the real UI, against a TEST database only.
// Never run it against production: it creates projects, items and entries and approves them.
// Needs the seeded test users maker@ / checker@ (admin+checker) with password Test!2026pass, on a fresh test database.
// Usage: node scripts/e2e/trading.cjs <baseUrl> <testDbUrl>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const [base, db] = process.argv.slice(2);
const sql = (s) => execSync(`psql "${db}" -tAqc "${s.replace(/"/g, '\\"')}"`).toString().trim();
const results = [];
const log = (st, n, d = '') => { results.push(st); console.log(st, n, '|', d); };
const near = (a, b) => Math.abs(a - b) < 0.011;
async function step(name, fn) { try { log('PASS', name, (await fn()) || ''); } catch (e) { log('FAIL', name, String(e.message || e).split('\n')[0].slice(0, 400)); } }

(async () => {
  sql('UPDATE users SET failed_attempts=0, locked_until=NULL');
  const before = sql("SELECT string_agg(type||':'||status||':'||amount, ',' ORDER BY id) FROM transactions");
  const browser = await chromium.launch();
  const errors = [];
  const login = async (email) => {
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(`${email}: ${e.message}`));
    await p.goto(base + '/login'); await p.fill('#email', email); await p.fill('#password', 'Test!2026pass');
    await p.click('form button'); await p.waitForURL(base + '/');
    return p;
  };
  const key = (p) => p.waitForFunction(() => document.querySelector('input[name=request_key]')?.value);
  const err = async (p) => (await p.locator('.alert.err').first().innerText({ timeout: 15000 })).trim();
  const maker = await login('maker@ikr.local');
  const checker = await login('checker@ikr.local');
  // company-paid ADCB entries already in the test database before this run (the imported books)
  const adcbOut0 = Number(sql("SELECT COALESCE(sum(amount),0) FROM transactions WHERE status='approved' AND paid_by='company' AND account_id=(SELECT id FROM accounts WHERE name='ADCB')"));
  const pid = (n) => Number(sql(`SELECT id FROM projects WHERE name='${n}'`));
  const PROJ = ['Xoom Assets Tracker', 'Qix Web Portal', 'Hyperion ERP'];

  await step('existing projects default to Service', async () => {
    const n = sql("SELECT count(*) FROM projects WHERE segment<>'service'");
    if (n !== '0') throw new Error(n);
    await checker.goto(base + '/projects');
    if (!(await checker.locator('text=Service').first().isVisible())) throw new Error('no segment column');
  });

  await step('admin creates a Trading project', async () => {
    await checker.goto(base + '/projects?new=1&segment=trading#new');
    const f = checker.locator('details#new form');
    await f.locator('input[name=name]').fill('IKR Trading');
    await f.locator('input[name=code]').fill('TRADE');
    await f.locator('button').click();
    await checker.waitForURL(/\/projects\/\d+/);
    const seg = sql("SELECT segment FROM projects WHERE name='IKR Trading'");
    if (seg !== 'trading') throw new Error(seg);
    return 'segment=trading';
  });

  await step('maker creates items', async () => {
    for (const [name, unit, price] of [['Laptop', 'pcs', '3000'], ['Mouse', 'pcs', '80']]) {
      await maker.goto(base + '/trading/items?new=1');
      const f = maker.locator('details.card form').first();
      await f.locator('input[name=name]').fill(name);
      await f.locator('input[name=unit]').fill(unit);
      await f.locator('input[name=sale_price]').fill(price);
      await f.locator('button').click();
      await maker.waitForURL(/ok=/);
    }
    return sql('SELECT string_agg(name, \',\' ORDER BY id) FROM items');
  });

  let scId;
  await step('shared cost USD 9 equal across 3 projects', async () => {
    await maker.goto(base + '/shared/new');
    await key(maker);
    await maker.selectOption('#head_id', { label: 'Purchase Cloud for Customer' });
    await maker.fill('#particular', 'Contabo cloud server Dec');
    await maker.selectOption('#currency', 'USD');
    await maker.fill('#amt', '9');
    await maker.fill('#exchange_rate', '3.6725');
    await maker.selectOption('#account_id', { label: 'ADCB' });
    for (const n of PROJ) await maker.check(`input[name=project][value="${pid(n)}"]`);
    await maker.click('form.card button:has-text("Save shared cost")');
    await maker.waitForURL(/\/shared\/\d+/);
    scId = Number(maker.url().match(/shared\/(\d+)/)[1]);
    const rows = sql(`SELECT string_agg(foreign_amount::numeric(10,2)||'/'||amount::numeric(10,2)||'/'||status, ' ' ORDER BY id) FROM transactions WHERE shared_cost_id=${scId}`);
    const sum = Number(sql(`SELECT sum(amount) FROM transactions WHERE shared_cost_id=${scId}`));
    if (!near(sum, 33.05)) throw new Error(`AED sum ${sum}`);
    if (rows.split(' ').length !== 3) throw new Error(rows);
    return rows;
  });

  await step('shared cost by % must add to 100', async () => {
    await maker.goto(base + '/shared/new');
    await key(maker);
    await maker.selectOption('#head_id', { label: 'Software Subscription' });
    await maker.fill('#particular', 'Tool');
    await maker.selectOption('#currency', 'AED');
    await maker.fill('#amt', '100');
    await maker.selectOption('#account_id', { label: 'ADCB' });
    await maker.check(`input[name=project][value="${pid(PROJ[0])}"]`);
    await maker.check(`input[name=project][value="${pid(PROJ[1])}"]`);
    await maker.check('input[name=split_method][value=percent]');
    await maker.fill(`input[name=value_${pid(PROJ[0])}]`, '70');
    await maker.fill(`input[name=value_${pid(PROJ[1])}]`, '20');
    const warn = await maker.locator('.alert.warn').innerText();
    const disabled = await maker.locator('form.card button:has-text("Save shared cost")').isDisabled();
    if (!/100%/.test(warn) || !disabled) throw new Error(warn);
    await maker.fill(`input[name=value_${pid(PROJ[1])}]`, '30');
    await maker.click('form.card button:has-text("Save shared cost")');
    await maker.waitForURL(/\/shared\/\d+/);
    const id = Number(maker.url().match(/shared\/(\d+)/)[1]);
    return sql(`SELECT string_agg(amount::numeric(10,2)::text, ' ' ORDER BY id) FROM transactions WHERE shared_cost_id=${id}`);
  });

  await step('checker approves all shares at once', async () => {
    await checker.goto(base + `/shared/${scId}`);
    await checker.click('button:has-text("Approve all shares")');
    await checker.waitForURL(/ok=/);
    const n = sql(`SELECT count(*) FROM transactions WHERE shared_cost_id=${scId} AND status='approved'`);
    if (n !== '3') throw new Error(n);
  });

  await step('project page shows its shared cost share', async () => {
    await checker.goto(base + `/projects/${pid('Qix Web Portal')}`);
    const t = await checker.locator('text=incl.').first().innerText();
    return t.replace(/\s+/g, ' ');
  });

  const approve = async (id) => {
    await checker.goto(base + `/entries/${id}`);
    await checker.click('form button:has-text("Approve")');
    await checker.waitForURL(/ok=/);
  };
  const trade = async (kind, client, lines, opts = {}) => {
    await maker.goto(base + `/trading/new?kind=${kind}`);
    await key(maker);
    if (client) await maker.selectOption('#client_id', { label: client });
    if (kind === 'purchase') { await maker.fill('#particular', 'ABC Supplies bill 1'); await maker.selectOption('#account_id', { label: 'ADCB' }); await maker.locator('form.card select[name=head_id]').selectOption({ index: 1 }); }
    for (let k = 0; k < lines.length; k++) {
      if (k) await maker.click('button:has-text("+ Add item line")');
      const row = maker.locator('table.lines tbody tr').nth(k);
      const sel = row.locator('select[name=line_item]');
      const val = await sel.evaluate((el, n) => [...el.options].find((o) => o.text.startsWith(n))?.value, lines[k][0]);
      await sel.selectOption(val);
      await row.locator('input[name=line_qty]').fill(String(lines[k][1]));
      await row.locator('input[name=line_rate]').fill(String(lines[k][2]));
    }
    await maker.click('form.card button:has-text("Save")');
    if (opts.expectError) return err(maker);
    await maker.waitForURL(/\/entries\/\d+/);
    return Number(maker.url().match(/entries\/(\d+)/)[1]);
  };

  const bank0 = Number(sql("SELECT a.opening_balance FROM accounts a WHERE name='ADCB'"));
  await step('trading purchase 10 laptops @2000 + 5 mice @50', async () => {
    const id = await trade('purchase', null, [['Laptop', 10, 2000], ['Mouse', 5, 50]]);
    if (!near(Number(sql(`SELECT amount FROM transactions WHERE id=${id}`)), 20250)) throw new Error('amount');
    await approve(id);
    return `entry ${id}`;
  });
  await step('second purchase 10 laptops @2400 (average 2200)', async () => {
    const id = await trade('purchase', null, [['Laptop', 10, 2400]]);
    await approve(id);
  });
  await step('cannot sell more than stock', async () => {
    const m = await trade('sale', 'Qix', [['Laptop', 25, 3000]], { expectError: true });
    if (!/Not enough Laptop/.test(m)) throw new Error(m);
    return m;
  });
  let saleId;
  await step('sale of 5 laptops @3000 to Qix', async () => {
    saleId = await trade('sale', 'Qix', [['Laptop', 5, 3000]]);
    await approve(saleId);
    const c = sql(`SELECT c.name FROM transactions t JOIN clients c ON c.id=t.client_id WHERE t.id=${saleId}`);
    if (c !== 'Qix') throw new Error(c);
  });
  await step('trading entry cannot be edited via normal form', async () => {
    const id = await trade('sale', 'Xoom Delivery Services L.L.C.', [['Mouse', 2, 80]]);
    await maker.goto(base + `/entries/${id}`);
    if (await maker.locator('a:has-text("Edit")').count()) throw new Error('edit link shown');
    return 'pending sale ' + id + ' left pending';
  });
  await step('trading page: stock, COGS, profit', async () => {
    await checker.goto(base + '/trading');
    const txt = await checker.locator('main').innerText();
    for (const want of ['15,000.00', '11,000.00', '4,000.00', '33,250.00']) if (!txt.includes(want)) throw new Error(`missing ${want}`);
    return 'sales 15,000 · COGS 11,000 · GP 4,000 · stock 33,250';
  });
  await step('segment report: service vs trading', async () => {
    await checker.goto(base + '/reports/segment-pl');
    // the report streams in after the loading skeleton
    await checker.locator('main').getByText('11,000.00').first().waitFor({ timeout: 20000 }).catch(() => {});
    const txt = await checker.locator('main').innerText();
    if (!/Service/.test(txt) || !/Trading/.test(txt) || !txt.includes('11,000.00')) throw new Error(txt.slice(0, 400));
    const r = await checker.request.get(base + '/api/reports/segment-pl?format=xlsx');
    if (r.status() !== 200) throw new Error('xlsx ' + r.status());
    const r2 = await checker.request.get(base + '/api/reports/trading?format=pdf');
    if (r2.status() !== 200) throw new Error('pdf ' + r2.status());
    return 'screen + Excel + PDF ok';
  });
  await step('trading report by customer', async () => {
    await checker.goto(base + '/reports/trading');
    const txt = await checker.locator('main').innerText();
    if (!txt.includes('Qix') || !txt.includes('4,000.00')) throw new Error(txt.slice(0, 300));
  });
  await step('bank balance moved by company-paid costs', async () => {
    const out = Number(sql("SELECT COALESCE(sum(amount),0) FROM transactions WHERE status='approved' AND paid_by='company' AND account_id=(SELECT id FROM accounts WHERE name='ADCB')")) - adcbOut0;
    if (!near(out, 33.05 + 20250 + 24000)) throw new Error(String(out));
    return `ADCB out ${out}`;
  });
  await step('existing entries unchanged', async () => {
    const now = sql("SELECT string_agg(type||':'||status||':'||amount, ',' ORDER BY id) FROM transactions WHERE id <= (SELECT max(id) FROM transactions WHERE shared_cost_id IS NULL AND NOT EXISTS (SELECT 1 FROM trade_lines l WHERE l.transaction_id=transactions.id) AND created_at < now() - interval '1 minute')");
    if (!before.startsWith(now) && now !== before) throw new Error('changed');
  });
  await step('approved item lines are frozen in the DB', async () => {
    try { sql(`UPDATE trade_lines SET qty=1 WHERE transaction_id=${saleId}`); } catch (e) { return 'blocked'; }
    throw new Error('update allowed');
  });
  await step('add entry menu lists guided entries', async () => {
    await maker.goto(base + '/');
    await maker.click('header .addmenu summary');
    for (const t of ['Shared Cost', 'Trading Purchase', 'Trading Sale']) if (!(await maker.locator(`header .addlist >> text=${t}`).isVisible())) throw new Error(t);
  });
  for (const [p, path, file] of [[maker, '/shared/new', 'shared-new'], [checker, `/shared/${scId}`, 'shared-detail'], [checker, '/trading', 'trading'], [maker, '/trading/new?kind=sale', 'trading-sale'], [checker, '/reports/segment-pl', 'segment-report']]) {
    await p.goto(base + path); await p.screenshot({ path: `/tmp/${file}.png`, fullPage: true });
  }
  if (errors.length) log('FAIL', 'browser errors', errors.join(' / '));
  await browser.close();
  console.log(`\n${results.filter((r) => r === 'PASS').length}/${results.length} passed`);
})();
