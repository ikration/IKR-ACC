# IKR Accounts — user guide

Sign in at the portal address with your e-mail and password. New accounts must change the password at first sign-in.
We recommend turning on **two-step verification** under *Profile & 2FA* (scan the QR code with Google/Microsoft Authenticator).
After 5 wrong passwords the account locks for 15 minutes; an admin can unlock it. You are signed out after 30 minutes of inactivity.

**The golden rule:** only **approved** entries count in balances and reports. Pending entries are shown in yellow with a
“Pending” badge so everyone can see what is waiting.

---

## Maker — you record the transactions

1. Click **+ New entry** (or *+ New entry* on a project page, which pre-selects the project and tab type).
2. Pick the **transaction type**. The form changes to match:
   * **Sale** – invoice to a client. Set the partner split (e.g. 60/40); it starts from the project default.
   * **Receipt** – money received from a client, and which account it went into (e.g. ADCB). Put the cheque no. in *Comments*.
   * **Purchase / Expense** – a cost. Choose **Paid by**: a *partner* (personal card – also type the Method, e.g. *Enbd CC*) or the *company* (pick ADCB or Cash). Set the cost split (default 50/50).
   * **Undistributed Exp** – a cost a partner paid that the partners have **not yet agreed** to share. It stays out of the settlement.
   * **Withdrawal** – money paid from the company account to a partner.
   * **Capital Invested** – money a partner put into the company account.
   * **Bank/Cash Transfer** – e.g. ADCB → Cash.
3. **Foreign currency:** choose the currency (e.g. USD), type the amount paid in that currency; the default rate (USD 3.6725) fills in and the AED amount is calculated. You can change the rate.
4. Attach the receipt or invoice (PDF or photo).
5. **Save as pending.** The serial number is given automatically per project.

**After saving**
* *Approvals → My pending and rejected entries* shows what is waiting and anything a checker rejected, with the reason.
* You can **edit or delete only your own pending or rejected entries.** Editing a rejected entry sends it back for approval.
* Approved entries can't be changed. If one is wrong, ask an admin to void it and enter it again.

**Moving an undistributed expense** once the partners agree: open it (Partner accounts → partner → *Undistributed…*, or the project's *Undistributed Exp* tab) → **Create move request** → choose Purchase or Expenses. A checker must approve the move; then it joins the settlement.

**Recurring entries** (*Recurring entries*): set up monthly AMC charges, cloud hosting invoices or subscriptions once. On the chosen day each month a **pending** draft is created for a checker to approve. Use `{month}` in the text, e.g. “Monthly AMC Charges - {month}”.

**AI assistant:** type the entry in words (“Husain M paid 30.61 USD on Enbd CC for Xoom cloud for November”) and the form opens filled in. Check every field and save it yourself — the assistant never saves or approves anything.

**Bank reconciliation:** on *Bank & cash → account*, tick entries as reconciled, or upload the bank statement CSV on the *Bank reconciliation* tab to match automatically.

---

## Service projects, shared costs and trading

The portal has two segments. **Service**: one project per client company (Hyperion, Qix, Xoom…). **Trading**: goods you buy and sell, kept in a project whose segment is *Trading*. Every project shows its segment on *Projects*; an admin sets it when creating the project or on the project's *Settings* tab.

**Shared cost** (*Add Entry → Shared Cost*, or *Shared Costs → New*): for one bill used by several projects, for example a Contabo cloud server at 9 USD a month used by 3 projects.
1. Enter the bill: date, head, vendor, total (USD with the rate is fine) and who paid.
2. Tick the projects that use it and choose **Equal split** (9 USD → 3 USD each), **By %**, or **Fixed amounts**. The share of each project shows before you save; the parts always add up exactly to the bill.
3. Save. Each project gets its own pending Purchase/Expense entry, split between partners by that project's cost split. A checker can approve all shares at once from the shared cost page.

**Trading**
1. *Trading → Items*: create each product with its unit and default selling price.
2. *Add Entry → Trading Purchase*: supplier, then item lines (item × qty × rate). Approved purchases add to stock.
3. *Add Entry → Trading Sale*: customer, then item lines. The portal will not let you sell more than is in stock. When the customer pays, record a normal **Receipt** in the trading project.
4. *Trading* shows stock on hand, average cost, stock value, cost of goods sold and gross profit per customer.

Cost of goods sold uses the moving average purchase cost. A trading entry with items cannot be edited; delete it while it is pending and enter it again, or ask an admin to void it once approved. The partner settlement stays cash-based (goods count as a cost when bought); the *Service vs Trading* and *Trading* reports show the profit after cost of goods sold.

---

## Checker — you approve or reject

1. Open **Approvals**. *Waiting for your check* lists every pending entry made by someone else (you never see your own there — a maker cannot approve their own entry). Entries an **admin** makes are approved as soon as they are saved, so they never wait here. An admin who has older pending entries of their own sees **Approve my pending entries** under *My pending and rejected entries*.
2. Open an entry to see all details and the attachment, or act straight from the list.
3. **Approve** – the entry now counts in balances and reports.
4. **Reject** – a **reason is required** (e.g. “Wrong month, should be October”). The maker sees it and can fix and resubmit.
5. Move requests for undistributed expenses arrive here too; approving one moves the expense into the settlement.

Things to check: correct project and type, amount and currency/rate against the attachment, *Paid by* (partner personally vs company account), the partner split, and the date.

---

## Admin — you run the system

* **Users & roles:** add users with a temporary password, tick roles (Maker, Checker, Admin, Viewer — a user can have several), and optionally *Restrict to selected projects*. On a user's page you can unlock an account, create a password-reset link, remove 2FA (lost phone) or sign them out everywhere. Untick *Active* to block someone.
* **Clients & projects:** create projects, link the client, set the **default sales split and cost split** for each partner, and mark projects Active or Closed (project page → *Settings*).
* **Master data:** clients; bank & cash accounts with **opening balance and date**; partners (and the names used for them in the old workbooks); expense heads; default exchange rates; payment methods; session timeout and lockout rules.
* **Void:** open an approved entry → *Void this approved entry* with a reason. It stays visible (struck through) but no longer counts. Approved entries can never be edited or deleted.
* **Import Excel:** choose the project, upload the workbook, review the preview, choose the default bank (for withdrawals), and import. The result is compared with the workbook's Overview sheet so you can see every figure matches. Tick *Replace* to re-import a corrected workbook.
* **Audit log:** every create, edit, approval, rejection, void, sign-in, lockout and setting change with old and new values.
* **Backups:** the server makes a database backup every day (see README). Keep a copy off the server.

---

## Reading the numbers

**Partner settlement** (project page → *Overview & settlement*, and *Partner accounts* for all projects):
Earnings − Cost share = Net earnings; + Personal invested (costs paid personally + capital) = **Total due**; − Withdrawn = **Balance to pay**.
A negative balance means the partner has drawn more than is due on that project.

**Service vs Trading** report: sales, cost of goods sold, direct costs, shared costs and profit for each segment and combined, plus every project with its share of shared costs. **Trading** report: trading profit by customer and by item, and stock on hand.

**Reports** (all with filters for dates, project, client, head, partner, status, and Excel/PDF export): Project P&L, Client receivables & ageing,
Expense by head, Partner settlement, Bank book, Cash book, Monthly summary. Set *Status* to “Approved + pending” to preview the effect of pending entries.
