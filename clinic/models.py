from django.db import models


class ClinicContact(models.Model):
    """Single-row table: the clinic's public phone number and message."""

    phone_number = models.CharField(max_length=32, blank=True)
    display_message = models.CharField(max_length=500, blank=True)


# Scheduling data is separate from the existing public contact singleton.
import uuid
from django.conf import settings


class WeeklySchedule(models.Model):
    # One seeded row also serializes all calendar mutations on MySQL.
    id = models.PositiveSmallIntegerField(primary_key=True, default=1, editable=False)
    periods = models.JSONField(default=list)


class CalendarBlock(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    starts_at = models.DateTimeField()
    ends_at = models.DateTimeField()
    status = models.CharField(max_length=9)
    note = models.TextField(blank=True)
    legacy = models.BooleanField(default=False)


class Appointment(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    starts_at = models.DateTimeField()
    ends_at = models.DateTimeField()
    status = models.CharField(max_length=9, default="CONFIRMED")
    visit_reason = models.TextField(blank=True)
    notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)


class AppointmentPet(models.Model):
    appointment = models.ForeignKey(Appointment, on_delete=models.CASCADE, related_name="pets")
    pet = models.ForeignKey("pets.Pet", on_delete=models.PROTECT)
    visit_type = models.CharField(max_length=20, blank=True)
    custom_visit_reason = models.TextField(blank=True)
    notes = models.TextField(blank=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["appointment", "pet"], name="unique_appointment_pet")]


class AppointmentNotice(models.Model):
    """Persistent owner-only history of committed, owner-visible appointment changes."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    appointment = models.ForeignKey(Appointment, on_delete=models.PROTECT, related_name="notices")
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="appointment_notices")
    kind = models.CharField(max_length=9, choices=(("UPDATED", "Updated"), ("CANCELLED", "Cancelled")))
    starts_at = models.DateTimeField()
    ends_at = models.DateTimeField()
    status = models.CharField(max_length=9)
    created_at = models.DateTimeField(auto_now_add=True)
    read_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        indexes = [models.Index(fields=["owner", "-created_at", "-id"])]
