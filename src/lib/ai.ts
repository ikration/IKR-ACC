import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import type { User } from './types';
import { accountBalances, partnerSettlement, pendingCount, projectTotals, receivables } from './ledger';
import { canSeeCompany } from './perms';
import { lookups } from './queries';
import { getSettings } from './settings';
import { fmtAmt, r2, todayISO } from './format';
import type { EntryValues } from '@/components/EntryForm';

/**
 * The assistant is READ-ONLY. It never writes to the database: answers are text, and "write the entry in words"
 * only returns values that pre-fill the entry form, which a maker must save and a checker must approve.
 */

const MODEL = process.env.ANTHROPIC_MODEL || 'claude-opus-5-5';
export const aiEnabled = () => !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
let _client: Anthropic | null = null;
const client = () => (_client ??= new Anthropic());

/** A snapshot of the books the user is allowed to see (approved entries only). */
export async function booksSnapshot(u: User) {
  const company = canSeeCompany(u);
  const [projects, recv, settle, pending, accounts] = await Promise.all([
    projectTotals(u), receivables(u), partnerSettlement(u), pendingCount(u), company ? accountBalances() : Promise.resolve([]),
  ]);
  const perProject = await Promise.all(projects.map(async (p) => ({ project: p.name, settlement: (await partnerSettlement(u, { projectId: p.project_id })).rows.map((r) => ({ partner: r.partner, earnings: r2(r.earnings), cost_share: r2(r.cost_share), personal_invested: r2(r.personal_invested), total_due: r2(r.total_due), withdrawn: r2(r.withdrawn), balance_to_pay: r2(r.balance), undistributed: r2(r.undistributed) })) })));
  return {
    currency: 'AED', today: todayISO(), note: 'Only approved entries are counted.',
    pending_entries: pending,
    bank_and_cash: company ? accounts.map((a) => ({ account: a.name, kind: a.kind, balance: r2(a.balance), unreconciled_entries: a.unreconciled })) : 'not visible to this user',
    projects: projects.map((p) => ({ project: p.name, client: p.client, status: p.status, sales: r2(p.sales), received: r2(p.received), outstanding: r2(p.outstanding), purchase_cost: r2(p.purchase), expenses: r2(p.expense), net_profit: r2(p.net_profit), undistributed: r2(p.undistributed), cash_flow_balance: r2(p.cash_balance) })),
    receivables_by_client: recv.map((r) => ({ client: r.client, sales: r2(r.sales), received: r2(r.received), outstanding: r2(r.outstanding), days_0_30: r2(r.b0_30), days_31_60: r2(r.b31_60), days_61_90: r2(r.b61_90), days_over_90: r2(r.b90) })),
    partners_all_projects: settle.rows.map((r) => ({ partner: r.partner, earnings: r2(r.earnings), cost_share: r2(r.cost_share), paid_personally: r2(r.paid_personally), capital: r2(r.capital), total_due: r2(r.total_due), withdrawn: r2(r.withdrawn), balance_to_pay: r2(r.balance), undistributed_awaiting_decision: r2(r.undistributed) })),
    partner_settlement_by_project: perProject,
  };
}

const SYSTEM_QA = `You answer questions about the accounts of a two-partner software services firm in the UAE. Base currency AED.
Use only the JSON snapshot of the books provided in the conversation. If the answer is not in the snapshot, say so and suggest which report or page in the portal would show it.
Settlement rules: Earnings = sales x partner share; Cost share = (purchase + expenses) x cost share; Net = Earnings - Cost share; Personal invested = costs the partner paid personally + capital; Total due = Net + Personal invested; Balance to pay = Total due - Withdrawn. A negative balance to pay means the partner has been paid more than is due. Undistributed expenses are not yet agreed and are excluded.
Reply in plain English, briefly, with amounts as AED 1,234.56. You cannot create, change or approve entries; if asked to, explain that a maker must use the New entry form and a checker must approve it.`;

export async function askBooks(u: User, history: { role: 'user' | 'assistant'; content: string }[], question: string): Promise<string> {
  const snap = await booksSnapshot(u);
  if (!aiEnabled()) return offlineAnswer(question, snap);
  const msg = await client().beta.messages.create({
    model: MODEL,
    max_tokens: 4000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low' },
    system: SYSTEM_QA,
    messages: [
      { role: 'user', content: `Snapshot of the books (JSON):\n${JSON.stringify(snap)}` },
      { role: 'assistant', content: 'Thanks, I have the snapshot. What would you like to know?' },
      ...history.slice(-8),
      { role: 'user', content: question.slice(0, 2000) },
    ],
  });
  if (msg.stop_reason === 'refusal') return 'Sorry, I cannot answer that one.';
  return msg.content.map((b) => (b.type === 'text' ? b.text : '')).join('').trim() || 'No answer.';
}

