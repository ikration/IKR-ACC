import 'server-only';
import { q, Db, pool } from './db';

export async function audit(
  opts: { entity: string; entityId?: string | number | null; action: string; userId?: number | null; reason?: string | null; oldValues?: unknown; newValues?: unknown; ip?: string | null },
  db: Db = pool,
) {
  await q(
    `INSERT INTO audit_log(entity, entity_id, action, user_id, reason, old_values, new_values, ip)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [
      opts.entity,
      opts.entityId == null ? null : String(opts.entityId),
      opts.action,
      opts.userId ?? null,
      opts.reason ?? null,
      opts.oldValues === undefined ? null : JSON.stringify(opts.oldValues),
      opts.newValues === undefined ? null : JSON.stringify(opts.newValues),
      opts.ip ?? null,
    ],
    db,
  );
}

/** Only the keys whose values changed. */
export function diff(oldObj: Record<string, any>, newObj: Record<string, any>) {
  const o: Record<string, any> = {}, n: Record<string, any> = {};
  for (const k of Object.keys(newObj)) {
    if (JSON.stringify(oldObj?.[k]) !== JSON.stringify(newObj[k])) {
      o[k] = oldObj?.[k] ?? null;
      n[k] = newObj[k];
    }
  }
  return { old: o, new: n };
}
