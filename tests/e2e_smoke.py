# End-to-end smoke test (Playwright for Python) against a freshly seeded and imported database.
# Usage: pip install playwright && python3 tests/e2e_smoke.py   (set CHROME=/path/to/chrome if needed)
import os
import re, sys, json, urllib.request
from playwright.sync_api import sync_playwright, expect
B = "http://localhost:3000"
NEWPW = "Admin!Pass2026x"
shots = os.environ.get("SHOTS", "/tmp")
def log(*a): print("•", *a, flush=True)

def login(page, email, pw):
    page.goto(B + "/login")
    page.fill("#email", email); page.fill("#password", pw)
    page.click("button:has-text('Sign in')")
    page.wait_for_function("() => !location.pathname.startsWith('/login') || document.querySelector('.alert.err')", timeout=15000)
    page.wait_for_load_state("networkidle")

def click_wait(page, sel, wait=".alert.ok, .alert.err"):
    page.click(sel); page.wait_for_selector(wait, timeout=15000); page.wait_for_load_state("networkidle")

def logout(page):
    page.context.clear_cookies()

def change_pw(page, old, new):
    page.fill("input[name=current]", old); page.fill("input[name=password]", new); page.fill("input[name=confirm]", new)
    page.click("button:has-text('Change password')"); page.wait_for_selector(".alert.ok", timeout=15000)

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=os.environ.get("CHROME") or None, args=["--no-sandbox"])
    page = br.new_page(viewport={"width": 1400, "height": 900})
    # 1 admin first login forced change
    login(page, "admin@ikr.local", "ChangeMe!2026")
    assert "/profile" in page.url, page.url
    change_pw(page, "ChangeMe!2026", NEWPW)
    log("admin forced password change OK")
    page.goto(B + "/"); page.screenshot(path=f"{shots}/dashboard.png", full_page=True)
    assert "Company bank + cash balance" in page.content()
    # 2 create users
    for email, name, roles in [("maker@ikr.local", "Mo Maker", ["maker"]), ("checker@ikr.local", "Cee Checker", ["checker"]), ("viewer@ikr.local", "Vee Viewer", ["viewer"])]:
        page.goto(B + "/admin/users")
        f = page.locator("form").last
        f.locator("input[name=name]").fill(name); f.locator("input[name=email]").fill(email); f.locator("input[name=password]").fill("TempPass123!")
        f.locator("input[name=role_maker]").set_checked("maker" in roles)
        for r in roles: f.locator(f"input[name=role_{r}]").check()
        f.locator("button:has-text('Create user')").click(); page.wait_for_selector(".alert.ok, .alert.err", timeout=15000)
        assert "User created" in page.content(), page.url + " " + page.inner_text("main")[:300]
    log("users created")
    logout(page)
    # 3 maker creates USD purchase
    login(page, "maker@ikr.local", "TempPass123!"); change_pw(page, "TempPass123!", "MakerPass123!")
    page.goto(B + "/entries/new")
    page.select_option("#type", "purchase")
    page.select_option("#project_id", label="Xoom Assets Tracker")
    page.fill("#particular", "Paid for Cloud Charges Xoom Monthly November 2026")
    page.select_option("#head_id", label="Purchase Cloud for Customer")
    page.select_option("#partner_id", label="Husain Mahidpurwala")
    page.fill("#method", "Enbd CC")
    page.select_option("#currency", "USD")
    page.fill("#foreign_amount", "30.61")
    assert page.input_value("#exchange_rate") == "3.6725"
    page.set_input_files("#files", files=[{"name": "invoice.pdf", "mimeType": "application/pdf", "buffer": b"%PDF-1.4 test"}])
    click_wait(page, "button:has-text('Save as pending')")
    assert "PENDING" in page.content(), page.content()[:800]
    entry_url = page.url.split("?")[0]; eid = entry_url.rsplit("/", 1)[1]
    assert "112.42" in page.content(), "AED calc"
    assert "invoice.pdf" in page.content()
    assert "Approve" not in page.inner_text("main") or "cannot approve your own" in page.content()
    log("maker created pending entry", eid)
    # maker cannot approve own entry even by direct server action call: approvals page shows none to check
    page.goto(B + "/approvals"); assert "Waiting for your check" not in page.content()
    logout(page)
    # 4 checker rejects then approves
    login(page, "checker@ikr.local", "TempPass123!"); change_pw(page, "TempPass123!", "CheckPass123!")
    page.goto(B + "/approvals")
    assert "Paid for Cloud Charges Xoom Monthly November 2026" in page.content()
    page.goto(entry_url)
    page.fill("#reason", "Wrong month, should be October")
    click_wait(page, "button:has-text('Reject')")
    assert "rejected" in page.content().lower()
    log("checker rejected with reason")
    logout(page)
    login(page, "maker@ikr.local", "MakerPass123!")
    page.goto(entry_url + "/edit"); page.fill("#particular", "Paid for Cloud Charges Xoom Monthly October 2026")
    click_wait(page, "button:has-text('Save changes')")
    assert "pending approval again" in page.content()
    log("maker edited rejected entry")
    logout(page)
    login(page, "checker@ikr.local", "CheckPass123!")
    page.goto(entry_url); click_wait(page, "button:has-text('Approve')")
    assert "approved" in page.content().lower()
    page.goto(B + "/projects/1"); page.screenshot(path=f"{shots}/project.png", full_page=True)
    txt = page.inner_text("main")
    assert "3,968.04" in txt, "purchase+exp after approval"  # 3855.62 + 112.42
    log("checker approved; Xoom costs now 3,968.04")
    logout(page)
    # 5 admin voids, cannot edit
    login(page, "admin@ikr.local", NEWPW)
    page.goto(entry_url)
    assert "Edit" not in [b.inner_text() for b in page.locator("a.btn").all()]
    page.fill("#vreason", "Duplicate of bank charge"); click_wait(page, "button:has-text('Void entry')")
    assert "voided" in page.content().lower()
    page.goto(B + "/projects/1"); assert "3,855.62" in page.inner_text("main")
    log("admin voided; Xoom back to 3,855.62")
    # audit trail
    page.goto(entry_url); t = page.inner_text("main")
    for a in ["create", "reject", "edit", "approve", "void", "attach"]: assert a in t, a
    log("audit trail has create/attach/reject/edit/approve/void")
    # 6 reports
    for r in ["project-pl", "receivables", "expense-by-head", "partner-settlement", "bank-book", "cash-book", "monthly-summary"]:
        page.goto(f"{B}/reports/{r}"); assert page.locator("table").count() > 0, r
        for fmt in ["xlsx", "pdf"]:
            resp = page.request.get(f"{B}/api/reports/{r}?format={fmt}")
            assert resp.status == 200 and len(resp.body()) > 500, (r, fmt, resp.status)
    page.goto(f"{B}/reports/partner-settlement?project=1"); page.screenshot(path=f"{shots}/report.png", full_page=True)
    open(f"{shots}/partner-settlement.pdf", "wb").write(page.request.get(f"{B}/api/reports/partner-settlement?format=pdf&project=1").body())
    open(f"{shots}/project-pl.xlsx", "wb").write(page.request.get(f"{B}/api/reports/project-pl?format=xlsx").body())
    log("all 7 reports render + export xlsx/pdf")
    # 7 assistant offline
    page.goto(B + "/assistant")
    page.fill("input[name=question]", "Which clients owe us money?"); page.click("button:has-text('Ask')")
    page.wait_for_selector(".msg.bot"); page.wait_for_timeout(500)
    assert "Qix" in page.inner_text(".chat"), page.inner_text(".chat")
    log("assistant answered receivables")
    logout(page)
    login(page, "maker@ikr.local", "MakerPass123!")
    page.goto(B + "/assistant")
    page.fill("textarea[name=text]", "Husain M paid 30.61 USD on Enbd CC for Xoom cloud for November")
    page.click("button:has-text('Fill the entry form')"); page.wait_for_url("**/entries/new?prefill=*")
    assert page.input_value("#foreign_amount") == "30.61" and page.input_value("#type") == "purchase"
    assert page.locator("#project_id option:checked").inner_text().startswith("Xoom")
    log("assistant filled entry form (not saved)")
    # 8 viewer read-only
    logout(page)
    login(page, "viewer@ikr.local", "TempPass123!"); change_pw(page, "TempPass123!", "ViewPass123!")
    page.goto(B + "/entries/new"); assert "Only users with the Maker role" in page.content()
    r = page.request.get(B + "/admin/users"); assert r.status == 404, r.status
    log("viewer blocked from entry + admin")
    # 9 lockout
    logout(page)
    for i in range(5): login(page, "checker@ikr.local", "wrong-password")
    assert "locked" in page.content().lower(), page.content()[:300]
    login(page, "checker@ikr.local", "CheckPass123!"); assert "locked" in page.content().lower()
    log("lockout after 5 failures works")
    # 10 mobile
    m = br.new_page(viewport={"width": 390, "height": 844})
    m.goto(B + "/login"); m.fill("#email", "admin@ikr.local"); m.fill("#password", NEWPW); m.click("button:has-text('Sign in')"); m.wait_for_load_state("networkidle")
    m.screenshot(path=f"{shots}/mobile.png", full_page=False)
    log("mobile screenshot")
    br.close()
print("E2E PASSED")
