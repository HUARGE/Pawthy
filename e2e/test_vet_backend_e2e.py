"""Veterinarian backend integration E2E tests.

Run against a dedicated, disposable seeded test database
served on localhost:8001.

Required environment variables:
APP_ENV=test
TEST_PASSWORD: seeded veterinarian password
PAWTHY_TEST_RECORD_ID: active Mia clinical record UUID,
with diagnosis Healthy.

Mia must be active, not archived and have no clinical photo.
Tests modify test data and may require cleanup after failures.
Never run against production or demo data.
"""

import os
import unittest
from playwright.sync_api import sync_playwright, expect

BASE_URL = "http://localhost:8001/frontend"
PASSWORD = os.environ.get("TEST_PASSWORD")


@unittest.skipUnless(
    os.environ.get("APP_ENV") == "test" and PASSWORD,
    "Requires an isolated test server and TEST_PASSWORD."
)
class VetBackendE2ETests(unittest.TestCase):

    @classmethod
    def setUpClass(cls):
        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.chromium.launch(
            headless=True, executable_path=os.getenv("CHROMIUM_PATH")
        )

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()

    def setUp(self):
        self.context = self.browser.new_context()
        self.page = self.context.new_page()
        self.page.set_default_timeout(15000)

    def tearDown(self):
        self.context.close()

    def login_vet(self, page):
        page.goto(f"{BASE_URL}/login.html")
        page.locator("#role-vet-btn").click()
        page.locator("#vet_email").fill("vet@example.com")
        page.locator("#password").fill(PASSWORD)
        page.locator("#login-submit-btn").click()
        page.wait_for_url("**/vet-dashboard.html")
        expect(page.locator("#theme-toggle")).to_be_enabled()

    def test_06_account_theme_persistence(self):
        self.login_vet(self.page)

        html = self.page.locator("html")
        toggle = self.page.locator("#theme-toggle")

        original = html.get_attribute("data-theme")
        self.assertIn(original, ("light", "dark"))
        target = "dark" if original == "light" else "light"

        try:
            toggle.click()
            expect(html).to_have_attribute("data-theme", target)
            expect(toggle).to_be_enabled()

            self.page.reload()
            expect(toggle).to_be_enabled()
            expect(html).to_have_attribute("data-theme", target)

            fresh_context = self.browser.new_context()
            try:
                fresh_page = fresh_context.new_page()
                self.login_vet(fresh_page)
                expect(fresh_page.locator("html")).to_have_attribute(
                    "data-theme", target
                )
            finally:
                fresh_context.close()

        finally:
            self.login_vet(self.page)
            expect(toggle).to_be_enabled()
            if html.get_attribute("data-theme") != original:
                toggle.click()
                expect(html).to_have_attribute("data-theme", original)
                expect(toggle).to_be_enabled()



    def test_07_clinical_record_lifecycle(self):
        self.login_vet(self.page)
        page = self.page

        record_id = os.environ.get("PAWTHY_TEST_RECORD_ID")
        self.assertTrue(record_id, "Set PAWTHY_TEST_RECORD_ID to an active test clinical record.")
        pet_id = "11111111-1111-4111-8111-111111111111"

        page.goto(f"{BASE_URL}/vet-clinical.html")

        search = page.locator("#clinicalSearch")
        row = page.locator("#clinicalTableBody tr")
        lifecycle = page.locator("#clinicalLifecycleButton")
        modal = page.locator("#clinicalDetailsModal")

        def find_record():
            search.fill(record_id)
            expect(row).to_have_count(1)
            row.get_by_role("button", name="View Details").click()
            expect(modal).to_be_visible()
            expect(page.locator("#clinicalDetailId")).to_have_text(record_id)

        find_record()

        original = page.locator(".clinical-information").all_text_contents()
        diagnosis = page.locator("#clinicalDetailDiagnosis").inner_text()

        page.once("dialog", lambda d: d.dismiss())
        lifecycle.click()
        expect(modal).to_be_visible()
        expect(lifecycle).to_have_text("Delete Record")

        def accept_dialog(dialog):
            dialog.accept()

        page.on("dialog", accept_dialog)

        try:
            with page.expect_response(
                lambda r: record_id in r.url
                and r.request.method == "DELETE"
            ) as response:
                with page.expect_event("load"):
                    lifecycle.click()

            self.assertEqual(response.value.status, 204)
            expect(modal).not_to_be_visible()

            expect(page.locator("#createClinicalButton")).to_be_enabled()
            search.fill(record_id)
            expect(row).to_have_count(0)

            page.get_by_role("button", name="Deleted Records", exact=True).click()
            page.wait_for_url("**/*records=deleted*")
            find_record()

            expect(lifecycle).to_have_text("Restore Record")
            expect(page.locator("#editClinicalButton")).not_to_be_visible()

            with page.expect_response(
                lambda r: record_id in r.url
                and "/restore" in r.url
                and r.request.method == "POST"
            ) as response:
                with page.expect_event("load"):
                    lifecycle.click()

            self.assertTrue(response.value.ok)
            expect(modal).not_to_be_visible()

            page.get_by_role("button", name="Active Records", exact=True).click()
            expect(page.locator("#createClinicalButton")).to_be_enabled()
            find_record()

            expect(page.locator("#clinicalDetailDiagnosis")).to_have_text(diagnosis)
            self.assertEqual(
                page.locator(".clinical-information").all_text_contents(),
                original
            )

        finally:
            page.remove_listener("dialog", accept_dialog)


    def test_08_clinical_profile_photo(self):
        from io import BytesIO
        from PIL import Image

        self.login_vet(self.page)
        page = self.page

        pet_id = "11111111-1111-4111-8111-111111111111"
        profile = f"{BASE_URL}/vet-pets.html?ownerId=OWN-000001&petId={pet_id}"

        page.goto(profile)

        card = page.locator(".pet-overview-card")
        photo = card.locator(".clinical-photo-frame img")
        placeholder = card.locator('[aria-label="No clinical profile photo"]')

        expect(card).to_be_visible()
        expect(placeholder).to_be_visible()
        expect(card.get_by_role("button", name="Upload Photo", exact=True)).to_be_visible()

        def upload(label, width, color):
            buffer = BytesIO()
            Image.new("RGB", (width, 100), color).save(buffer, format="PNG")

            card.get_by_role("button", name=label, exact=True).click()

            page.locator("#petPhotoInput").set_input_files({
                "name": "e2e-test.png",
                "mimeType": "image/png",
                "buffer": buffer.getvalue()
            })

            save = page.locator("#savePetPhotoButton")
            expect(save).to_be_enabled()

            with page.expect_response(
                lambda r: "/clinical-photo" in r.url
                and r.request.method == "PUT"
            ) as response:
                with page.expect_event("load"):
                    save.click()

            self.assertTrue(response.value.ok)
            expect(photo).to_be_visible()
            expect(photo).to_have_js_property("naturalWidth", width)

        try:
            upload("Upload Photo", 120, "red")
            upload("Change Photo", 180, "blue")

            page.reload()
            expect(photo).to_be_visible()
            expect(photo).to_have_js_property("naturalWidth", 180)

        finally:
            remove = card.get_by_role(
                "button", name="Remove Photo", exact=True
            )

            if remove.is_visible():
                def accept_dialog(dialog):
                    dialog.accept()

                page.on("dialog", accept_dialog)

                try:
                    with page.expect_response(
                        lambda r: "/clinical-photo" in r.url
                        and r.request.method == "DELETE"
                    ) as response:
                        with page.expect_event("load"):
                            remove.click()

                    self.assertEqual(response.value.status, 204)
                    expect(placeholder).to_be_visible()
                    expect(photo).not_to_be_visible()

                finally:
                    page.remove_listener("dialog", accept_dialog)


    def test_09_pet_clinical_status(self):
        import re

        self.login_vet(self.page)
        page = self.page

        pet_id = "11111111-1111-4111-8111-111111111111"
        record_id = os.environ.get("PAWTHY_TEST_RECORD_ID")
        self.assertTrue(record_id, "Set PAWTHY_TEST_RECORD_ID to an active test clinical record.")

        profile = (
            f"{BASE_URL}/vet-pets.html"
            f"?ownerId=OWN-000001&petId={pet_id}"
        )

        page.goto(profile)

        card = page.locator(".pet-overview-card")
        details = page.locator(".pet-overview-details")

        status = details.locator("div").filter(
            has=page.locator("dt", has_text="Clinical Status")
        ).locator("dd")

        archive = details.locator("div").filter(
            has=page.locator("dt", has_text="Owner Archive")
        ).locator("dd")

        expect(card).to_be_visible()
        expect(status).to_have_text(re.compile("^Active$", re.I))
        expect(archive).to_have_text("Not Archived")

        def change_status(value, label):
            card.get_by_role(
                "button", name="Edit Profile", exact=True
            ).click()

            expect(page.locator("#editPetModal")).to_be_visible()
            page.locator("#editClinicalStatus").select_option(value)

            with page.expect_response(
                lambda r: pet_id in r.url
                and r.request.method == "PATCH"
            ) as response:
                with page.expect_event("load"):
                    page.locator("#updatePetButton").click()

            self.assertTrue(response.value.ok)
            expect(status).to_have_text(
                re.compile("^" + label + "$", re.I)
            )
            expect(archive).to_have_text("Not Archived")

        def accept_dialog(dialog):
            dialog.accept()

        page.on("dialog", accept_dialog)

        try:
            change_status(
                "NO_LONGER_AT_CLINIC",
                "No Longer at Clinic"
            )

            change_status("DECEASED", "Deceased")

            page.reload()

            expect(status).to_have_text(
                re.compile("^Deceased$", re.I)
            )

            card.get_by_role(
                "button", name="Clinical Records", exact=True
            ).click()

            search = page.locator("#clinicalSearch")
            expect(page.locator("#createClinicalButton")).to_be_enabled()

            search.fill(record_id)

            row = page.locator("#clinicalTableBody tr")
            expect(row).to_have_count(1)

            row.get_by_role(
                "button", name="View Details"
            ).click()

            expect(
                page.locator("#clinicalDetailId")
            ).to_have_text(record_id)

            expect(
                page.locator("#clinicalDetailDiagnosis")
            ).to_have_text(re.compile("^healthy$", re.I))

        finally:
            try:
                page.goto(profile)
                expect(card).to_be_visible()

                if status.inner_text().lower() != "active":
                    change_status("ACTIVE", "Active")

                expect(archive).to_have_text("Not Archived")

            finally:
                page.remove_listener("dialog", accept_dialog)

if __name__ == "__main__":
    unittest.main(verbosity=2)
