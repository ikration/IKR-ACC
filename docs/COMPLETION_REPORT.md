# IKR Accounts: making the portal usable day to day

This change follows the brief "the accounting portal is still not functional". It does not rebuild the app and
changes no accounting formula, and no data migration is needed. All numbers below were measured; nothing is estimated.

## 1. Why there was no Add Entry button

The seeded admin account has only the **Admin** role. The "+ New entry" link was shown only to users with the
**Maker** role, so the admin, often the only account in use, had no way to record anything.

What changed:

- **A "+ Add Entry" button in the top bar of every page.** It lists the 8 types (Sale, Receipt, Purchase Cost,
  Expense, Undistributed Expense, Withdrawal, Capital Invested, Bank/Cash Transfer). Each one opens the form with the
  fields for that type.
- **The same button on the working pages, with the context filled in:**
  - Project page: on each tab ("+ Add Sale", "+ Add Expense"…).
  - Bank/cash account page: that account is preselected.
  - Partner page: that partner is preselected.
  - Clients page: Sale and Receipt.
- **An admin without the Maker role** who clicks it gets a one-click "Add the Maker role to my account" button. The
  change is written to the audit log. Maker-checker still holds: nobody can approve an entry they created.
- **When no other user has the Checker role,** the form warns that saved entries will wait in Approvals until an
  admin gives someone that role.
- **A form opened from a project** now fills in that project's client. Before, the Receipt form failed validation
  because the client was empty.
- **Closed projects refuse new entries,** with a clear message. An admin can reopen the project on its Settings tab.

## 2. Why the live site is slow

This sandbox cannot reach the live site: the network policy blocks `*.vercel.app`. So I could not measure
production, and I don't claim any live figure.

PR 4 is deployed: Vercel reports a successful production deployment for the merge commit `a331d97`. What follows is
what the code and local measurements show.

**1. The app and the database are probably in different regions. This is the main cause.**

- Each page needs 2 to 4 sequential database round trips, and saving an entry needed about 13.
- Vercel functions run in `iad1` (Washington) unless the region is changed, and the README recommends a Neon
  database in Frankfurt or Mumbai for the UAE. Between those, one round trip takes 90 to 200 ms.
- Local tests with 100 ms added per round trip (below) show exactly the slowness described.
- **Settings → Performance** now measures this on the live server: the app's region, the database's region, one round
  trip, and the cost of opening a new connection. If the regions differ, it names the Vercel region to choose
  (for example `fra1`).
- **Fix (one setting):** Vercel → Project → Settings → Functions → Function Region → the region shown, then redeploy.

**2. Idle connections were closed after 5 seconds.**

- Every click after a short pause opened a new TLS connection to the database. That costs 3 to 4 round trips, so
  0.3 to 0.8 s across regions.
- They are now kept for 30 s. `attachDatabasePool` still closes them before the instance suspends.
- The time is configurable with `PG_IDLE_MS`.

**3. Every page view fetched all 13 menu pages in the background.**

- Next.js prefetches visible links. Each prefetch ran the layout on the server (session plus pending count), so one
  page view started 13 server requests that competed for the 3 database connections.
- Menu links now prefetch only when the pointer or keyboard reaches them.

**4. Saving an entry made 13 sequential database round trips.**

- It now makes 4, plus BEGIN and COMMIT:
  - One query reads the project, head, partner, accounts and default split.
  - The INSERT numbers the entry itself.
  - Duplicate submissions are stopped by the unique index (`ON CONFLICT DO NOTHING`) instead of a separate lock and
    lookup.
  - The shares and the audit record are written in one statement.
- Serial numbering still takes the same per-project, per-type lock.

**5. Neon cold start.** If the Neon compute is set to scale to zero, the first request after a pause also waits for
it to wake. The Performance page shows the new-connection time. This is a Neon setting and can't be changed from code.

## 3. Navigation and modules

The light sidebar follows the COUNT reference, keeping the IKR orange. It has 12 sections plus the existing AI
assistant:

