import os
import unittest
from uuid import uuid4

from playwright.sync_api import expect, sync_playwright

BASE_URL = "http://localhost:8001/frontend"
PASSWORD = os.getenv("TEST_PASSWORD")


@unittest.skipUnless(os.getenv("APP_ENV") == "test" and PASSWORD, "Requires isolated test server")
class Sprint4E2ETests(unittest.TestCase):

    @classmethod
    def setUpClass(cls):
        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.chromium.launch(
            headless=True,
            executable_path=os.getenv("CHROMIUM_PATH")
        )

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()

    def setUp(self):
        self.context = self.browser.new_context()
        self.page = self.context.new_page()
        self.page.set_default_timeout(10000)

    def tearDown(self):
        self.context.close()

    def login_owner(self, owner_id):
        self.page.goto(f"{BASE_URL}/login.html")
        self.page.locator("#role-owner-btn").click()
        self.page.locator("#owner_id").fill(owner_id)
        self.page.locator("#password").fill(PASSWORD)
        self.page.locator("#login-submit-btn").click()

        self.page.wait_for_url("**/owner-dashboard.html")

    # E2E-01: Owner login and pet profile
    def test_01_owner_login(self):
        self.login_owner("OWN-000001")

        pets = self.page.locator("#pet-pills")

        expect(pets).to_contain_text("Mia")
        expect(pets).not_to_contain_text("Rex")

    # E2E-02: Owner data isolation
    def test_02_owner_isolation(self):
        self.login_owner("OWN-000002")

        pets = self.page.locator("#pet-pills")

        expect(pets).to_contain_text("Rex")
        expect(pets).not_to_contain_text("Mia")

    # E2E-03: Veterinarian login
    def test_03_veterinarian_login(self):
        self.page.goto(f"{BASE_URL}/login.html")
        self.page.locator("#role-vet-btn").click()
        self.page.locator("#vet_email").fill(
            "vet@example.com"
        )
        self.page.locator("#password").fill(PASSWORD)
        self.page.locator("#login-submit-btn").click()

        self.page.wait_for_url("**/vet-dashboard.html")

        expect(
            self.page.get_by_role(
                "heading",
                name="Veterinarian Dashboard"
            )
        ).to_be_visible()

    # E2E-04: Observation creation, editing and deletion
    def test_04_observation_lifecycle(self):
        self.login_owner("OWN-000001")

        expect(
            self.page.locator("#pet-pills")
        ).to_contain_text("Mia")

        self.page.locator(
            '[data-tab="tab-journal"]'
        ).click()

        unique_id = uuid4().hex[:8]
        original_note = f"QA observation {unique_id}"
        updated_note = f"QA updated {unique_id}"

        self.page.locator("#obs_notes").fill(original_note)
        self.page.locator("#obs-submit-btn").click()

        record = self.page.locator(
            ".record-item"
        ).filter(has_text=original_note)

        expect(record).to_be_visible()

        record.locator(".edit-obs-btn").click()

        self.page.locator("#obs_notes").fill(updated_note)
        self.page.locator("#obs-submit-btn").click()

        updated_record = self.page.locator(
            ".record-item"
        ).filter(has_text=updated_note)

        expect(updated_record).to_be_visible()
        expect(record).to_have_count(0)

        self.page.once("dialog", lambda dialog: dialog.dismiss())
        updated_record.locator(".del-obs-btn").click()
        expect(updated_record).to_be_visible()

        self.page.once("dialog", lambda dialog: dialog.accept())
        updated_record.locator(".del-obs-btn").click()

        expect(updated_record).to_have_count(0)

    # E2E-05: Owner logout
    def test_05_owner_logout(self):
        self.login_owner("OWN-000001")

        expect(
            self.page.locator("#pet-pills")
        ).to_contain_text("Mia")

        self.page.locator("#logout-btn").click()

        self.page.wait_for_url("**/login.html")

        expect(
            self.page.locator("#login-submit-btn")
        ).to_be_visible()


if __name__ == "__main__":
    unittest.main(verbosity=2)