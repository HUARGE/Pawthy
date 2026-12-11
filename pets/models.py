import uuid

from django.conf import settings
from django.db import models
from django.utils import timezone


class Pet(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="pets")
    name = models.CharField(max_length=255)
    species_code = models.CharField(max_length=8)
    other_species_name = models.CharField(max_length=255, blank=True)
    breed = models.CharField(max_length=255, blank=True)
    date_of_birth = models.DateField()
    sex = models.CharField(max_length=7)
    life_stage = models.CharField(max_length=32)
    birth_date_accuracy = models.CharField(max_length=9)
    microchip_status = models.CharField(max_length=3)
    microchip_number = models.CharField(max_length=255, blank=True)
    clinical_status = models.CharField(max_length=24, default="ACTIVE")
    archived_by_owner = models.BooleanField(default=False)


class Observation(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    pet = models.ForeignKey(Pet, on_delete=models.PROTECT, related_name="health_observations")
    creator = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="health_observations")
    observed_at = models.DateTimeField(default=timezone.now)
    observations = models.JSONField(default=list, blank=True)
    normal_no_concerns = models.BooleanField(default=False)
    notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)


class MedicalRecord(models.Model):
    """Shared clinical record storage; veterinarian write workflow belongs to US-07."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    pet = models.ForeignKey(Pet, on_delete=models.PROTECT, related_name="medical_records")
    veterinarian = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="medical_records")
    visit_date = models.DateField()
    visit_type = models.CharField(max_length=20)
    reason_for_visit = models.TextField(blank=True)
    clinical_findings = models.TextField(blank=True)
    diagnosis = models.TextField(blank=True)
    treatment = models.TextField(blank=True)
    prescribed_medication = models.TextField(blank=True)
    additional_clinical_notes = models.TextField(blank=True)
    deleted_at = models.DateTimeField(null=True, blank=True)
