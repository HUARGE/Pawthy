import uuid

import django.db.models.deletion
import django.utils.timezone
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):
    initial = True
    dependencies = [migrations.swappable_dependency(settings.AUTH_USER_MODEL)]
    operations = [
        migrations.CreateModel(
            name="Pet",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("name", models.CharField(max_length=255)),
                ("species_code", models.CharField(max_length=8)),
                ("other_species_name", models.CharField(blank=True, max_length=255)),
                ("breed", models.CharField(blank=True, max_length=255)),
                ("date_of_birth", models.DateField()),
                ("sex", models.CharField(max_length=7)),
                ("life_stage", models.CharField(max_length=32)),
                ("birth_date_accuracy", models.CharField(max_length=9)),
                ("microchip_status", models.CharField(max_length=3)),
                ("microchip_number", models.CharField(blank=True, max_length=255)),
                ("clinical_status", models.CharField(default="ACTIVE", max_length=24)),
                ("archived_by_owner", models.BooleanField(default=False)),
                ("owner", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="pets", to=settings.AUTH_USER_MODEL)),
            ],
        ),
        migrations.CreateModel(
            name="Observation",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("observed_at", models.DateTimeField(default=django.utils.timezone.now)),
                ("observations", models.JSONField(blank=True, default=list)),
                ("normal_no_concerns", models.BooleanField(default=False)),
                ("notes", models.TextField(blank=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("creator", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="health_observations", to=settings.AUTH_USER_MODEL)),
                ("pet", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="health_observations", to="pets.pet")),
            ],
        ),
        migrations.CreateModel(
            name="MedicalRecord",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("visit_date", models.DateField()),
                ("visit_type", models.CharField(max_length=20)),
                ("reason_for_visit", models.TextField(blank=True)),
                ("clinical_findings", models.TextField(blank=True)),
                ("diagnosis", models.TextField(blank=True)),
                ("treatment", models.TextField(blank=True)),
                ("prescribed_medication", models.TextField(blank=True)),
                ("additional_clinical_notes", models.TextField(blank=True)),
                ("deleted_at", models.DateTimeField(blank=True, null=True)),
                ("pet", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="medical_records", to="pets.pet")),
                ("veterinarian", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="medical_records", to=settings.AUTH_USER_MODEL)),
            ],
        ),
    ]