const EntrySchema = z.object({
  type: z.enum(['sale', 'receipt', 'purchase', 'expense', 'undistributed', 'withdrawal', 'capital', 'transfer']),
  txn_date: z.string().nullable().describe('YYYY-MM-DD'),
  project_id: z.number().int().nullable(),
  client_id: z.number().int().nullable(),
  head_id: z.number().int().nullable(),
  particular: z.string().nullable(),
  currency: z.string().describe('3-letter code, AED if none given'),
  amount_in_currency: z.number().nullable(),
  paid_by: z.enum(['partner', 'company']).nullable(),
  partner_id: z.number().int().nullable(),
  method: z.string().nullable(),
  account_id: z.number().int().nullable(),
  to_account_id: z.number().int().nullable(),
  comments: z.string().nullable(),
});

export async function draftEntry(u: User, text: string): Promise<{ values: EntryValues; via: 'ai' | 'offline' }> {
  const [lk, st] = await Promise.all([lookups(u), getSettings()]);
  let raw: z.infer<typeof EntrySchema> | null = null;
  let via: 'ai' | 'offline' = 'offline';
  if (aiEnabled()) {
    const ref = {
      today: todayISO(),
      projects: lk.projects.map((p: any) => ({ id: p.id, name: p.name, client_id: p.client_id })),
      clients: lk.clients.map((c: any) => ({ id: c.id, name: c.name })),
      heads: lk.heads.filter((h: any) => h.active).map((h: any) => ({ id: h.id, name: h.name, category: h.category })),
      partners: lk.partners.map((p: any) => ({ id: p.id, name: p.name, short_name: p.short_name })),
      accounts: lk.accounts.map((a: any) => ({ id: a.id, name: a.name, kind: a.kind })),
      currencies: Object.keys(st.exchange_rates), methods: st.methods,
    };
    const msg = await client().beta.messages.parse({
      model: MODEL,
      max_tokens: 4000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: betaZodOutputFormat(EntrySchema) },
      system: `Turn a short description of a bookkeeping transaction into entry-form fields for a UAE software firm's partner accounts.
Pick ids only from the reference lists; use null when unsure. Types: sale (invoice to client), receipt (money received from client), purchase (cost bought for a client project, e.g. cloud), expense (other cost), undistributed (cost a partner paid that is not yet agreed to be shared), withdrawal (company pays a partner), capital (partner invests), transfer (between company accounts).
"Paid on <card> by <partner>" means paid_by=partner with that method. Cloud hosting for a client is usually a purchase with head "Purchase Cloud for Customer". If a month is named for a monthly service, put it in the particular text; use today's date unless a date is given.`,
      messages: [{ role: 'user', content: `Reference lists (JSON): ${JSON.stringify(ref)}\n\nTransaction: ${text.slice(0, 1000)}` }],
    });
    if (msg.stop_reason !== 'refusal' && msg.parsed_output) { raw = msg.parsed_output; via = 'ai'; }
  }
  if (!raw) raw = offlineDraft(text, lk, st);
  // validate every id against what this user may use
  const ok = (list: any[], id: number | null) => (id && list.some((x) => x.id === id) ? id : null);
  const cur = (raw.currency || 'AED').toUpperCase();
  const values: EntryValues = {
    type: raw.type, txn_date: raw.txn_date && /^\d{4}-\d{2}-\d{2}$/.test(raw.txn_date) ? raw.txn_date : todayISO(),
    project_id: ok(lk.projects, raw.project_id), client_id: ok(lk.clients, raw.client_id), head_id: ok(lk.heads, raw.head_id),
    particular: raw.particular, currency: st.exchange_rates[cur] ? cur : 'AED', paid_by: raw.paid_by, partner_id: ok(lk.partners, raw.partner_id),
    method: raw.method, account_id: ok(lk.accounts, raw.account_id), to_account_id: ok(lk.accounts, raw.to_account_id), comments: raw.comments,
  };
  if (values.currency === 'AED') values.amount = raw.amount_in_currency;
  else { values.foreign_amount = raw.amount_in_currency; values.exchange_rate = st.exchange_rates[values.currency!]; }
  return { values, via };
}

/* ---------- offline fallbacks (no API key configured) ---------- */

