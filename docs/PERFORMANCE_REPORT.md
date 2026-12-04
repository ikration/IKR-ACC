# Speed, loading feedback and reliability: delivery report

This release makes the portal faster, gives feedback on every click, and protects financial entries from being
submitted twice. It keeps the existing data, formulas, workflows and the orange theme.

## 1. Main problems found

| Problem | Where | Effect |
|---|---|---|
| Every entries list loaded up to 500 rows with a per-row sub-query for partner shares | `lib/queries.ts` | 735 KB pages, ~0.5–1 s per list |
| No pagination anywhere (entries, project tabs, approvals, bank/cash ledgers) | pages | A ledger page rendered all 7,800 lines of a busy account |
| Each page checked the session in 4 sequential database round trips, and did it twice (layout and page) | `lib/auth.ts` | 8 round trips before any data |
| Settings and master data (projects, clients, partners, accounts, heads) read from the database on every page | `lib/settings.ts`, `lib/queries.ts` | Extra round trips on every request |
| Partner settlement used six correlated sub-queries per partner; project totals counted pending entries per project | `lib/ledger.ts` | Slow dashboard and project pages |
| Dashboard receivables were built by downloading every sale/receipt and looping in Node | `lib/ledger.ts` | Grows with history |
| Dashboard waited for every query before showing anything | `(app)/page.tsx` | Blank page until the slowest widget |
| A project page computed totals and settlement for every tab, not only Overview | `projects/[id]` | Wasted work on each tab click |
| No `loading.tsx` anywhere: a click on a link showed nothing until the server finished | all routes | "Nothing happens when I click" |
| Buttons in server forms had no busy state; double clicks could submit twice | all forms | Duplicate submissions possible |
| Approve/Reject reloaded the whole page | approvals | ~1–1.6 s per approval |
| Unexpected server errors went to a generic error page; success/failure messages were plain banners | `lib/actionkit.ts` | Errors easy to miss |
| Excel import inserted row by row (5 round trips per row) and could run twice if clicked twice | `lib/importer.ts` | 30+ s on a slow link; duplicate import risk |
| A backup helper made the build bundle the whole project into every server function | `lib/scheduler.ts` | Larger functions, slower cold starts |
| Missing indexes for date sort, partner, paid-by, type, text search | schema | Sequential scans as data grows |
| Non-numeric ids in URLs (e.g. `/entries/abc`) caused a database error instead of "not found" | `[id]` pages | 500 errors in the log |

## 2. Root causes of the slowness

1. **Round trips, not query cost.** Almost every query runs in under 20 ms, but pages issued 8–15 of them one after
   another. On Vercel each round trip to Neon costs 1–5 ms in the same region and 80–150 ms across regions, so a
   page cost from 0.3 s to over 1.5 s. The fix reduces and parallelises round trips.
2. **Too much data per page**: 500-row lists with nested share sub-queries.
3. **No instant feedback**: without loading states, any wait felt like a broken button.

## 3. What changed (files)

| Area | Files |
|---|---|
| Global feedback (progress bar, busy buttons, toasts, "Still working…", slow-request reporting) | `components/Feedback.tsx`, `components/toast.ts`, `app/feedback.css`, `app/layout.tsx` |
| Skeletons for every page and tab | `app/(app)/**/loading.tsx`, `components/ui.tsx` (`SkeletonPage`, `SkeletonCards`, `SkeletonTable`) |
| Error boundary with Retry | `app/(app)/error.tsx` |
| Optimistic approve/reject | `components/ApprovalQueue.tsx`, `entries/actions.ts` (`decideAction`), `approvals/page.tsx` |
| Pagination, server search and sort | `lib/queries.ts` (`pageTxns`), `components/ui.tsx` (`Pager`, sortable headers), `entries/page.tsx`, `projects/[id]/page.tsx`, `approvals/page.tsx`, `accounts/[id]/page.tsx` + `lib/ledger.ts` (`accountLedgerPage`) |
| Debounced search, soft navigation for filters | `components/FilterForm.tsx`, `components/Filters.tsx` |
| Database totals and fewer queries | `lib/ledger.ts`, `(app)/page.tsx` (independent sections) |
| Session check in one query, memoised per request | `lib/auth.ts` |
| Master-data and settings cache with admin invalidation | `lib/cache.ts`, `lib/settings.ts`, `lib/queries.ts`, `admin/actions.ts`, `lib/importer.ts` |
| Duplicate-submission protection | `lib/txn.ts`, `components/EntryForm.tsx`, `lib/importer.ts`, `import/actions.ts`, migration 005 |
| Request and slow-query logging | `lib/reqlog.ts`, `lib/db.ts`, `api/perf/route.ts`, `admin/performance/page.tsx` |
| Real error messages | `lib/actionkit.ts` (`errorMessage`), `entries/actions.ts`, `(auth)/actions.ts`, `api/reports/[name]/route.ts` |
| Indexes and log table | `db/migrations/004_performance.sql`, rollback in `db/rollback/004_005_down.sql` |
| Build | `next.config.ts` (compression explicit), `lib/scheduler.ts` (no whole-project tracing) |

