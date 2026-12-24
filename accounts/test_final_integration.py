"""Sprint 4 follow-up: real authentication, durable preferences and logout race."""
from django.core.cache import cache
from rest_framework.authtoken.models import Token
from rest_framework.test import APITestCase, APIRequestFactory, force_authenticate

from accounts.models import User
from accounts.services import create_owner
from accounts.views import LogoutView

API = "/api/v1"


class FinalAccountTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.owner, self.temporary = create_owner(full_name="Synthetic Owner", phone_number="5551110001")
        self.other = User.objects.create_user(username="other", owner_id="OWN-612345", role=User.Role.OWNER)
        self.vet = User.objects.create_user(username="vet", role=User.Role.VET)

    def auth(self, user):
        self.client.force_authenticate(user=user)

    def test_theme_and_tutorial_are_account_scoped(self):
        self.owner.must_change_password = False
        self.owner.save(update_fields=["must_change_password"])
        self.auth(self.owner)
        self.assertEqual(self.client.get(API+"/me/theme").data, {"theme": "LIGHT"})
        self.assertEqual(self.client.patch(API+"/me/theme", {"theme": "DARK"}, format="json").status_code, 200)
        self.assertEqual(self.client.patch(API+"/me/theme", {"theme": "SEA"}, format="json").status_code, 422)
        self.assertEqual(self.client.patch(API+"/me/theme", {"theme": "LIGHT", "owner_id": self.other.owner_id}, format="json").status_code, 422)
        self.assertEqual(self.client.get(API+"/me/guided-tour").data, {"status": "NOT_STARTED"})
        self.assertEqual(self.client.patch(API+"/me/guided-tour", {"status": "SKIPPED"}, format="json").data, {"status": "SKIPPED"})
        self.assertEqual(self.client.patch(API+"/me/guided-tour", {"status": "COMPLETED"}, format="json").data, {"status": "SKIPPED"})
        self.auth(self.other)
        self.assertEqual(self.client.get(API+"/me/theme").data, {"theme": "LIGHT"})
        self.assertEqual(self.client.patch(API+"/me/guided-tour", {"status": "COMPLETED"}, format="json").data, {"status": "COMPLETED"})
        self.auth(self.vet)
        self.assertEqual(self.client.get(API+"/me/guided-tour").status_code, 403)
        self.assertEqual(self.client.patch(API+"/me/guided-tour", {"status": "SKIPPED"}, format="json").status_code, 403)
        self.auth(User.objects.get(pk=self.owner.pk))
        self.assertEqual(self.client.get(API+"/me/theme").data, {"theme": "DARK"})
        self.assertEqual(self.client.get(API+"/me/guided-tour").data, {"status": "SKIPPED"})
        self.client.force_authenticate(user=None)
        self.assertEqual(self.client.get(API+"/me/theme").status_code, 401)

    def test_phone_changes_only_own_phone(self):
        self.owner.must_change_password = False
        self.owner.save(update_fields=["must_change_password"])
        self.auth(self.owner)
        r = self.client.patch(API+"/me/contact", {"phone_number": "+90 (555) 123 45 67"}, format="json")
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual(r.data, {"phone_number": "+905551234567"})
        self.owner.refresh_from_db()
        self.assertEqual(self.owner.phone, "+905551234567")
        self.assertEqual(self.client.patch(API+"/me/contact", {"phone_number": "bad"}, format="json").status_code, 422)
        self.auth(self.vet)
        self.assertEqual(self.client.patch(API+"/me/contact", {"phone_number": "5551112222"}, format="json").status_code, 403)

    def test_password_change_old_rejected_new_accepted_archive_requests(self):
        def login(password):
            self.client.credentials()
            return self.client.post(API+"/auth/login", {"owner_id": self.owner.owner_id, "password": password}, format="json")
        first = login(self.temporary)
        self.assertEqual(first.status_code, 200)
        self.assertTrue(first.data["must_change_password"])
        self.client.credentials(HTTP_AUTHORIZATION="Bearer " + first.data["access_token"])
        self.assertEqual(self.client.get(API+"/me/guided-tour").status_code, 403)
        new = "Final-Integration!9861"
        change = self.client.post(API+"/auth/change-password", {"current_password": self.temporary,
            "new_password": new, "new_password_confirmation": new}, format="json")
        self.assertEqual(change.status_code, 204)
        self.assertEqual(self.client.get(API+"/pets").status_code, 401)
        self.assertEqual(login(self.temporary).status_code, 401)
        fresh = login(new)
        self.assertEqual(fresh.status_code, 200)
        self.assertFalse(fresh.data["must_change_password"])
        self.client.credentials(HTTP_AUTHORIZATION="Bearer " + fresh.data["access_token"])
        for flag in ("true", "false", "true"):
            self.assertEqual(self.client.get(API+"/pets", {"include_archived": flag}).status_code, 200)
        self.assertEqual(self.client.get(API+"/me/guided-tour").data, {"status": "NOT_STARTED"})
        self.assertEqual(self.client.patch(API+"/me/guided-tour", {"status": "COMPLETED"}, format="json").status_code, 200)
        fresh = login(new)
        self.client.credentials(HTTP_AUTHORIZATION="Bearer " + fresh.data["access_token"])
        self.assertEqual(self.client.get(API+"/me/guided-tour").data, {"status": "COMPLETED"})

    def test_delayed_logout_does_not_revoke_replacement_token(self):
        old = Token.objects.create(user=self.owner)
        request = APIRequestFactory().post(API+"/auth/logout", {})
        force_authenticate(request, user=self.owner, token=old)
        Token.objects.filter(pk=old.pk).delete()
        replacement = Token.objects.create(user=self.owner)
        self.assertEqual(LogoutView.as_view()(request).status_code, 204)
        self.assertTrue(Token.objects.filter(pk=replacement.pk).exists())
