import type { ReportParams } from './reports';
import { periodRange } from './period';
const int = (v: string | null) => (v && /^\d+$/.test(v) ? Number(v) : undefined);
const date = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);

/** Report filters from a query string. `period=this-month` (etc., see lib/period) fills from/to when they are not given. */
export function readParams(get: (k: string) => string | null): ReportParams {
  const st = get('status');
  const pr = periodRange(get('period') ?? '');
  const from = date(get('from')), to = date(get('to'));
  return {
    from: from ?? (to ? undefined : pr?.from), to: to ?? (from ? undefined : pr?.to), projectId: int(get('project')), clientId: int(get('client')), headId: int(get('head')),
    partnerId: int(get('partner')), accountId: int(get('account')), status: st === 'open' || st === 'pending' ? st : 'approved',
  };
}