function offlineAnswer(question: string, s: Awaited<ReturnType<typeof booksSnapshot>>): string {
  const t = question.toLowerCase();
  const lines: string[] = [];
  if (/owe us|receiv|outstanding|client.*(owe|pay)|debtor/.test(t)) {
    const owing = s.receivables_by_client.filter((r) => r.outstanding > 0.004);
    lines.push(owing.length ? 'Clients who owe money:\n' + owing.map((r) => `• ${r.client}: AED ${fmtAmt(r.outstanding)} (sales ${fmtAmt(r.sales)}, received ${fmtAmt(r.received)})`).join('\n') : 'No client owes money right now.');
  }
  if (/partner|owe .*(partner|kagi|husain)|balance to pay|we owe|withdraw/.test(t)) {
    lines.push('Balance to pay each partner (all projects):\n' + s.partners_all_projects.map((p) => `• ${p.partner}: AED ${fmtAmt(p.balance_to_pay)} (total due ${fmtAmt(p.total_due)}, withdrawn ${fmtAmt(p.withdrawn)})`).join('\n') + '\nA negative figure means the partner has drawn more than is due.');
  }
  if (/bank|cash|balance|adcb/.test(t) && Array.isArray(s.bank_and_cash)) {
    lines.push('Bank and cash balances:\n' + s.bank_and_cash.map((a) => `• ${a.account}: AED ${fmtAmt(a.balance)}`).join('\n'));
  }
  if (/profit|sales|project/.test(t)) {
    lines.push('Projects:\n' + s.projects.map((p) => `• ${p.project}: sales ${fmtAmt(p.sales)}, costs ${fmtAmt(p.purchase_cost + p.expenses)}, net profit ${fmtAmt(p.net_profit)}`).join('\n'));
  }
  if (/pending|approv/.test(t)) lines.push(`${s.pending_entries} entr${s.pending_entries === 1 ? 'y is' : 'ies are'} waiting for approval.`);
  if (!lines.length) lines.push('The offline assistant understands questions about receivables, partner balances, bank/cash balances, project profit and pending approvals. Ask an admin to set ANTHROPIC_API_KEY to enable full plain-English answers.');
  return lines.join('\n\n');
}

function offlineDraft(text: string, lk: any, st: any): z.infer<typeof EntrySchema> {
  const t = text.toLowerCase();
  const find = (list: any[], keys: (x: any) => string[]) => list.find((x) => keys(x).some((k) => k && t.includes(k.toLowerCase())))?.id ?? null;
  const partner = find(lk.partners, (p) => [p.name, p.short_name, ...(p.aliases || [])]);
  const project = find(lk.projects, (p) => [p.name, p.name.split(' ')[0], p.code]);
  const amt = text.match(/(\d[\d,]*(?:\.\d+)?)\s*(usd|aed|inr|eur|gbp|sar|\$)?/i);
  const curMatch = text.match(/\b(usd|aed|inr|eur|gbp|sar)\b/i) || (text.includes('$') ? ['', 'USD'] : null);
  const type = /\b(invoice|sale|amc charge|billed)\b/.test(t) ? 'sale' : /\breceiv/.test(t) ? 'receipt' : /\bwithdr/.test(t) ? 'withdrawal' : /\binvest|capital\b/.test(t) ? 'capital'
    : /\btransfer(red)? from\b/.test(t) && /\bto\b/.test(t) && !partner ? 'transfer' : /\bundistributed|not agreed\b/.test(t) ? 'undistributed' : /cloud|hosting|server|domain/.test(t) ? 'purchase' : 'expense';
  const method = st.methods.find((m: string) => t.includes(m.toLowerCase())) ?? (t.match(/on ([a-z]+ cc)/)?.[1] ?? null);
  const head = /cloud|hosting/.test(t) ? find(lk.heads, (h) => (h.name.toLowerCase().includes('cloud') ? [h.name] : []))
    : /mail/.test(t) ? find(lk.heads, (h) => (h.name.toLowerCase().includes('mail') ? [h.name] : [])) : null;
  return {
    type: type as any, txn_date: null, project_id: project, client_id: null, head_id: head, particular: text.slice(0, 200),
    currency: (curMatch?.[1] || 'AED').toUpperCase(), amount_in_currency: amt ? Number(amt[1].replace(/,/g, '')) : null,
    paid_by: ['purchase', 'expense', 'undistributed'].includes(type) ? (partner ? 'partner' : 'company') : null, partner_id: partner, method,
    account_id: null, to_account_id: null, comments: null,
  };
}
