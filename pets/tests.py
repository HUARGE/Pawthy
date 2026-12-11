from datetime import timedelta

from django.utils import timezone
from rest_framework.test import APITestCase

from accounts.models import User
from .models import MedicalRecord, Observation, Pet


class P0EndpointTests(APITestCase):
    def setUp(self):
        self.vet = User.objects.create_user(username="vet", role=User.Role.VET)
        self.a = User.objects.create_user(username="a", owner_id="A-1", role=User.Role.OWNER)
        self.b = User.objects.create_user(username="b", owner_id="B-1", role=User.Role.OWNER)
        self.temp = User.objects.create_user(username="temp", owner_id="T-1", role=User.Role.OWNER, must_change_password=True)
        self.payload = {"name": "Luna", "species_code": "CAT", "sex": "FEMALE",
                        "date_of_birth": "2024-01-01", "birth_date_accuracy": "ESTIMATED",
                        "life_stage": "YOUNG_ADULT", "microchip_status": "NO"}
        self.pet = Pet.objects.create(owner=self.a, **self.payload)
        self.other = Pet.objects.create(owner=self.b, **self.payload)
        self.path = f"/api/v1/pets/{self.pet.pk}"

    def login(self, user):
        self.client.force_authenticate(user=user)

    def test_anonymous_and_temporary_password_gate(self):
        self.assertEqual(self.client.get("/api/v1/pets").status_code, 401)
        self.login(self.temp)
        for path in ("/api/v1/pets", "/api/v1/symptoms", self.path + "/observations"):
            response = self.client.get(path)
            self.assertEqual(response.status_code, 403)
            self.assertEqual(response.data["code"], "PASSWORD_CHANGE_REQUIRED")

    def test_pet_creation_and_validation(self):
        self.login(self.vet)
        path = "/api/v1/pet-owners/A-1/pets"
        response = self.client.post(path, self.payload, format="json")
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data["owner_id"], "A-1")
        self.assertNotIn("microchip_number", response.data)
        self.assertNotEqual(response.data["id"], str(self.pet.pk))
        for changes in ({"life_stage": "PUPPY"}, {"microchip_status": "YES"},
                        {"species_code": "OTHER"}, {"microchip_number": "123"},
                        {"owner_id": "B-1"}, {"name": " "}):
            response = self.client.post(path, {**self.payload, **changes}, format="json")
            self.assertEqual(response.status_code, 422, response.data)
        self.assertEqual(self.client.post("/api/v1/pet-owners/missing/pets", self.payload, format="json").status_code, 404)
        self.login(self.a)
        self.assertEqual(self.client.post(path, self.payload, format="json").status_code, 403)
        self.assertEqual(self.client.get(path).status_code, 403)
        self.assertEqual(self.client.patch(self.path, {"name": "Changed"}, format="json").status_code, 403)

    def test_owner_isolation_and_lists(self):
        self.login(self.a)
        self.assertEqual([row["id"] for row in self.client.get("/api/v1/pets").data["items"]], [str(self.pet.pk)])
        for suffix in ("", "/observations", "/medical-records"):
            self.assertEqual(self.client.get(f"/api/v1/pets/{self.other.pk}{suffix}").status_code, 404)
        self.assertEqual(self.client.get("/api/v1/pets/bad-id").status_code, 404)
        self.assertEqual(self.client.post(f"/api/v1/pets/{self.other.pk}/observations", {"notes": "note"}, format="json").status_code, 404)
        self.login(self.vet)
        first = self.client.get("/api/v1/pets?limit=1").data
        self.assertIsNotNone(first["next_cursor"])
        second = self.client.get("/api/v1/pets", {"limit": 1, "cursor": first["next_cursor"]}).data
        self.assertNotEqual(first["items"][0]["id"], second["items"][0]["id"])
        self.assertIsNone(second["next_cursor"])
        self.assertEqual(self.client.get("/api/v1/pets?limit=0").status_code, 400)
        self.assertEqual(self.client.get("/api/v1/pets?cursor=bad").status_code, 400)

    def test_observations(self):
        self.login(self.a)
        path = self.path + "/observations"
        symptom = {"category": "DIGESTIVE", "symptom_code": "DIARRHEA"}
        for data in ({"notes": "note"}, {"observations": [symptom]}, {"normal_no_concerns": True}):
            response = self.client.post(path, data, format="json")
            self.assertEqual(response.status_code, 201, response.data)
            self.assertEqual(response.data["created_by_owner_id"], "A-1")
        for data in ({}, {"notes": " "}, {"normal_no_concerns": True, "observations": [symptom]},
                     {"observations": [{"category": "DIGESTIVE", "symptom_code": "SWELLING"}]},
                     {"observations": [{"category": "DIGESTIVE", "symptom_code": "DIGESTIVE_OTHER"}]},
                     {"observed_at": (timezone.now() + timedelta(days=1)).isoformat(), "notes": "future"},
                     {"created_by_owner_id": "B-1", "notes": "spoof"}):
            self.assertEqual(self.client.post(path, data, format="json").status_code, 422)
        self.assertEqual(Observation.objects.filter(pet=self.pet).count(), 3)
        self.login(self.vet)
        self.assertEqual(len(self.client.get(path).data["items"]), 3)
        self.assertEqual(self.client.post(path, {"notes": "vet"}, format="json").status_code, 403)

    def test_clinical_read_only_newest_first_and_soft_delete(self):
        old = MedicalRecord.objects.create(pet=self.pet, veterinarian=self.vet, visit_date="2025-01-01", visit_type="ROUTINE_CHECKUP")
        recent = MedicalRecord.objects.create(pet=self.pet, veterinarian=self.vet, visit_date="2025-02-01", visit_type="ILLNESS", diagnosis="Synthetic")
        MedicalRecord.objects.create(pet=self.pet, veterinarian=self.vet, visit_date="2025-03-01", visit_type="OTHER", deleted_at=timezone.now())
        self.login(self.a)
        path = self.path + "/medical-records"
        data = self.client.get(path).data
        self.assertEqual([item["id"] for item in data["items"]], [str(recent.pk), str(old.pk)])
        self.assertEqual(data["items"][0]["diagnosis"], "Synthetic")
        self.assertEqual(self.client.post(path, {}, format="json").status_code, 403)
        self.login(self.b)
        self.assertEqual(self.client.get(path).status_code, 404)
        self.assertEqual(self.client.get(f"/api/v1/pets/{self.other.pk}/medical-records").data, {"items": [], "next_cursor": None})

    def test_veterinarian_pet_patch_validates_merged_state(self):
        self.login(self.vet)
        response = self.client.patch(self.path, {"name": "Luna updated"}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["owner_id"], "A-1")
        self.assertEqual(response.data["id"], str(self.pet.pk))
        for data in ({"species_code": "DOG", "life_stage": "KITTEN"},
                     {"species_code": "OTHER"}, {"owner_id": "B-1"},
                     {"archived_by_owner": True}, {"microchip_status": "YES"}):
            self.assertEqual(self.client.patch(self.path, data, format="json").status_code, 422)
        response = self.client.patch(self.path, {"microchip_status": "YES", "microchip_number": "123456"}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        response = self.client.patch(self.path, {"microchip_status": "NO", "microchip_number": None}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        self.assertNotIn("microchip_number", response.data)
        self.pet.refresh_from_db()
        self.assertEqual(self.pet.microchip_number, "")
        self.assertEqual(self.pet.name, "Luna updated")
        self.login(self.a)
        self.assertEqual(self.client.patch(self.path, {"name": "Forbidden"}, format="json").status_code, 403)

    def test_observation_edit_delete_creator_pet_scope(self):
        self.login(self.a)
        path = self.path + "/observations"
        response = self.client.post(path, {"notes": "original"}, format="json")
        self.assertEqual(response.status_code, 201, response.data)
        detail = path + "/" + response.data["id"]
        created = response.data["created_at"]
        other_pet = Pet.objects.create(owner=self.a, **self.payload)
        wrong_path = f"/api/v1/pets/{other_pet.pk}/observations/{response.data['id']}"
        self.assertEqual(self.client.patch(wrong_path, {"notes": "wrong pet"}, format="json").status_code, 404)
        self.assertEqual(self.client.delete(wrong_path).status_code, 404)
        self.assertEqual(self.client.patch(detail, {"notes": ""}, format="json").status_code, 422)
        self.assertEqual(self.client.patch(detail, {"created_by_owner_id": "B-1"}, format="json").status_code, 422)
        self.assertEqual(self.client.patch(detail, {"observed_at": (timezone.now() + timedelta(days=1)).isoformat()}, format="json").status_code, 422)
        result = self.client.patch(detail, {"notes": "edited"}, format="json")
        self.assertEqual(result.status_code, 200, result.data)
        self.assertEqual(result.data["created_at"], created)
        self.assertEqual(result.data["notes"], "edited")
        self.login(self.b)
        self.assertEqual(self.client.patch(detail, {"notes": "unauthorized"}, format="json").status_code, 404)
        self.assertEqual(self.client.delete(detail).status_code, 404)
        self.login(self.vet)
        self.assertEqual(self.client.patch(detail, {"notes": "vet"}, format="json").status_code, 403)
        self.assertEqual(self.client.delete(detail).status_code, 403)
        self.login(self.a)
        self.assertEqual(self.client.delete(detail).status_code, 204)
        self.assertEqual(self.client.delete(detail).status_code, 404)

    def test_catalogue_and_date_filter_pagination(self):
        self.login(self.a)
        self.assertEqual({x["code"] for x in self.client.get("/api/v1/species").data}, {"CAT", "DOG", "OTHER"})
        catalogue = self.client.get("/api/v1/symptoms").data
        symptom = next(x for x in catalogue if x["code"] == "DIARRHEA")
        path = self.path + "/observations"
        for timestamp in ("2025-01-01T23:30:00+03:00", "2025-01-02T00:30:00+03:00", "2025-01-02T00:30:00+03:00"):
            result = self.client.post(path, {"observed_at": timestamp, "observations": [
                {"category": symptom["category"], "symptom_code": symptom["code"]}
            ]}, format="json")
            self.assertEqual(result.status_code, 201, result.data)
        params = {"from_date": "2025-01-02", "to_date": "2025-01-02", "limit": 1}
        first = self.client.get(path, params).data
        self.assertEqual(len(first["items"]), 1)
        self.assertIsNotNone(first["next_cursor"])
        second = self.client.get(path, {**params, "cursor": first["next_cursor"]}).data
        self.assertEqual(len(second["items"]), 1)
        self.assertNotEqual(first["items"][0]["id"], second["items"][0]["id"])
        self.assertIsNone(second["next_cursor"])
        self.assertEqual(self.client.get(path, {"from_date": "invalid"}).status_code, 400)
        self.assertEqual(self.client.get(path, {"from_date": "2025-01-03", "to_date": "2025-01-02"}).status_code, 400)

    def test_real_bearer_login_and_password_change_flow(self):
        self.temp.set_password("Synthetic-Temp!872")
        self.temp.save(update_fields=["password"])
        Pet.objects.create(owner=self.temp, **self.payload)
        login_url = "/api/v1/auth/login"
        response = self.client.post(login_url, {"owner_id": "T-1", "password": "Synthetic-Temp!872"}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        self.client.credentials(HTTP_AUTHORIZATION="Bearer " + response.data["access_token"])
        self.assertEqual(self.client.get("/api/v1/pets").status_code, 403)
        response = self.client.post("/api/v1/auth/change-password", {
            "current_password": "Synthetic-Temp!872", "new_password": "Synthetic-New!984z",
            "new_password_confirmation": "Synthetic-New!984z"
        }, format="json")
        self.assertEqual(response.status_code, 204, response.data)
        self.assertEqual(self.client.get("/api/v1/pets").status_code, 401)
        self.client.credentials()
        response = self.client.post(login_url, {"owner_id": "T-1", "password": "Synthetic-New!984z"}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        self.client.credentials(HTTP_AUTHORIZATION="Bearer " + response.data["access_token"])
        pets = self.client.get("/api/v1/pets")
        self.assertEqual(pets.status_code, 200, pets.data)
        self.assertEqual([item["owner_id"] for item in pets.data["items"]], ["T-1"])
        self.assertEqual(self.client.get(self.path).status_code, 404)
        self.assertEqual(self.client.post("/api/v1/auth/logout").status_code, 204)
        self.assertEqual(self.client.get("/api/v1/pets").status_code, 401)