| Section | Page |
|---|---|
| Dashboard | Company bank+cash, bank, cash, receivables, partner balances and pending approvals. Each section loads on its own. |
| Transactions | Every entry. Server-side pages of 50, newest first. Filters: text search (300 ms debounce), date, type, project, client, head, partner, **account (new)**, status. Actions per row by permission: View, Edit, Delete, Review, Void. **Export Excel** with the current filters. |
| Clients (new) | Sales, received and outstanding per client; projects per client. Admins add or edit clients here. |
| Projects | Project list. The new-project form takes the client and the sales/cost split. Each project has tabs Overview, Sales, Receipts, Purchase Cost, Expenses, Undistributed, Withdrawals, Capital Invested, **Partner Settlement (new tab)** and Settings. Settings covers the splits and close/reopen. |
| Bank & Cash | Balances. Each account's book now opens on the latest movements. |
| Partner Accounts | Settlement and per-partner statements. |
| Approvals | Maker-checker queue. |
| Reports | 8 reports, including the new **Transactions (all entries)** export. Excel and PDF. |
| Recurring Entries | Unchanged. |
| Import / Export | Excel import (admin) and every export in one place. |
| Users & Roles | Unchanged: roles and restricting a user to projects. |
| Settings (new) | Bank and cash accounts with opening balances, partners, expense and sales heads, company name, exchange rates, payment methods, security. Links to the Audit log and Performance. The old `/admin/setup` redirects here. |

## 4. Functional proof: workflows A to G against the database

`scripts/e2e/workflows.cjs` drives the real UI with three users (maker, checker, admin) on a test copy of the database
with 20,114 entries. Before and after each step it reads the balances with the app's own ledger functions, the ones
the pages use. **Result: 20 of 20 passed, no browser errors.** The earlier suite passes 27 of 27, including the Excel
import of the Xoom workbook.

| Check | Measured result |
|---|---|
| Add Entry on every main page | Present on 11 of 11 pages |
| Admin without Maker role | Role added in one click, audited, form opens |
| **A. Sale**: header menu, save, pending, approve | Pending sale not counted. After approval: sales +1000, Kagi earnings +600, Mahidpurwala +400 (60/40 split on the entry), client receivable +1000 |
| **B. Receipt** into ADCB | ADCB +400, client receivable −400, company total +400 |
| **C. Expense paid by a partner**, USD 100 at 3.6725 | AED 367.25 calculated. Kagi paid personally +367.25, Kagi cost share +183.63, ADCB and Cash unchanged, project costs +367.25 |
| **D. Expense paid by the company** from Cash | Cash −250, project costs +250, partner credit unchanged |
| **E. Withdrawal** from ADCB, started from the partner page | Kagi withdrawn +150, Kagi balance −150, ADCB −150 |
| **F. Transfer** ADCB to Cash, started from the bank page | ADCB −500, Cash +500, company total unchanged, shown in the cash book |
| Capital invested | Mahidpurwala capital +2000, ADCB +2000 |
| **G. Undistributed expense** | After approval: undistributed +80, cost share and balance unchanged. The move request changes nothing while pending. After its approval: undistributed −80, Mahidpurwala paid personally +80, cost share +40 |
| Reject with reason | Status rejected, balances unchanged |
| Maker and own entry | No Approve button. The server rule is unchanged: the approval UPDATE only matches entries made by someone else. |
| Void an approved receipt | ADCB −400, receivable +400, 3 audit records kept |
| Duplicate submission | 3 submissions, 1 entry |
| Search and filter | Text search, then account + type + status filter |
| Export | Transactions .xlsx (272 KB), partner settlement .xlsx |
| Import | Xoom workbook imported, totals match its Overview sheet (earlier suite) |
| Audit history | Shown on the entry page |
| Admin setup | New client. New project with a 70/30 sales and 60/40 cost split; a new sale defaults to 70/30. New bank account with an opening balance of 5000. New expense head. Project closed (new entry refused with a message) and reopened. |

**Xoom accuracy:** `npm run verify:xoom` on the real Xoom data passes every check: sales 10,830.00; earnings
5,865.00 and 4,965.00; costs 3,855.62; cost shares 1,927.81 each; paid personally 459.55 and 3,396.06; balances 0.00.

## 5. Timings

These are real-browser medians of 5 runs on a production build with 20,114 entries. The database was reached
through a proxy that adds latency to every round trip, to show the same region (+20 ms) and different regions
(+100 ms).

- "Server" and "DB" come from the app's own request log.
- The frontend share is roughly the browser time minus the server time.
- "Save entry" runs from the click to the green "saved" toast. The toast now appears as soon as the server confirms,
  without waiting for the next page to draw.

| Action | Browser, +20 ms | Server / DB, +20 ms | Browser, +100 ms | Server / DB, +100 ms |
|---|---|---|---|---|
| Login | 0.29 s | 141 / 95 ms | 0.59 s | 302 / 413 ms* |
| Dashboard | 0.16 s | n/a | 0.34 s | n/a |
| Project page | 0.18 s | n/a | 0.46 s | n/a |
| Project tab switch | 0.42 s | n/a | 0.55 s | n/a |
| Transactions list | 0.19 s | n/a | 0.33 s | n/a |
| Search | 0.27 s | n/a | 0.34 s | n/a |
| **Add and save entry** | **0.24 s** (was 0.83 s) | 158 / 92 ms, 4 queries (was 328 / 240 ms, 11 queries) | **0.80 s** | 720 / 412 ms |
| Approve | 0.14 s | 48 / 48 ms | 0.30 s | 210 / 208 ms |

