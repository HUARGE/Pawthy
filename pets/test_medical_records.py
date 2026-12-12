import uuid
from datetime import date, timedelta

from django.core.cache import cache
from django.utils import timezone
from rest_framework.test import APITestCase

from accounts.models import User
from accounts.services import create_owner

from .catalogues import CLINIC_TZ
from .models import MedicalRecord, Pet

API = "/api/v1"


class MedicalRecordWriteTests(APITestCase):
    VET_EMAIL = "vet@example.com"
    VET_PASSWORD = "VetPass-4821-xy"
    OWNER_PASSWORD = "Str0ng-Pass-9271"

    def setUp(self):
        cache.clear()
        self.today = timezone.localdate(timezone=CLINIC_TZ)
        self.vet = User.objects.create_user(
            username=self.VET_EMAIL,
            email=self.VET_EMAIL,
            password=self.VET_PASSWORD,
            role=User.Role.VET,
            phone="",
        )
        self.owner, self.owner_temp = create_owner(
            full_name="Ayse Demir", phone_number="5551110001"
        )
        self.other_owner, self.other_temp = create_owner(
            full_name="Mehmet Kaya", phone_number="5551110002"
        )
        self.pet = self.make_pet(self.owner, "Luna")
        self.vet_token = self.login(
            email=self.VET_EMAIL, password=self.VET_PASSWORD
        ).data["access_token"]

    # helpers
    def login(self, **payload):
        self.client.credentials()
        return self.client.post(f"{API}/auth/login", payload, format="json")

    def make_pet(self, owner, name):
        return Pet.objects.create(
            owner=owner,
            name=name,
            species_code="CAT",
            date_of_birth=date(2024, 1, 1),
            sex="FEMALE",
            life_stage="YOUNG_ADULT",
            birth_date_accuracy="ESTIMATED",
            microchip_status="NO",
        )

    def owner_token(self, user, temp):
        first = self.login(owner_id=user.owner_id, password=temp).data["access_token"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {first}")
        response = self.client.post(
            f"{API}/auth/change-password",
            {
                "current_password": temp,
                "new_password": self.OWNER_PASSWORD,
                "new_password_confirmation": self.OWNER_PASSWORD,
            },
            format="json",
        )
        self.assertEqual(response.status_code, 204)
        return self.login(
            owner_id=user.owner_id, password=self.OWNER_PASSWORD
        ).data["access_token"]

    def post_record(self, pet_id, payload, token=None):
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token or self.vet_token}")
        return self.client.post(
            f"{API}/pets/{pet_id}/medical-records", payload, format="json"
        )

    def get_records(self, pet_id, token):
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
        return self.client.get(f"{API}/pets/{pet_id}/medical-records")

    def valid_payload(self, **overrides):
        payload = {
            "visit_date": self.today.isoformat(),
            "visit_type": "ROUTINE_CHECKUP",
        }
        payload.update(overrides)
        return payload

    def assert_problem(self, response, status_code, code):
        self.assertEqual(response.status_code, status_code)
        self.assertEqual(response.data["code"], code)
        self.assertTrue(response["Content-Type"].startswith("application/problem+json"))

    def error_fields(self, response):
        return {e["field"] for e in response.data["errors"]}

    # creation
    def test_vet_creates_minimal_record(self):
        response = self.post_record(self.pet.id, self.valid_payload())
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["pet_id"], str(self.pet.id))
        self.assertEqual(response.data["visit_type"], "ROUTINE_CHECKUP")
        self.assertEqual(response.data["diagnosis"], "")
        record = MedicalRecord.objects.get(pk=response.data["id"])
        self.assertEqual(record.pet, self.pet)
        self.assertEqual(record.veterinarian, self.vet)
        self.assertIsNone(record.deleted_at)

    def test_vet_creates_full_record(self):
        payload = self.valid_payload(
            visit_type="ILLNESS",
            reason_for_visit="Vomiting since yesterday",
            clinical_findings="Mild dehydration",
            diagnosis="Gastritis",
            treatment="Fluids and diet",
            prescribed_medication="Synthetic medication 5 mg",
            additional_clinical_notes="Re-check in one week",
        )
        response = self.post_record(self.pet.id, payload)
        self.assertEqual(response.status_code, 201)
        for field, value in payload.items():
            self.assertEqual(response.data[field], value)

    def test_multiple_records_same_pet_same_date_allowed(self):
        first = self.post_record(self.pet.id, self.valid_payload())
        second = self.post_record(self.pet.id, self.valid_payload(visit_type="FOLLOW_UP"))
        self.assertEqual(first.status_code, 201)
        self.assertEqual(second.status_code, 201)
        self.assertNotEqual(first.data["id"], second.data["id"])
        self.assertEqual(MedicalRecord.objects.filter(pet=self.pet).count(), 2)

    def test_past_visit_date_is_accepted(self):
        response = self.post_record(
            self.pet.id, self.valid_payload(visit_date="2025-05-01")
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["visit_date"], "2025-05-01")

    # validation
    def test_future_visit_date_rejected(self):
        tomorrow = (self.today + timedelta(days=1)).isoformat()
        response = self.post_record(self.pet.id, self.valid_payload(visit_date=tomorrow))
        self.assert_problem(response, 422, "VALIDATION_ERROR")
        self.assertIn("visit_date", self.error_fields(response))
        self.assertEqual(MedicalRecord.objects.count(), 0)

    def test_visit_date_and_type_required(self):
        response = self.post_record(self.pet.id, {"diagnosis": "Only a diagnosis"})
        self.assert_problem(response, 422, "VALIDATION_ERROR")
        fields = self.error_fields(response)
        self.assertIn("visit_date", fields)
        self.assertIn("visit_type", fields)
        self.assertEqual(MedicalRecord.objects.count(), 0)

    def test_invalid_visit_type_rejected(self):
        for bad in ("CHECKUP", "illness", ""):
            response = self.post_record(self.pet.id, self.valid_payload(visit_type=bad))
            self.assert_problem(response, 422, "VALIDATION_ERROR")
            self.assertIn("visit_type", self.error_fields(response))

    def test_invalid_date_format_rejected(self):
        response = self.post_record(
            self.pet.id, self.valid_payload(visit_date="not-a-date")
        )
        self.assert_problem(response, 422, "VALIDATION_ERROR")
        self.assertIn("visit_date", self.error_fields(response))

    def test_unknown_and_server_controlled_fields_rejected(self):
        extras = (
            {"veterinarian_id": "1"},
            {"pet_id": str(uuid.uuid4())},
            {"deleted_at": "2026-01-01T00:00:00Z"},
            {"id": str(uuid.uuid4())},
        )
        for extra in extras:
            response = self.post_record(self.pet.id, self.valid_payload(**extra))
            self.assert_problem(response, 422, "VALIDATION_ERROR")
        self.assertEqual(MedicalRecord.objects.count(), 0)

    # access control
    def test_owner_cannot_create_record(self):
        token = self.owner_token(self.owner, self.owner_temp)
        response = self.post_record(self.pet.id, self.valid_payload(), token=token)
        self.assert_problem(response, 403, "FORBIDDEN")
        self.assertEqual(MedicalRecord.objects.count(), 0)

    def test_anonymous_cannot_create_record(self):
        self.client.credentials()
        response = self.client.post(
            f"{API}/pets/{self.pet.id}/medical-records",
            self.valid_payload(),
            format="json",
        )
        self.assert_problem(response, 401, "UNAUTHORIZED")

    def test_unknown_pet_returns_404(self):
        for pet_id in (uuid.uuid4(), "not-a-uuid"):
            response = self.post_record(pet_id, self.valid_payload())
            self.assert_problem(response, 404, "NOT_FOUND")

    def test_vet_with_temporary_password_is_blocked(self):
        User.objects.filter(pk=self.vet.pk).update(must_change_password=True)
        response = self.post_record(self.pet.id, self.valid_payload())
        self.assert_problem(response, 403, "PASSWORD_CHANGE_REQUIRED")
        self.assertEqual(MedicalRecord.objects.count(), 0)

    # read side (owner isolation, read-only history)
    def test_owner_sees_own_pet_records(self):
        self.post_record(self.pet.id, self.valid_payload(diagnosis="Gastritis"))
        token = self.owner_token(self.owner, self.owner_temp)
        response = self.get_records(self.pet.id, token)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data["items"]), 1)
        self.assertEqual(response.data["items"][0]["diagnosis"], "Gastritis")

    def test_other_owner_cannot_see_records(self):
        self.post_record(self.pet.id, self.valid_payload())
        token = self.owner_token(self.other_owner, self.other_temp)
        response = self.get_records(self.pet.id, token)
        self.assert_problem(response, 404, "NOT_FOUND")

    def test_deleted_records_are_not_listed(self):
        self.post_record(self.pet.id, self.valid_payload())
        MedicalRecord.objects.update(deleted_at=timezone.now())
        token = self.owner_token(self.owner, self.owner_temp)
        response = self.get_records(self.pet.id, token)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["items"], [])
