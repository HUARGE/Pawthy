import uuid

from django.conf import settings
from django.db import models


class Vaccination(models.Model):
    ACTIVE = "ACTIVE"
    COMPLETED = "COMPLETED"
    DISCONTINUED = "DISCONTINUED"
    REMINDER_STATES = (
        (ACTIVE, "Active"),
        (COMPLETED, "Completed"),
        (DISCONTINUED, "Discontinued"),
    )

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    pet = models.ForeignKey("pets.Pet", on_delete=models.PROTECT, related_name="vaccinations")
    veterinarian = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="vaccinations"
    )
    vaccine_name = models.CharField(max_length=255)
    administration_date = models.DateField()
    additional_notes = models.TextField(blank=True)
    previous_vaccination = models.ForeignKey(
        "self", null=True, blank=True, on_delete=models.SET_NULL, related_name="followed_by"
    )
    # The reminder lives on the vaccination. An empty state means "no reminder".
    reminder_due_date = models.DateField(null=True, blank=True)
    reminder_state = models.CharField(
        max_length=12, blank=True, default="", choices=REMINDER_STATES
    )
    reminder_read_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    @property
    def next_due_date(self):
        """Manually entered due date; None once the reminder was cleared."""
        if self.reminder_state in (self.ACTIVE, self.COMPLETED):
            return self.reminder_due_date
        return None