\* DB time can exceed server time because login runs some queries in parallel.

Page renders are not in the request log; their cost is in the browser column. Everything is under 1 s at both
latencies. At +200 ms (app and database on different continents) the old save path took 2.7 s. Moving the app next to
the database (section 2) is the fix that matters on the live site.

## 6. Deployment, rollback, settings

- **No database migration.** No table or column changed, and existing data, IDs and history are untouched.
  Taking a backup before deploying is still good practice: run the `db-backup` workflow.
- **Deploy:** merge the PR. Vercel builds and runs `migrate` (nothing new) and the idempotent seed.
- **After deploying:**
  1. Open Settings → Performance and set the Vercel Function Region it recommends.
  2. If the page shows a slow new connection, check Neon's scale-to-zero setting.
  3. Give a second user the Checker role (Users & Roles) so entries can be approved.
- **Rollback:** revert the merge commit and redeploy. No data change has to be undone.
- **New optional environment variables:** `PG_IDLE_MS` (default 30000) and `PG_POOL_MAX` (default 3 on Vercel).

## 7. Update, 5 December: caching and a simpler flow

**Speed**

- Totals, balances, settlement figures, the pending count and entry lists are now kept in the Next.js data cache, per
  access scope (all-projects users share one copy).
- Every server action marks them changed, so the page after a save, approval, void, import or admin edit is always
  fresh. The e2e test checks that the dashboard balance and the pending badge match the database after all its steps.
- A page with nothing new since the last visit needs only the session lookup.
- Timings, measured with the same method as section 5:

  | Page | +20 ms per round trip | +100 ms per round trip |
  |---|---|---|
  | Dashboard | 0.11 s | 0.18 to 0.29 s |
  | Transactions | 0.14 s | 0.27 s |
  | Save entry | 0.22 s | 0.78 s |
  | Approve | 0.14 s | 0.29 s |

**Simpler workflow** (nothing removed, existing data unchanged)

- **Menu:** Dashboard, Transactions, Projects, Bank & Cash, Partner Accounts, Approvals and Reports. Clients, Shared
  Costs, Trading, Recurring, Import / Export, Users & Roles, Settings and AI Assistant are under **More**, which opens
  by itself on those pages.
- **Quick entry form:** type, date, project, description, head, who paid or which account, and amount are always
  shown, with a one-line split summary ("Equal: Kagi 50%, Husain M 50%", plus a **Change** button). Currency, payment
  method, a custom split, comments and attachments are under **More details**, which opens by itself when one of
  them is in use.
- **Dashboard:** the company balance, the key figures and the project table. The receivables and partner tables fold
  away, and the long pending warning is gone (the Pending approvals card stays).
- **Approvals:** tick rows, or "Select all on this page", then press **Approve selected**. Each entry gets the same
  server checks as a single approval, and one that fails doesn't stop the others.

**Tests:** 22 of 22 workflow checks (including bulk approval and cache freshness), the earlier suite 27 of 27, and
`verify:xoom` passes.

## 8. Update, 5 December: admin entries need no checker

Requested rule: when an admin makes an entry it is final at once; when a maker makes one, a different checker must approve it.

* `autoApproves(u)` in `src/lib/perms.ts` (true for admins). `createEntry`, `updateEntry` and `createSharedCost` call `approveInTx` in the same database transaction as the save, so an admin's entry, edit, shared cost (every project part) and trading entry are saved as approved, or not at all. The audit log records `approve` by the admin with the reason "Auto-approved: entered by an admin".
* `approveInTx` is the approval step that `approveEntry` already used (status, approver, time, audit, and the move-request link), moved into one function so both paths share it. No ledger formula changed: approved entries count exactly as before.
* Makers are unchanged: their entries are PENDING, and the approval UPDATE still never matches the checker's own entry. Recurring drafts made by the monthly job stay PENDING.
* Entries an admin saved before this change stay pending; nothing was changed in the live database. Approvals shows the admin **Approve my pending entries (N)**, which approves only their own pending entries, each audited.
* Labels follow the rule: the admin's buttons read "Save and approve", and the messages say the entry is approved.
* Tests: `scripts/e2e/workflows.cjs` 23/23, with a new check: an admin capital entry is approved on save with one audit record and moves ADCB by +700, a maker's entry is still pending, and the button approves an older pending admin entry. `scripts/e2e/trading.cjs` 19/19. Three stale test assumptions were fixed: a 30-second wait after a fast save, a required Head on trading purchases, and a fixed ADCB total.
