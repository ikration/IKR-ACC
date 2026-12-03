# IKR Accounts — partner accounts portal

Central books for a two-partner software services firm (UAE, base currency **AED**). It replaces the one-workbook-per-project
Excel files and keeps their logic: Sales, Receipts, Purchase Cost, Expenses, Withdrawals, Undistributed (Additional) expenses,
Capital and the partner **Overview** settlement, with maker/checker approval, a full audit trail, bank & cash ledgers,
reconciliation, reports with Excel/PDF export, Excel import, recurring entries and a read-only AI assistant.

Stack: **Next.js 16 (React 19, App Router, server actions) + TypeScript + PostgreSQL**. No ORM; SQL lives in `src/lib`.

## Quick start

Requirements: Node.js 20.9+ (22 recommended) and PostgreSQL 14+ (`pg_dump` on the PATH for automatic backups).

```bash
git clone https://github.com/ikration/ikr-acc && cd ikr-acc
npm ci
cp .env.example .env            # set DATABASE_URL, APP_URL, and change SEED_ADMIN_PASSWORD
docker compose up -d            # optional: local PostgreSQL 16 (user/pass ikr/ikr, db ikracc)
npm run db:migrate              # create tables, triggers
npm run db:seed                 # roles, admin, partners, ADCB + Cash, heads, the 4 projects, settings
npm run build && npm start      # http://localhost:3000
```

### Default admin login

| E-mail | Password |
|---|---|
| `admin@ikr.local` | `ChangeMe!2026` |

(Or whatever `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` were when you ran `db:seed`.) The admin **must choose a new
password at first sign-in**. Then: Profile & 2FA → set up two-step verification, and Users & roles → create the makers and checkers.

### Load the existing workbooks

Either in the browser (Admin → **Import Excel**: pick the project, upload the `.xlsx`, check the preview, import), or from the shell:

```bash
npm run import:xlsx -- \
  "Xoom Assets Tracker=/path/Xoom Assets Tracker Accounts.xlsx" \
  "Ikration Teambook=/path/Ikration Teambook Accounts.xlsx" \
  "Qix Web Portal=/path/Qix Web Portal Accounts.xlsx" \
  "Hyperion ERP=/path/Hyperion ERP Accounts.xlsx"
npm run verify:xoom    # checks the Xoom test case: sales 10,830 · earnings 5,865 / 4,965 · costs 3,855.62 · totals due 4,396.74 / 6,433.26 · balances 0
```

Imported rows become **approved** entries tagged “Imported from Excel”. After each import the portal's figures are compared,
line by line, with the workbook's own Overview sheet (earnings, cost share, personal invested, withdrawn, balance to pay, cash flow).
Re-importing with “Replace” swaps only previously imported entries; entries made in the portal are kept.

Verified on the four supplied workbooks: 37/37 Overview figures match, and the Xoom test case passes.

## Configuration (`.env`)

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `APP_URL` | Public URL, used in password-reset links |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Optional, for “Forgot password” e-mails. Without SMTP the link is written to the server log and admins can create a reset link on the user's page. |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | Optional AI assistant (Claude, default `claude-opus-5-5`, with automatic fallback if a request is declined). Without a key a simple offline assistant answers common questions. |
| `BACKUP_DIR`, `BACKUP_KEEP_DAYS` | Daily `pg_dump` backups written by the server (`off` to disable). |
| `DISABLE_SCHEDULER=1` | Turn off the built-in hourly job (recurring drafts + backups) if you use cron instead. |
| `ALLOW_HTTP_COOKIES=1` | Only for testing production builds over plain http. In production run behind HTTPS. |

## Production notes

* Run `npm run build && npm start` behind an HTTPS reverse proxy (nginx, Caddy, IIS…). Session cookies are `Secure`, `HttpOnly`, `SameSite=Lax`.
* **Backups:** the server writes `backups/ikracc-YYYY-MM-DD.dump` once a day and keeps 30 days. Or use cron: `15 2 * * * cd /opt/ikr-acc && ./scripts/backup.sh`.
  Restore: `pg_restore --clean --if-exists -d "$DATABASE_URL" backups/ikracc-YYYY-MM-DD.dump`. Copy backups off the server too.
* **Recurring entries** are checked hourly by the server; `npm run recurring` does the same once (for cron).
* Upgrades: `git pull && npm ci && npm run db:migrate && npm run build` and restart.

## Security model

* Passwords hashed with bcrypt (cost 12); minimum 10 characters with letters and numbers; forced change for new accounts.
* Optional TOTP 2FA per user; admins can remove it for a lost phone.
* Lockout after 5 failed sign-ins (or 2FA codes) for 15 minutes; idle timeout 30 minutes, absolute 12 hours (all adjustable in Master data → Rates & security).
* Every server action and API route checks the user's role and project access on the server; buttons are only hidden for convenience.
* Maker/checker: new entries are PENDING; checkers can never approve their own entry; a reason is required to reject; approved entries can never be edited or hard-deleted (enforced again by database triggers) — admins **void** them with a reason.
* `audit_log` is append-only (database trigger) and records who did what, when, from which IP, with old and new values.
* Users can be restricted to specific projects; they then cannot see company bank/cash or partner-wide totals.
* Attachments (PDF/images, 10 MB) are stored in the database and served only to users with access to the entry.

## How the numbers are calculated

Only **approved** entries count. Per project and per partner (exactly as the workbook Overview):

* Earnings = Σ sale amount × partner's share % (the split is stored on every sale line, so 60/40 and 50/50 can mix)
* Cost share = Σ (Purchase + Expenses) × partner's cost share % (stored per line; project default 50/50)
* Net earnings = Earnings − Cost share
* Personal invested = costs the partner paid personally + capital the partner invested
* Total due = Net earnings + Personal invested; **Balance to pay = Total due − Withdrawn**
* Undistributed expenses are listed separately and stay out of the settlement until moved into Purchase/Expenses (via maker/checker).
* Cash flow: Inflow = capital + client receipts; Outflow = withdrawals + costs paid from a company account; Balance = Inflow − Outflow.
* Bank/cash ledger: opening balance + receipts + capital + transfers in − withdrawals − company-paid costs − transfers out. Costs a partner paid personally never reduce company balances.

Amounts are stored with 6 decimals (as Excel holds them) and shown with 2; dates are shown as dd-mmm-yy.

## Project layout

```
db/migrations/        SQL schema + triggers (npm run db:migrate)
scripts/              seed, import-xlsx, verify-xoom, run-recurring, backup.sh
src/lib/              db, auth, perms, txn (entry rules + maker/checker), ledger (settlement maths), reports, exporters, importer, recurring, ai
src/app/(auth)/       login, 2FA, forgot / reset password
src/app/(app)/        dashboard, entries, approvals, projects, accounts, partners, reports, import, recurring, assistant, admin
tests/e2e_smoke.py    browser test of the whole flow (needs a fresh, imported database)
docs/USER_GUIDE.md    short guide for Makers, Checkers and Admins
```