## 4. Database indexes added (migration 004)

Existing before: `(project_id, type, status)`, `account_id`, `to_account_id`, `status`, unique recurring.

Added: `transactions(project_id)`, `(type)`, `(txn_date)`, `(txn_date, serial_no, id)` (the default list order, so a page of
50 is read straight from the index: 0.2 ms), `(status, txn_date)`, `(partner_id)`, `(paid_by, partner_id)`, `(client_id)`,
`(head_id)`, `(created_by, status)`, partial `(project_id) WHERE status='pending'`, `transaction_shares(partner_id)`,
`sessions(user_id)`, `user_projects(user_id)`, and trigram indexes on `particular` and `comments` for "contains" search.
Plans were checked with `EXPLAIN ANALYZE` on 20,000 entries.

## 5. API and query optimisations

- Lists: one page of 50 is selected first, then names are joined only for those 50 rows (JOINs, no per-row queries).
  Count, totals and the page run in parallel. Footers show totals over **all** matching rows, computed in SQL.
- Search covers particular, comments, method, customer, project (name/code), partner, account, head, type, entry
  number and date (`dd/mm/yyyy` or `yyyy-mm-dd`). Sort by date, amount or number, ascending or descending.
- Partner settlement: one grouped pass over entries and one over shares instead of 6 sub-queries per partner.
- Dashboard: six independent sections, each with its own skeleton; company balance (with bank and cash split) first.
- Bank/cash ledger: running balance with a window `SUM()` in SQL, 50 lines per page.
- Session check: 1 query instead of 4, once per request instead of twice.
- Master data and settings: cached once and shared, refreshed immediately when an admin saves a project, client,
  partner, account, head or setting, or after an import. Balances and approval statuses are never cached.
- Project tabs load only when opened. Table row links no longer prefetch (a 50-row page used to fire 50+ background requests).
- Approve/Reject: a single atomic statement (status + audit row) instead of 5 round trips; the full checks still run
  when the fast path does not apply and explain why.
- Login: independent writes run together.
- Excel import: rows inserted in batches (3 statements for the whole workbook instead of ~5 per row).

All totals were compared old vs new on 20,000 entries and on the real Xoom workbook: settlement, project totals,
receivables and ledgers are identical (including project-restricted users and date filters).

## 6. Loading feedback and toasts

- **Every** submit button (no per-form code) is disabled at once and shows a spinner and the action:
  Signing in…, Saving…, Updating…, Approving…, Rejecting…, Voiding…, Deleting…, Importing…, Reading workbook…,
  Preparing export…, Processing transfer…, Reconciling…, and so on. A second click is ignored. The button is
  restored only when the server has answered.
- Thin progress bar at the top whenever any request runs (several at once supported; it ends when the last one does,
  including streamed pages).
- Toasts: green on success, red with the server's message on failure. Network failures and HTTP errors also show a
  red toast. Messages that carry a link (password reset links) also stay on the page so they can be copied.
- Skeleton cards and rows for every page, tab, table and dashboard section; the layout stays in place.
- After 10 seconds: "Still working…" with **Retry** (reloads the page; it never re-sends a financial action) and
  **Keep waiting**. It disappears when the answer arrives.
- Approve/Reject: the row changes at once (with a spinner), is kept when the server confirms, and is restored with a
  red toast if the server refuses (e.g. someone else already decided it). Balances change only after confirmation.
- Exports download in the background with the busy state and a toast, or the real error.

## 7. Security and data protection

- **Duplicate-submission protection.** Each entry form carries a one-time key; the server creates at most one entry
  per key and user (a double click, refresh or retry after a timeout returns the entry already created). Approve,
  reject and void are idempotent (a repeat finds the entry already decided and does nothing). Move requests are keyed
  per source entry. An import batch is claimed inside its transaction, so it can never be imported twice.
  Transfers are entries and use the same protection.
- Maker-checker rules stay server-side in `lib/txn.ts` (makers create and edit their own pending/rejected entries;
  checkers cannot decide their own; rejection and void need a reason; only admins void; approved entries cannot be
  edited or deleted, also enforced by database triggers). The fast approve path applies the same rules in SQL.
- Every decision still writes the audit row (user, action, time, old/new values, reason, entry id).
- Error messages shown to users never include SQL, credentials or stack traces; details go to the server log only.
- The request log records method, path, status, duration, database time and query count, and a request ID; never
  form contents, passwords or tokens.

## 8. Financial accuracy (Xoom Assets Tracker)

