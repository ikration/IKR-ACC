import { invalidate, TAG } from '@/lib/cache';
import { pageTxns, type ListFilters } from '@/lib/queries';
import { createEntry } from '@/lib/txn';
import { autoApproves } from '@/lib/perms';
import { intParam, mobileUser, route } from '@/lib/mobileapi';
import { readEntry } from '@/lib/mobileentries';

const TYPES = ['sale', 'receipt', 'purchase', 'expense', 'undistributed', 'withdrawal', 'capital', 'transfer'];
const STATUSES = ['pending', 'approved', 'rejected', 'voided'];

/** One page (50) of entries: ?type=&status=&project=&text=&from=&to=&mine=1&page=&sort=date|amount|serial&dir=asc|desc */
export const GET = route('transactions', async (req) => {
  const u = await mobileUser();
  const sp = new URL(req.url).searchParams;
  const type = sp.get('type') ?? '';
  const status = sp.get('status') ?? '';
  const date = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
  const sort = sp.get('sort');
  const f: ListFilters = {
    type: TYPES.includes(type) ? type : undefined,
    status: STATUSES.includes(status) ? status : undefined,
    projectId: intParam(sp.get('project')),
    text: (sp.get('text') ?? '').trim().slice(0, 100) || undefined,
    from: date(sp.get('from')), to: date(sp.get('to')),
    createdBy: sp.get('mine') === '1' ? u.id : undefined,
    sort: sort === 'amount' || sort === 'serial' ? sort : 'date',
    dir: sp.get('dir') === 'asc' ? 'asc' : 'desc',
  };
  const pg = await pageTxns(u, f, intParam(sp.get('page')) ?? 1, { shares: sp.get('shares') === '1' });
  return pg;
});

/** Creates an entry (pending, or approved at once for an admin). */
export const POST = route('transactions:create', async (req) => {
  const u = await mobileUser();
  const { input, files, requestKey } = await readEntry(req);
  const id = await createEntry(u, input, files, {}, requestKey);
  invalidate(TAG.books);
  const approved = autoApproves(u);
  return {
    id, status: approved ? 'approved' : 'pending',
    message: approved ? 'Entry saved and approved. It counts in the balances now.' : 'Entry saved as PENDING. A checker must approve it before it counts.',
  };
});
