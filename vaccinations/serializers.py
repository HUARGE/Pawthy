import uuid

from django.utils import timezone
from rest_framework import serializers

from accounts.models import User
from pets.catalogues import CLINIC_TZ
from pets.serializers import StrictSerializer

from .models import Vaccination
from .services import reminder_status


class VaccinationSerializer(serializers.ModelSerializer):
    pet_id = serializers.UUIDField(read_only=True)
    next_due_date = serializers.DateField(read_only=True)
    previous_vaccination_id = serializers.UUIDField(read_only=True)

    class Meta:
        model = Vaccination
        fields = (
            "id",
            "pet_id",
            "vaccine_name",
            "administration_date",
            "next_due_date",
            "additional_notes",
            "previous_vaccination_id",
        )
        read_only_fields = fields

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if data.get("previous_vaccination_id") is None:
            data.pop("previous_vaccination_id", None)
        return data


class VaccinationInputSerializer(StrictSerializer, serializers.Serializer):
    vaccine_name = serializers.CharField(max_length=255)
    administration_date = serializers.DateField()
    next_due_date = serializers.DateField(required=False, allow_null=True)
    additional_notes = serializers.CharField(required=False, allow_blank=True)
    previous_vaccination_id = serializers.CharField(required=False)

    def validate_administration_date(self, value):
        if value > timezone.localdate(timezone=CLINIC_TZ):
            raise serializers.ValidationError("Administration date cannot be in the future.")
        return value

    def validate(self, attrs):
        instance = self.instance
        administered = attrs.get(
            "administration_date", instance.administration_date if instance else None
        )
        if "next_due_date" in attrs:
            due = attrs["next_due_date"]
        else:
            due = instance.next_due_date if instance else None
        if due and administered and due < administered:
            raise serializers.ValidationError(
                {"next_due_date": "Next due date cannot be before the administration date."}
            )
        if "previous_vaccination_id" in attrs:
            attrs["previous_vaccination"] = self._resolve_previous(
                attrs.pop("previous_vaccination_id")
            )
        return attrs

    def _resolve_previous(self, raw):
        try:
            key = uuid.UUID(str(raw))
        except ValueError:
            key = None
        previous = None
        if key is not None:
            previous = Vaccination.objects.filter(pk=key, pet=self.context["pet"]).first()
        if previous is None or (self.instance and previous.pk == self.instance.pk):
            raise serializers.ValidationError(
                {"previous_vaccination_id": "Must reference another vaccination of the same pet."},
                code="previous_vaccination_invalid",
            )
        return previous


class ReminderSerializer(serializers.Serializer):
    def to_representation(self, vaccination):
        today = timezone.localdate(timezone=CLINIC_TZ)
        data = {
            "id": str(vaccination.pk),
            "pet_id": str(vaccination.pet_id),
            "pet_name": vaccination.pet.name,
            "owner_id": vaccination.pet.owner.owner_id,
            "vaccine_name": vaccination.vaccine_name,
            "due_date": vaccination.reminder_due_date.isoformat(),
            "status": reminder_status(vaccination, today),
        }
        request = self.context.get("request")
        if request and request.user.role == User.Role.OWNER:
            data["read_at"] = vaccination.reminder_read_at.isoformat() if vaccination.reminder_read_at else None
        return data
