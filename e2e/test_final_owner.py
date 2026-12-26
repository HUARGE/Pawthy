"""Sprint 4 acceptance regressions. Use run_final.py for disposable fixtures."""

import io
import os
import re
import secrets
import unittest
from pathlib import Path
from urllib.parse import urlsplit

from PIL import Image
from playwright.sync_api import expect, sync_playwright

LOGIN = "http://localhost:8001/frontend/login.html"


@unittest.skipUnless(
    os.getenv("APP_ENV") == "test" and os.getenv("QA_TEMP"), "Use run_final.py"
)
class FinalOwner(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        pw = sync_playwright().start()
        cls.addClassCleanup(pw.stop)
        cls.browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        context = self.browser.new_context(timezone_id="Europe/Istanbul")
        self.addCleanup(context.close)
        self.p = context.new_page()
        self.p.set_default_timeout(15000)
        self.responses = []
        self.p.on(
            "response",
            lambda r: self.responses.append((urlsplit(r.url).path, r.status)),
        )

    def login(self, owner="OWN-000001", pet="Mia"):
        p = self.p
        p.goto(LOGIN)
        p.fill("#owner_id", owner)
        p.fill("#password", os.environ["TEST_PASSWORD"])
        p.click("#login-submit-btn")
        expect(p.locator("#pet-pills")).to_contain_text(pet, timeout=15000)

    def tab(self, name):
        self.p.click(f'[data-tab="tab-{name}"]')
        expect(self.p.locator("#tab-" + name)).to_be_visible()

    def test_reminder_window_and_history(self):
        self.login()
        self.tab("vaccines")
        active = self.p.locator("#vaccine-reminders-list")
        rows = active.locator(".record-item")
        expect(rows).to_have_count(4)
        for vaccine, status in [
            ("Week", "Upcoming"),
            ("Tomorrow", "Upcoming"),
            ("Today", "Due Today"),
            ("Late", "Overdue"),
        ]:
            expect(rows.filter(has_text="— " + vaccine).locator(".badge")).to_have_text(
                status
            )
        expect(active).not_to_contain_text(
            re.compile("Outside|NoDate|RexOnly|PastDose")
        )
        history = self.p.locator("#vaccine-reminder-history-list")
        expect(history).to_contain_text("PastDose")
        expect(history).to_contain_text("Completed")
        self.assertIn(("/api/v1/vaccination-reminders", 200), self.responses)

    def test_appointments_notices_and_calendar(self):
        self.login()
        self.tab("appointments")
        p = self.p
        items = p.locator("#appointments-list")
        expect(items).to_contain_text("Confirmed")
        expect(items).to_contain_text("Cancelled")
        expect(items).to_contain_text("Mia")
        expect(items).to_contain_text("11:30")
        expect(items).not_to_contain_text("VetOnly")
        expect(items.locator("button,form")).to_have_count(0)
        grid = p.locator("#owner-availability-grid")
        expect(grid).to_contain_text("Available")
        expect(grid).not_to_contain_text(re.compile("Mia|Rex|VetOnly|OWN-"))
        for path in ("appointments", "availability/calendar"):
            self.assertIn(("/api/v1/" + path, 200), self.responses)
        p.reload()
        expect(items).to_be_visible()
        p.click("#owner-notification-panel summary")
        notices = p.locator("#appointment-notifications")
        expect(notices).to_contain_text("Appointment updated")
        expect(notices).to_contain_text("Appointment cancelled")

    def test_other_owner(self):
        self.login("OWN-000002", "Rex")
        self.tab("vaccines")
        feed = self.p.locator("#vaccine-reminders-list")
        expect(feed).to_contain_text("RexOnly")
        expect(feed.locator(".record-item")).to_have_count(1)
        self.tab("appointments")
        expect(self.p.locator("#appointments-list")).to_contain_text(
            "You have no appointments."
        )

    def test_password_and_tour(self):
        p = self.p
        p.goto(LOGIN)
        owner, old = os.environ["QA_OWNER"], os.environ["QA_TEMP"]
        new = secrets.token_hex(12) + "!Aa9"

        def submit(password, expected):
            p.fill("#owner_id", owner)
            p.fill("#password", password)
            with p.expect_response("**/auth/login") as login:
                p.click("#login-submit-btn")
            self.assertEqual(login.value.status, expected)

        submit(old, 200)
        for field, value in (
            ("current_password", old),
            ("new_password", new),
            ("new_password_confirmation", new),
        ):
            p.fill("#" + field, value)
        with p.expect_response("**/auth/change-password") as changed:
            p.click('#change-password-form [type="submit"]')
        self.assertEqual(changed.value.status, 204)
        expect(
            p.get_by_text("Password updated successfully", exact=False)
        ).to_be_visible()
        submit(old, 401)
        submit(new, 200)
        dialog = p.locator("#owner-tour-dialog")
        expect(dialog).to_be_visible(timeout=12000)
        p.click("#tour-next")
        p.click("#tour-back")
        for _ in range(12):
            finish = p.inner_text("#tour-next").strip() == "Finish"
            p.click("#tour-next")
            if finish:
                break
        expect(dialog).not_to_be_visible()
        with p.expect_response("**/auth/logout") as logout:
            p.click("#logout-btn")
        self.assertEqual(logout.value.status, 204)
        expect(p.locator("#login-submit-btn")).to_be_visible()
        with p.expect_response("**/me/guided-tour") as saved:
            submit(new, 200)
        self.assertEqual(saved.value.json()["status"], "COMPLETED")
        expect(p.locator("#owner-help-btn")).to_be_enabled()
        expect(dialog).not_to_be_visible()
        p.click("#owner-help-btn")
        expect(dialog).to_be_visible()
        p.click("#tour-skip")
        expect(dialog).not_to_be_visible()

    def test_archive_and_sessions(self):
        self.login()
        p = self.p
        for _ in range(3):
            for flag in ("true", "false"):
                with p.expect_response(f"**/pets?include_archived={flag}*") as pets:
                    p.click("#include-archived-toggle")
                self.assertEqual(pets.value.status, 200)
        expect(p.locator("#pet-pills")).to_contain_text("Mia")
        self.assertNotIn(401, [code for _, code in self.responses])

    def test_private_notes_photo(self):
        self.login()
        p = self.p
        p.fill("#personal_notes", "QA private routine")
        p.click('#personal-details-form [type="submit"]')
        expect(p.locator("#private-notes-status")).to_contain_text("Notes saved")
        buf = io.BytesIO()
        Image.new("RGB", (120, 100), "green").save(buf, "PNG")
        p.set_input_files(
            "#pet-photo-input",
            {"name": "qa.png", "mimeType": "image/png", "buffer": buf.getvalue()},
        )
        photo = p.locator("#pet-photos-grid img")
        expect(photo).to_be_visible()
        p.reload()
        expect(p.locator("#personal_notes")).to_have_value("QA private routine")
        expect(photo).to_be_visible()
        p.once("dialog", lambda d: d.accept())
        p.click(".photo-del-btn")
        expect(photo).to_have_count(0)

    def test_layouts(self):
        p = self.p
        self.login()
        failures = []
        for role in ("owner", "vet"):
            if role == "owner":
                self.tab("medical")
                expect(p.locator("#medical-records-list")).to_contain_text("LongText")
            else:
                p.goto(LOGIN)
                p.click("#role-vet-btn")
                p.fill("#vet_email", "vet@example.com")
                p.fill("#password", os.environ["TEST_PASSWORD"])
                p.click("#login-submit-btn")
                p.wait_for_url("**/vet-dashboard.html")
            toggle = p.locator("#theme-toggle")
            expect(toggle).to_be_enabled()
            original = p.locator("html").get_attribute("data-theme")
            for theme in ("light", "dark"):
                if p.locator("html").get_attribute("data-theme") != theme:
                    toggle.click()
                expect(p.locator("html")).to_have_attribute("data-theme", theme)
                for width in (1440, 768, 390):
                    p.set_viewport_size({"width": width, "height": 900})
                    p.evaluate("document.fonts.ready")
                    extra = p.evaluate(
                        "document.documentElement.scrollWidth - innerWidth"
                    )
                    if extra > 1:
                        failures.append((role, theme, width, extra))
                    if os.getenv("QA_SCREENSHOTS"):
                        out = Path(os.environ["QA_SCREENSHOTS"])
                        out.mkdir(parents=True, exist_ok=True)
                        p.screenshot(
                            path=out / f"{role}-{theme}-{width}.png", full_page=True
                        )
            if original != "dark":
                toggle.click()
                expect(toggle).to_be_enabled()
        self.assertEqual(failures, [])

    def test_signout_with_inflight_request(self):
        # Reorder two real responses. Neither the status nor the body is mocked.
        self.login()
        p = self.p
        p.wait_for_load_state("networkidle")
        alerts = []
        p.on("dialog", lambda dialog: (alerts.append(dialog.type), dialog.dismiss()))
        p.evaluate("""async () => {
            const {apiFetch} = await import('./js/api.js');
            const send = window.fetch.bind(window);
            let release;
            const revoked = new Promise(resolve => { release = resolve; });
            window.fetch = async (url, opts) => {
                if (url.endsWith('/pets?include_archived=true')) await revoked;
                const response = await send(url, opts);
                if (url.endsWith('/auth/logout')) {
                    release();
                    await window.pendingPets;
                }
                return response;
            };
            window.pendingPets = apiFetch('/pets?include_archived=true').catch(() => {});
        }""")
        p.click("#logout-btn")
        expect(p.locator("#login-submit-btn")).to_be_visible(timeout=12000)
        self.assertIn(("/api/v1/pets", 401), self.responses)
        self.assertIn(("/api/v1/auth/logout", 204), self.responses)
        self.assertEqual(alerts, [])
        self.assertFalse(p.evaluate("Boolean(sessionStorage.getItem('pawthy_token'))"))

    def test_error_feedback_and_retry(self):
        self.login()
        p = self.p
        p.wait_for_load_state("networkidle")
        for tab, pattern, selector, error, restored in [
            (
                "appointments",
                "**/api/v1/appointments?*",
                "#appointments-list",
                "Could not load appointments",
                "Confirmed",
            ),
            (
                "vaccines",
                "**/api/v1/vaccination-reminders?*",
                "#vaccine-reminders-list",
                "Could not load vaccination reminders",
                "Upcoming",
            ),
        ]:
            panel = p.locator(selector)
            p.route(
                pattern, lambda r: r.fulfill(status=503, json={"detail": "QA outage"})
            )
            self.tab(tab)
            expect(panel).to_contain_text(error)
            p.unroute(pattern)
            self.tab("profile")
            self.tab(tab)
            expect(panel).to_contain_text(restored)

    def test_navigation_and_visibility(self):
        p = self.p
        for url in ("login.html", "vet-login.html"):
            p.goto("http://localhost:8001/frontend/index.html")
            p.click(f'header a[href="{url}"]')
            p.wait_for_url("**/" + url)
            self.assertEqual(len(p.context.pages), 1)
            toggle = p.locator('button[aria-controls="password"]')
            for expected in ("text", "password"):
                toggle.click()
                expect(p.locator("#password")).to_have_attribute("type", expected)

    def test_tab_refresh(self):
        self.login()
        for name in ("journal", "medical", "vaccines", "appointments", "profile"):
            self.tab(name)
            self.p.reload()
            expect(self.p.locator(".pet-pill.active")).to_contain_text("Mia")
            expect(self.p.locator("#tab-" + name)).to_be_visible()
            expect(self.p.locator("body")).not_to_contain_text("Coming in P1")
