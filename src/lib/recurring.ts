import 'server-only';
import { q, tx } from './db';
import { audit } from './audit';
import { normalise, insertTxn, type EntryInput } from './txn';
import { getSettings } from './settings';
import { fmtDate } from './format';

/** "Monthly AMC Charges - {month}" → "Monthly AMC Charges - Dec-26" */
export const fillTemplate = (s: string | null, period: string) =>
  (s || '').replace(/\{month\}/gi, fmtDate(`${period}-01`).slice(3)).replace(/\{year\}/gi, period.slice(0, 4));

/**
 * Creates this month's PENDING draft for every active template whose day has come.
 * Idempotent: one draft per template per month (unique index on recurring_id + period).
 */
export async function runRecurring(now = new Date()): Promise<{ created: number; errors: string[] }> {
  const dubai = new Date(now.getTime() + 4 * 3600 * 1000);
  const period = dubai.toISOString().slice(0, 7);
  const day = dubai.getUTCDate();
  const templates = await q<any>(`SELECT * FROM recurring_templates WHERE active AND day_of_month <= $1 AND (last_period IS NULL OR last_period < $2)`, [day, period]);
  const rates = (await getSettings()).exchange_rates;
  let created = 0;
  const errors: string[] = [];
  for (const t of templates) {
    try {
      await tx(async (c) => {
        const d = t.data;
        const input: EntryInput = {
          type: d.type, project_id: d.project_id ?? null, txn_date: `${period}-${String(t.day_of_month).padStart(2, '0')}`,
          particular: fillTemplate(d.particular, period), client_id: d.client_id ?? null, head_id: d.head_id ?? null,
          currency: d.currency || 'AED', foreign_amount: d.foreign_amount ?? null, exchange_rate: d.currency && d.currency !== 'AED' ? (d.exchange_rate || rates[d.currency] || null) : null,
          amount: d.amount ?? 0, paid_by: d.paid_by ?? null, partner_id: d.partner_id ?? null, method: d.method ?? null,
          account_id: d.account_id ?? null, to_account_id: null, comments: d.comments ?? null, shares: [],
        };
        const { row, shares } = await normalise(input, c);
        const exists = await q('SELECT 1 FROM transactions WHERE recurring_id=$1 AND recurring_period=$2', [t.id, period], c);
        if (!exists.length) {
          const id = await insertTxn(c, row, shares, { status: 'pending', created_by: t.created_by, recurring_id: t.id, recurring_period: period });
          await audit({ entity: 'transaction', entityId: id, action: 'create', userId: t.created_by, reason: `Recurring draft "${t.name}" for ${period}`, newValues: row }, c);
          created++;
        }
        await q('UPDATE recurring_templates SET last_period=$2 WHERE id=$1', [t.id, period], c);
      });
    } catch (e: any) {
      errors.push(`${t.name}: ${e.message}`);
    }
  }
  return { created, errors };
}
