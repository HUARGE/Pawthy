from datetime import timedelta

from django.db import transaction
from django.db.models import Q

from .models import Vaccination

REMINDER_STATUSES = ("UPCOMING", "DUE_TODAY", "OVERDUE", "COMPLETED", "DISCONTINUED")


def _complete_previous(previous):
    if previous is not None and previous.reminder_state == Vaccination.ACTIVE:
        previous.reminder_state = Vaccination.COMPLETED
        previous.save(update_fields=["reminder_state"])


@transaction.atomic
def create_vaccination(*, pet, veterinarian, data):
    due = data.get("next_due_date")
    vaccination = Vaccination(
        pet=pet,
        veterinarian=veterinarian,
        vaccine_name=data["vaccine_name"],
        administration_date=data["administration_date"],
        additional_notes=data.get("additional_notes", ""),
        previous_vaccination=data.get("previous_vaccination"),
    )
    if due:
        vaccination.reminder_due_date = due
        vaccination.reminder_state = Vaccination.ACTIVE
    vaccination.save()
    _complete_previous(vaccination.previous_vaccination)
    return vaccination


@transaction.atomic
def update_vaccination(vaccination, data):
    for field in ("vaccine_name", "administration_date", "additional_notes"):
        if field in data:
            setattr(vaccination, field, data[field])
    if "next_due_date" in data:
        due = data["next_due_date"]
        if due is None:
            # Clearing keeps the record and the old date but discontinues the reminder.
            if vaccination.reminder_state == Vaccination.ACTIVE:
                vaccination.reminder_state = Vaccination.DISCONTINUED
        else:
            if due != vaccination.reminder_due_date or vaccination.reminder_state != Vaccination.ACTIVE:
                vaccination.reminder_read_at = None
            vaccination.reminder_due_date = due
            vaccination.reminder_state = Vaccination.ACTIVE
    if "previous_vaccination" in data:
        vaccination.previous_vaccination = data["previous_vaccination"]
    vaccination.save()
    if "previous_vaccination" in data:
        _complete_previous(vaccination.previous_vaccination)
    return vaccination


def reminder_status(vaccination, today):
    if vaccination.reminder_state == Vaccination.COMPLETED:
        return "COMPLETED"
    if (
        vaccination.reminder_state == Vaccination.DISCONTINUED
        or vaccination.pet.clinical_status == "DECEASED"
    ):
        return "DISCONTINUED"
    due = vaccination.reminder_due_date
    if due < today:
        return "OVERDUE"
    if due == today:
        return "DUE_TODAY"
    return "UPCOMING"


def reminder_filter(status, today):
    """Database equivalent of reminder_status. status=None is the default visible set."""
    active = Q(reminder_state=Vaccination.ACTIVE) & ~Q(pet__clinical_status="DECEASED")
    upcoming = active & Q(reminder_due_date__gt=today)
    due_today = active & Q(reminder_due_date=today)
    overdue = active & Q(reminder_due_date__lt=today)
    if status is None:
        within_window = upcoming & Q(reminder_due_date__lte=today + timedelta(days=7))
        return within_window | due_today | overdue
    return {
        "UPCOMING": upcoming,
        "DUE_TODAY": due_today,
        "OVERDUE": overdue,
        "COMPLETED": Q(reminder_state=Vaccination.COMPLETED),
        "DISCONTINUED": Q(reminder_state=Vaccination.DISCONTINUED)
        | (Q(reminder_state=Vaccination.ACTIVE) & Q(pet__clinical_status="DECEASED")),
    }[status]
