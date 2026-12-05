/**
 * Seeds master data: roles, the default admin, partners, ADCB + Cash accounts, heads, clients, projects, settings.
 * Safe to run more than once.  Usage: npm run db:seed  [-- --xoom-testcase]
 *   --xoom-testcase  also loads placeholder Xoom entries built from the test-case figures (until the real workbook is imported)
 */
import './_boot';
import { pool, q, q1, tx } from '../src/lib/db';
import { hashPassword } from '../src/lib/passwords';
import { DEFAULT_SETTINGS } from '../src/lib/settings';
import { insertTxn } from '../src/lib/txn';

async function main() {
  await tx(async (c) => {
    for (const [code, name, desc] of [
      ['admin', 'Admin', 'Manages users, projects, accounts, partners, heads, settings; can void approved entries'],
      ['checker', 'Checker', 'Approves or rejects pending entries (never their own)'],
      ['maker', 'Maker', 'Creates entries; edits/deletes own pending or rejected entries'],
      ['viewer', 'Viewer', 'Read-only access to dashboard and reports'],
    ]) {
      await q('INSERT INTO roles(code,name,description) VALUES ($1,$2,$3) ON CONFLICT (code) DO NOTHING', [code, name, desc], c);
    }

    const email = (process.env.SEED_ADMIN_EMAIL || 'admin@ikr.local').toLowerCase();
    let admin = await q1<any>('SELECT id FROM users WHERE email=$1', [email], c);
    if (!admin) {
      admin = await q1<any>(
        `INSERT INTO users(email,name,password_hash,must_change_password) VALUES ($1,'Administrator',$2,true) RETURNING id`,
        [email, await hashPassword(process.env.SEED_ADMIN_PASSWORD || 'ChangeMe!2026')], c,
      );
      await q(`INSERT INTO user_roles(user_id, role_id) SELECT $1, id FROM roles WHERE code='admin'`, [admin.id], c);
      console.log('created admin', email);
    }

    const partners = [
      ['Husain Kagi', 'Kagi', ['kagi', 'husain kagi', 'hk']],
      ['Husain Mahidpurwala', 'Husain M', ['husain m', 'mahidpurwala', 'husain mahidpurwala', 'hm']],
    ] as const;
    let order = 1;
    for (const [name, short, aliases] of partners) {
      const ex = await q1('SELECT id FROM partners WHERE name=$1', [name], c);
      if (!ex) await q('INSERT INTO partners(name, short_name, aliases, sort_order) VALUES ($1,$2,$3,$4)', [name, short, aliases, order], c);
      order++;
    }

    await q(`INSERT INTO accounts(name, kind, bank_name, opening_balance, opening_date, aliases)
             VALUES ('ADCB','bank','Abu Dhabi Commercial Bank',0,'2024-01-01','{adcb,bank,company bank}') ON CONFLICT (name) DO NOTHING`, [], c);
    await q(`INSERT INTO accounts(name, kind, opening_balance, opening_date, aliases)
             VALUES ('Cash','cash',0,'2024-01-01','{cash,petty cash}') ON CONFLICT (name) DO NOTHING`, [], c);

    for (const h of ['Sale', 'Service', 'Goods Sale']) await q(`INSERT INTO heads(name,category) VALUES ($1,'sale') ON CONFLICT DO NOTHING`, [h], c);
    for (const h of ['Purchase Cloud for Customer', 'Web Services', 'Backend Services', 'Mail Service Charges', 'Platform Registration Fees',
      'Software Subscription', 'Goods Purchase (Trading)', 'Social Media Exp', 'Domain & Hosting', 'Bank Charges', 'Office & Admin', 'Travel', 'Miscellaneous']) {
      await q(`INSERT INTO heads(name,category) VALUES ($1,'cost') ON CONFLICT DO NOTHING`, [h], c);
    }

    for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
      await q('INSERT INTO settings(key,value) VALUES ($1,$2) ON CONFLICT (key) DO NOTHING', [k, JSON.stringify(v)], c);
    }

    const clients: Record<string, string | null> = {
      'Xoom Assets Tracker': 'Xoom Delivery Services L.L.C.',
      'Ikration Teambook': null,
      'Qix Web Portal': 'Qix',
      'Hyperion ERP': null,
    };
    const codes: Record<string, string> = { 'Xoom Assets Tracker': 'XOOM', 'Ikration Teambook': 'TEAMBOOK', 'Qix Web Portal': 'QIX', 'Hyperion ERP': 'HYPERION' };
    const partnerRows = await q<any>('SELECT id FROM partners ORDER BY sort_order', [], c);
    for (const [proj, client] of Object.entries(clients)) {
      let clientId: number | null = null;
      if (client) {
        await q('INSERT INTO clients(name) VALUES ($1) ON CONFLICT (name) DO NOTHING', [client], c);
        clientId = (await q1<any>('SELECT id FROM clients WHERE name=$1', [client], c)).id;
      }
      const ex = await q1('SELECT id FROM projects WHERE name=$1', [proj], c);
      if (!ex) {
        const p = await q1<any>('INSERT INTO projects(code,name,client_id) VALUES ($1,$2,$3) RETURNING id', [codes[proj], proj, clientId], c);
        for (const pr of partnerRows) {
          await q('INSERT INTO project_partner_shares(project_id, partner_id, sales_pct, cost_pct) VALUES ($1,$2,50,50)', [p.id, pr.id], c);
        }
      }
    }
  });

  if (process.argv.includes('--xoom-testcase')) await seedXoomTestCase();
  console.log('seed complete');
}

