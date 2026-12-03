import type { ReportParams } from './reports';
const int = (v: string | null) => (v && /^\d+$/.test(v) ? Number(v) : undefined);
const date = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);

export function readParams(get: (k: string) => string | null): ReportParams {
  const st = get('status');
  return {
    from: date(get('from')), to: date(get('to')), projectId: int(get('project')), clientId: int(get('client')), headId: int(get('head')),
    partnerId: int(get('partner')), accountId: int(get('account')), status: st === 'open' || st === 'pending' ? st : 'approved',
  };
}
