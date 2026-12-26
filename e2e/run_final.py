"""Run from the project root with python e2e/run_final.py. Uses a temporary SQLite DB."""

import os
import secrets
import sys
import tempfile
import threading
import unittest
from datetime import datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


def seed():
    from django.core.management import call_command
    from django.utils import timezone
    from rest_framework.test import APIClient

    from accounts.models import User
    from accounts.services import create_owner
    from clinic.models import WeeklySchedule
    from pets.catalogues import CLINIC_TZ
    from pets.models import MedicalRecord, Pet
    from vaccinations.models import Vaccination

    call_command("migrate", interactive=False, verbosity=0)
    call_command("seed_test_data")
    User.objects.update(tutorial_status="COMPLETED")
    vet = User.objects.get(email="vet@example.com")
    mia, rex = Pet.objects.get(name="Mia"), Pet.objects.get(name="Rex")
    today = timezone.localdate(timezone=CLINIC_TZ)
    record = MedicalRecord.objects.create(
        pet=mia,
        veterinarian=vet,
        visit_date=today,
        visit_type="CHECKUP",
        reason_for_visit="LongText" * 30,
        diagnosis="Healthy",
    )
    os.environ["PAWTHY_TEST_RECORD_ID"] = str(record.pk)
    doses = {}
    for pet, offset, name in [
        (mia, 8, "Outside"),
        (mia, 7, "Week"),
        (mia, 1, "Tomorrow"),
        (mia, 0, "Today"),
        (mia, -1, "Late"),
        (rex, 1, "RexOnly"),
        (mia, None, "NoDate"),
        (mia, -2, "PastDose"),
    ]:
        doses[name] = Vaccination.objects.create(
            pet=pet,
            veterinarian=vet,
            vaccine_name=name,
            administration_date=today - timedelta(days=30),
            reminder_due_date=today + timedelta(days=offset)
            if offset is not None
            else None,
            reminder_state="ACTIVE" if offset is not None else "",
        )
    api = APIClient(HTTP_HOST="localhost")
    api.force_authenticate(vet)

    def check(response, expected):
        if response.status_code != expected:
            raise RuntimeError(
                f"Fixture request returned {response.status_code}, expected {expected}"
            )
        return response.data

    check(
        api.post(
            f"/api/v1/pets/{mia.pk}/vaccinations",
            {
                "vaccine_name": "Booster",
                "administration_date": today.isoformat(),
                "previous_vaccination_id": str(doses["PastDose"].pk),
            },
            format="json",
        ),
        201,
    )
    WeeklySchedule.objects.update_or_create(
        pk=1,
        defaults={
            "periods": [
                {"day_of_week": day, "start_time": "09:00", "end_time": "17:00"}
                for day in range(1, 8)
            ]
        },
    )
    start = datetime.combine(today + timedelta(days=1), datetime.min.time(), CLINIC_TZ)

    def slot(hour):
        return {
            "starts_at": start.replace(hour=hour).isoformat(),
            "ends_at": start.replace(hour=hour, minute=30).isoformat(),
        }

    for hour in (10, 12):
        item = check(
            api.post(
                "/api/v1/appointments",
                {
                    **slot(hour),
                    "owner_id": mia.owner.owner_id,
                    "pets": [{"pet_id": str(mia.pk)}],
                    "notes": "VetOnly",
                },
                format="json",
            ),
            201,
        )
        change = slot(11) if hour == 10 else {"status": "CANCELLED"}
        check(
            api.patch("/api/v1/appointments/" + item["id"], change, format="json"), 200
        )
    owner, temp = create_owner(full_name="QA Fresh", phone_number="5550000099")
    os.environ.update(QA_OWNER=owner.owner_id, QA_TEMP=temp)


def run(directory):
    os.environ.update(
        APP_ENV="test",
        TEST_PASSWORD=secrets.token_urlsafe(20) + "!9a",
        DB_ENGINE="sqlite",
        DEBUG="True",
        DJANGO_SETTINGS_MODULE="config.settings",
    )
    import django
    from django.conf import settings
    from django.core.servers.basehttp import ThreadedWSGIServer, WSGIRequestHandler
    from django.core.wsgi import get_wsgi_application

    settings.DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": str(Path(directory) / "qa.sqlite3"),
        }
    }
    settings.MEDIA_ROOT = directory
    settings.ALLOWED_HOSTS = ["localhost", "127.0.0.1"]
    django.setup()
    seed()

    class QuietHandler(WSGIRequestHandler):
        def log_message(self, *args):
            pass

    with ThreadedWSGIServer(("127.0.0.1", 8001), QuietHandler) as server:
        server.set_app(get_wsgi_application())
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            loader = unittest.defaultTestLoader
            suite = (
                loader.loadTestsFromNames(sys.argv[1:])
                if len(sys.argv) > 1
                else loader.discover(str(ROOT / "e2e"))
            )
            result = unittest.TextTestRunner(verbosity=2).run(suite)
            return result.wasSuccessful() and not result.skipped and result.testsRun > 0
        finally:
            server.shutdown()
            thread.join()
            from django.db import connections

            connections.close_all()


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp:
        sys.exit(0 if run(tmp) else 1)