/**
 * Placeholder Xoom entries reproducing the test-case figures (Sales 10,830; Kagi 5,865 / Husain M 4,965;
 * costs 3,855.62 paid personally 459.55 / 3,396.06; both partners fully withdrawn).
 * Clearly tagged so they can be replaced by importing the real workbook (Import page → "Replace existing entries").
 */
async function seedXoomTestCase() {
  const TAG = 'Seeded from test-case figures (replace with workbook import)';
  await tx(async (c) => {
    const p = await q1<any>(`SELECT * FROM projects WHERE code='XOOM'`, [], c);
    const exists = await q1(`SELECT 1 FROM transactions WHERE project_id=$1 LIMIT 1`, [p.id], c);
    if (exists) { console.log('Xoom already has entries; skipping test-case seed'); return; }
    const admin = await q1<any>(`SELECT u.id FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id WHERE r.code='admin' ORDER BY u.id LIMIT 1`, [], c);
    const [kagi, hm] = await q<any>('SELECT id FROM partners ORDER BY sort_order', [], c);
    const adcb = await q1<any>(`SELECT id FROM accounts WHERE name='ADCB'`, [], c);
    const sale = await q1<any>(`SELECT id FROM heads WHERE name='Sale' AND category='sale'`, [], c);
    const cloud = await q1<any>(`SELECT id FROM heads WHERE name='Purchase Cloud for Customer'`, [], c);
    const meta = { status: 'approved', imported: true, tag: TAG, created_by: admin.id, approved_by: admin.id, approved_at: new Date() };
    const base = { project_id: p.id, client_id: null, head_id: null, paid_by: null, partner_id: null, method: null, account_id: null,
      to_account_id: null, currency: 'AED', foreign_amount: null, exchange_rate: null, comments: null };
    const split = (amt: number, a: number, b: number) => [
      { partner_id: kagi.id, share_pct: a, amount: (amt * a) / 100 },
      { partner_id: hm.id, share_pct: b, amount: (amt * b) / 100 },
    ];
    // Sales: 4,500 at 60/40 + 6,330 at 50/50 = 10,830 → Kagi 5,865, Husain M 4,965
    await insertTxn(c, { ...base, type: 'sale', txn_date: '2025-01-15', particular: 'Xoom sales (test-case total, 60/40 split)', client_id: p.client_id, head_id: sale.id, amount: 4500 }, split(4500, 60, 40), meta);
    await insertTxn(c, { ...base, type: 'sale', txn_date: '2025-06-15', particular: 'Xoom sales (test-case total, 50/50 split)', client_id: p.client_id, head_id: sale.id, amount: 6330 }, split(6330, 50, 50), meta);
    await insertTxn(c, { ...base, type: 'receipt', txn_date: '2025-07-01', particular: 'Receipts from client (test-case total)', client_id: p.client_id, account_id: adcb.id, amount: 10830 }, [], meta);
    // Costs paid personally. Unrounded amounts as Excel would hold them (displayed 459.55 / 3,396.06; total 3,855.62)
    await insertTxn(c, { ...base, type: 'purchase', txn_date: '2025-07-31', particular: 'Costs paid by Husain Kagi (test-case total)', head_id: cloud.id, paid_by: 'partner', partner_id: kagi.id, method: 'Enbd CC', amount: 459.5525 }, split(459.5525, 50, 50), meta);
    await insertTxn(c, { ...base, type: 'purchase', txn_date: '2025-07-31', particular: 'Costs paid by Husain M (test-case total)', head_id: cloud.id, paid_by: 'partner', partner_id: hm.id, method: 'Enbd CC', amount: 3396.064 }, split(3396.064, 50, 50), meta);
    await insertTxn(c, { ...base, type: 'withdrawal', txn_date: '2025-08-05', particular: 'Withdrawal (test-case total)', partner_id: kagi.id, account_id: adcb.id, amount: 4396.74 }, [], meta);
    await insertTxn(c, { ...base, type: 'withdrawal', txn_date: '2025-08-05', particular: 'Withdrawal (test-case total)', partner_id: hm.id, account_id: adcb.id, amount: 6433.26 }, [], meta);
    console.log('seeded Xoom test-case placeholder entries');
  });
}

main().then(() => pool.end()).catch((e) => { console.error(e); process.exit(1); });
