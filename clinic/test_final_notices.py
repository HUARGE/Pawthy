"""Appointment notices are committed atomically and scoped to the owner."""
from datetime import datetime, timedelta

from rest_framework.test import APITestCase
from accounts.models import User
from clinic.models import AppointmentNotice, WeeklySchedule
from pets.catalogues import CLINIC_TZ
from pets.models import Pet
from django.utils import timezone


class NoticeTests(APITestCase):
    def setUp(self):
        self.owner = User.objects.create_user(username="owner", owner_id="OWN-030000")
        self.other = User.objects.create_user(username="other", owner_id="OWN-040000")
        self.vet = User.objects.create_user(username="vet-notice", role=User.Role.VET)
        self.day = timezone.localdate(timezone=CLINIC_TZ)+timedelta(days=1)
        self.start = datetime.combine(self.day, datetime.min.time(), CLINIC_TZ).replace(hour=10)
        self.pet = Pet.objects.create(owner=self.owner, name="Luna", species_code="CAT", date_of_birth=self.day-timedelta(days=500), sex="FEMALE", life_stage="YOUNG_ADULT", birth_date_accuracy="EXACT", microchip_status="NO")
        WeeklySchedule.objects.update_or_create(pk=1, defaults={"periods": [{"day_of_week":self.start.isoweekday(),"start_time":"09:00","end_time":"17:00"}]})
        self.client.force_authenticate(self.vet)
        result = self.client.post("/api/v1/appointments", {"owner_id": self.owner.owner_id,
            "starts_at":self.start.isoformat(), "ends_at":(self.start+timedelta(minutes=30)).isoformat(),
            "pets":[{"pet_id": str(self.pet.pk)}]}, format="json")
        self.assertEqual(result.status_code, 201, result.data)
        self.path="/api/v1/appointments/"+result.data["id"]
        self.notices="/api/v1/me/appointment-notifications"

    def test_update_cancel_read_and_privacy(self):
        self.assertEqual(AppointmentNotice.objects.count(), 0)
        self.assertEqual(self.client.patch(self.path, {"notes": "Vet only"}, format="json").status_code, 200)
        self.assertEqual(AppointmentNotice.objects.count(), 0)
        change={"starts_at": (self.start+timedelta(hours=1)).isoformat(), "ends_at": (self.start+timedelta(hours=1, minutes=30)).isoformat()}
        self.assertEqual(self.client.patch(self.path, change, format="json").status_code, 200)
        self.assertEqual(self.client.patch(self.path, change, format="json").status_code, 200)
        self.assertEqual(AppointmentNotice.objects.count(), 1)
        self.assertEqual(self.client.patch(self.path, {"starts_at":self.start.replace(hour=18).isoformat(), "ends_at": self.start.replace(hour=19).isoformat()}, format="json").status_code, 409)
        self.assertEqual(AppointmentNotice.objects.count(), 1)
        self.assertEqual(self.client.patch(self.path, {"status":"CANCELLED"}, format="json").status_code, 200)
        self.assertEqual(self.client.patch(self.path, {"status":"CANCELLED"}, format="json").status_code, 200)
        self.assertEqual(AppointmentNotice.objects.count(), 2)
        self.assertEqual(self.client.get(self.notices).status_code, 403)
        self.client.force_authenticate(self.owner)
        notices=self.client.get(self.notices).data["items"]
        self.assertEqual([n["kind"] for n in notices], ["CANCELLED","UPDATED"])
        self.assertNotIn("Vet only", str(notices))
        self.assertIsNone(notices[0]["read_at"])
        notice_path=self.notices+"/"+notices[0]["id"]
        first=self.client.patch(notice_path, {"read":True}, format="json")
        self.assertEqual(first.status_code, 200, first.data)
        self.assertIsNotNone(first.data["read_at"])
        self.assertEqual(self.client.patch(notice_path, {"read":True}, format="json").data["read_at"], first.data["read_at"])
        self.assertEqual(self.client.patch(notice_path, {"read":False}, format="json").status_code, 422)
        self.assertEqual(self.client.patch(self.notices + "/not-a-uuid",
                                           {"read": True}, format="json").status_code, 404)
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.get(self.notices).data["items"], [])
        self.assertEqual(self.client.patch(notice_path, {"read":True}, format="json").status_code, 404)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(self.notices).status_code, 401)
