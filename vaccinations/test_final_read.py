"""Read acknowledgement must not change clinical reminder state."""
from datetime import timedelta

from django.utils import timezone
from rest_framework.test import APITestCase

from accounts.models import User
from pets.catalogues import CLINIC_TZ
from pets.models import Pet
from vaccinations.models import Vaccination

class ReminderReadTests(APITestCase):
    def test_read_independent_and_owner_scoped(self):
        vet = User.objects.create_user(username="vet", role=User.Role.VET)
        owner = User.objects.create_user(username="owner", owner_id="OWN-112233")
        other = User.objects.create_user(username="other", owner_id="OWN-223344")
        today = timezone.localdate(timezone=CLINIC_TZ)
        pet = Pet.objects.create(owner=owner, name="Synthetic", species_code="CAT", date_of_birth=today-timedelta(days=500),
            sex="UNKNOWN", life_stage="YOUNG_ADULT", birth_date_accuracy="EXACT", microchip_status="NO")
        vaccine = Vaccination.objects.create(pet=pet, veterinarian=vet, vaccine_name="Synthetic vaccine",
            administration_date=today, reminder_due_date=today+timedelta(days=6), reminder_state=Vaccination.ACTIVE)
        read = f"/api/v1/vaccination-reminders/{vaccine.pk}/read"
        detail = f"/api/v1/pets/{pet.pk}/vaccinations/{vaccine.pk}"
        self.client.force_authenticate(owner)
        self.assertIsNone(self.client.get("/api/v1/vaccination-reminders").data["items"][0]["read_at"])
        result = self.client.patch(read, {"read":True}, format="json")
        self.assertEqual(result.status_code, 200, result.data)
        self.assertEqual(result.data["status"], "UPCOMING")
        self.assertIsNotNone(result.data["read_at"])
        self.assertEqual(self.client.patch(read, {"read":True}, format="json").data["read_at"], result.data["read_at"])
        self.assertEqual(self.client.patch(read, {"read":False}, format="json").status_code, 422)
        self.assertEqual(self.client.patch("/api/v1/vaccination-reminders/not-a-uuid/read",
                                           {"read": True}, format="json").status_code, 404)
        self.client.force_authenticate(other)
        self.assertEqual(self.client.patch(read, {"read":True}, format="json").status_code, 404)
        self.client.force_authenticate(vet)
        self.assertEqual(self.client.patch(read, {"read":True}, format="json").status_code, 403)
        self.assertEqual(self.client.patch(detail, {"next_due_date":str(today+timedelta(days=7))}, format="json").status_code, 200)
        vaccine.refresh_from_db()
        self.assertIsNone(vaccine.reminder_read_at)
        self.assertEqual(vaccine.reminder_state, Vaccination.ACTIVE)
        self.client.force_authenticate(owner)
        self.assertEqual(len(self.client.get("/api/v1/vaccination-reminders").data["items"]),1)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.patch(read, {"read":True}, format="json").status_code, 401)