The real Xoom workbook was imported into a fresh database with the new code and `npm run verify:xoom` run:
all checks pass — Sales 10,830.00; earnings 5,865.00 / 4,965.00; Purchase + Expenses 3,855.62; cost share
1,927.81 / 1,927.81; personal costs 459.55 / 3,396.06; total due 4,396.74 / 6,433.26; balance to pay 0.00 / 0.00;
ADCB project balance 0.00. The batched import produces exactly the same rows and shares as the row-by-row import
(checksums of all entries and shares match).

## 9. Functional tests (27 checks, all pass, no browser errors)

Login; dashboard; open project; every project tab; create sale, receipt, purchase, expense, undistributed,
withdrawal and capital (each with busy button and green toast); same form submitted 3 times creates 1 entry; edit a
pending entry; approve from the queue (optimistic); reject with reason; maker sees no approve button; void with
reason; debounced search and filters; pagination and sorting; Excel export; PDF export; Excel import (preview, then
import, batch marked committed); bank ledger; partner statement; audit log has create/edit/approve/reject/void;
non-admin blocked from admin pages; performance page. Also tested: rollback of an optimistic approval when the
server refuses (red toast, row restored) and "Still working…" on a deliberately slowed database (shown at 10.4 s,
gone when the page arrived).

## 10. Measured performance

Measured in a real browser (Chromium) against a production build (`next build && next start`) with 20,000 entries,
with an artificial delay between the app and the database: **+20 ms** per round trip (typical for a Vercel function
and Neon in nearby regions) and **+100 ms** (different regions). Median of 5–7 runs. Times are until the data is on
screen (or, for Approve, until the server has confirmed it), not until a spinner appears.

| Screen / action | Before (+20 ms) | After (+20 ms) | Before (+100 ms) | After (+100 ms) | Target |
|---|---:|---:|---:|---:|---:|
| Login (to dashboard shown) | 0.46 s | **0.29 s** | 1.48 s | **0.60 s** | < 1 s |
| Dashboard | 0.26 s | **0.15 s** | 0.73 s | **0.61 s**¹ | < 1 s |
| Project page | 0.28 s | **0.17 s** | 0.92 s | **0.40 s** | < 1 s |
| Project tab switch | 0.49 s | **0.40 s**² | 1.12 s | **0.55 s** | < 1 s |
| Entries list | 0.52 s | **0.17 s** | 1.03 s | **0.32 s** | < 1 s |
| Search in entries | 0.58 s | **0.26 s** | 1.13 s | **0.34 s** | < 1 s |
| Approve one entry (confirmed) | 0.51 s | **0.15 s** | 1.63 s | **0.30 s** | < 1 s |
| Entries page size | 735 KB | 161 KB | | | |

¹ Sections appear one by one; the company balance shows first (about 0.32 s), the median of the last section is shown.
² Includes React's fixed 0.3 s pacing between a skeleton and its content.
"Before" is the previous version with the new indexes already in the database; with the old indexes the previous
version measured 0.49 / 0.27 / 0.27 / 0.63 / 1.03 s (login / dashboard / project / entries / approve, +20 ms).

Server-side (from the request log, +20 ms): approve 47 ms with 2 queries; login 151 ms with 4 queries.

### Slowest endpoints

Before (+100 ms): approve 1.63 s, login 1.48 s, search 1.13 s, project tab 1.12 s, entries list 1.03 s, project page
0.92 s, Excel import of 72 rows over 30 s. After: nothing over 1 second in these tests (slowest: login 0.60 s,
dashboard 0.61 s); the 72-row import takes under a second.

In production, **Admin → Performance** lists every page load, action, API call or query that took over 1 second,
grouped and sorted slowest first (from the browser's own timing and from the server).

## 11. Remaining known items

- Measurements here are on a local copy with simulated network delay, not on the live Vercel deployment. After
  deploying, open Admin → Performance after a day of use to see real slow spots.
- Make sure the Vercel function region matches the Neon region (README, Deploy step 3). With mismatched regions
  each round trip costs ~100 ms or more, which this release tolerates but cannot remove.
- A Vercel cold start (first request after idle) adds time that no code change removes.
- "Retry" reloads the page; it does not re-send an action, by design.

## 12. Migrations, backup, deployment

**Before merging:** take a backup. In GitHub: Actions → *Database backup* → *Run workflow* (or create a Neon branch
of production in the Neon console, which is instant). Check the run finished and the artifact exists.

**Migrations** run automatically on deploy (`vercel-build` runs `scripts/migrate.mjs`). Both are additive:
- `004_performance.sql`: indexes, `pg_trgm` extension, new `perf_log` table.
- `005_idempotency.sql`: one nullable column `transactions.request_key` and a unique partial index.

No existing row, id or relationship is changed. Index creation on the current data size takes seconds.

**Rollback:** run `db/rollback/004_005_down.sql` with psql, then redeploy the previous commit.

**Environment variables:** no new required ones. Optional: `SLOW_QUERY_MS` (default 1000) for the slow-query log.

**Data preserved:** the changes add indexes, a log table and a nullable column; the Xoom totals match exactly.
