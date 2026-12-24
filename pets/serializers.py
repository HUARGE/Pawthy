from collections.abc import Mapping

from django.utils import timezone
from rest_framework import serializers

from .catalogues import CLINIC_TZ, LIFE_STAGES, SYMPTOM_GROUPS
from .models import ClinicalPhoto, MedicalRecord, Observation, Pet


class StrictSerializer:
    def to_internal_value(self, data):
        if isinstance(data, Mapping):
            unknown = set(data) - {name for name, field in self.fields.items() if not field.read_only}
            if unknown:
                raise serializers.ValidationError({name: "Unexpected field." for name in sorted(unknown)})
        return super().to_internal_value(data)


class PetSerializer(StrictSerializer, serializers.ModelSerializer):
    owner_id = serializers.CharField(source="owner.owner_id", read_only=True)
    species_code = serializers.ChoiceField(choices=list(LIFE_STAGES))
    sex = serializers.ChoiceField(choices=("FEMALE", "MALE", "UNKNOWN"))
    birth_date_accuracy = serializers.ChoiceField(choices=("EXACT", "ESTIMATED"))
    microchip_status = serializers.ChoiceField(choices=("YES", "NO"))
    estimated_age_months = serializers.SerializerMethodField()
    clinical_photo_url = serializers.SerializerMethodField()
    birthday_today = serializers.SerializerMethodField()

    class Meta:
        model = Pet
        fields = ("id", "owner_id", "name", "species_code", "other_species_name", "breed",
                  "date_of_birth", "estimated_age_months", "sex", "life_stage", "birth_date_accuracy",
                  "microchip_status", "microchip_number", "clinical_status", "archived_by_owner",
                  "clinical_photo_url", "birthday_today")
        read_only_fields = ("id", "clinical_status", "archived_by_owner")

    def validate(self, attrs):
        species = attrs["species_code"]
        stage = attrs["life_stage"].strip().upper().replace(" ", "_")
        if stage not in LIFE_STAGES[species]:
            raise serializers.ValidationError({"life_stage": "Invalid life stage for species."})
        attrs["life_stage"] = stage
        if species == "OTHER" and not attrs.get("other_species_name"):
            raise serializers.ValidationError({"other_species_name": "Required for OTHER species."})
        if attrs["date_of_birth"] > timezone.localdate(timezone=CLINIC_TZ):
            raise serializers.ValidationError({"date_of_birth": "Birth date cannot be in the future."})
        if attrs["microchip_status"] == "YES" and not attrs.get("microchip_number"):
            raise serializers.ValidationError({"microchip_number": "Required when microchip_status is YES."})
        if attrs["microchip_status"] == "NO" and "microchip_number" in attrs:
            raise serializers.ValidationError({"microchip_number": "Omit when microchip_status is NO."})
        return attrs

    def get_estimated_age_months(self, pet):
        today = timezone.localdate(timezone=CLINIC_TZ)
        dob = pet.date_of_birth
        return max(0, (today.year - dob.year) * 12 + today.month - dob.month - (today.day < dob.day))

    def get_clinical_photo_url(self, pet):
        if not pet.pk:
            return None
        present = getattr(pet, "has_clinical_photo", None)
        if present is None:
            present = ClinicalPhoto.objects.filter(pet=pet).exists()
        if not present:
            return None
        path = f"/api/v1/pets/{pet.pk}/clinical-photo"
        request = self.context.get("request")
        return request.build_absolute_uri(path) if request else path

    def get_birthday_today(self, pet):
        today = timezone.localdate(timezone=CLINIC_TZ)
        birth = pet.date_of_birth
        return bool(birth and pet.birth_date_accuracy == "EXACT" and
                    pet.clinical_status == "ACTIVE" and not pet.archived_by_owner and
                    (birth.month, birth.day) == (today.month, today.day))

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if not data.get("clinical_photo_url"):
            data.pop("clinical_photo_url", None)
        if instance.microchip_status == "NO":
            data.pop("microchip_number", None)
        if instance.species_code != "OTHER":
            data.pop("other_species_name", None)
        return data


class VetPetUpdateSerializer(PetSerializer):
    clinical_status = serializers.ChoiceField(
        choices=("ACTIVE", "DECEASED", "NO_LONGER_AT_CLINIC"), required=False
    )
    microchip_number = serializers.CharField(
        max_length=255, required=False, allow_null=True
    )

    class Meta(PetSerializer.Meta):
        read_only_fields = ("id", "archived_by_owner")

    def validate(self, attrs):
        pet = self.instance
        species = attrs.get("species_code", pet.species_code)
        stage = attrs.get("life_stage", pet.life_stage).strip().upper().replace(" ", "_")
        if stage not in LIFE_STAGES[species]:
            raise serializers.ValidationError({"life_stage": "Invalid life stage for species."})
        if "life_stage" in attrs:
            attrs["life_stage"] = stage
        other = attrs.get("other_species_name", pet.other_species_name)
        if species == "OTHER" and not other:
            raise serializers.ValidationError({"other_species_name": "Required for OTHER species."})
        if species != "OTHER":
            attrs["other_species_name"] = ""
        if attrs.get("date_of_birth", pet.date_of_birth) > timezone.localdate(timezone=CLINIC_TZ):
            raise serializers.ValidationError({"date_of_birth": "Birth date cannot be in the future."})
        status = attrs.get("microchip_status", pet.microchip_status)
        number = attrs.get("microchip_number", pet.microchip_number)
        if status == "YES" and not number:
            raise serializers.ValidationError({"microchip_number": "Required when microchip_status is YES."})
        if status == "NO":
            if attrs.get("microchip_number"):
                raise serializers.ValidationError({"microchip_number": "A number requires microchip_status YES."})
            attrs["microchip_number"] = ""
        return attrs


class ObservationItemSerializer(StrictSerializer, serializers.Serializer):
    category = serializers.ChoiceField(choices=list(SYMPTOM_GROUPS))
    symptom_code = serializers.CharField(max_length=80)
    custom_description = serializers.CharField(required=False, allow_blank=True)

    def validate(self, attrs):
        code = attrs["symptom_code"]
        if code not in SYMPTOM_GROUPS[attrs["category"]]:
            raise serializers.ValidationError({"symptom_code": "Unknown symptom for category."})
        if code.endswith("_OTHER") and not attrs.get("custom_description"):
            raise serializers.ValidationError({"custom_description": "Required for Other symptoms."})
        return attrs


class ObservationSerializer(StrictSerializer, serializers.ModelSerializer):
    pet_id = serializers.UUIDField(read_only=True)
    created_by_owner_id = serializers.CharField(source="creator.owner_id", read_only=True)
    observations = ObservationItemSerializer(many=True, required=False)
    observed_at = serializers.DateTimeField(required=False, default=timezone.now, default_timezone=CLINIC_TZ)
    created_at = serializers.DateTimeField(read_only=True, default_timezone=CLINIC_TZ)

    class Meta:
        model = Observation
        fields = ("id", "pet_id", "created_by_owner_id", "observed_at", "observations",
                  "normal_no_concerns", "notes", "created_at")

    def validate(self, attrs):
        previous = self.instance
        observed_at = attrs.get("observed_at", previous.observed_at if previous else timezone.now())
        if observed_at > timezone.now():
            raise serializers.ValidationError({"observed_at": "Observation time cannot be in the future."})
        symptoms = attrs.get("observations", previous.observations if previous else [])
        normal = attrs.get("normal_no_concerns", previous.normal_no_concerns if previous else False)
        notes = attrs.get("notes", previous.notes if previous else "")
        if normal and symptoms:
            raise serializers.ValidationError({"observations": "Normal / No Concerns cannot include symptoms."})
        if not (symptoms or normal or notes.strip()):
            raise serializers.ValidationError({"notes": "Select a symptom, Normal / No Concerns, or enter a note."})
        return attrs


class MedicalRecordSerializer(serializers.ModelSerializer):
    pet_id = serializers.UUIDField(read_only=True)
    veterinarian_id = serializers.CharField(read_only=True)

    class Meta:
        model = MedicalRecord
        fields = ("id", "pet_id", "veterinarian_id", "visit_date", "visit_type",
                  "reason_for_visit", "clinical_findings", "diagnosis", "treatment",
                  "prescribed_medication", "additional_clinical_notes")
        read_only_fields = fields


VISIT_TYPES = ("ROUTINE_CHECKUP", "VACCINATION", "ILLNESS", "FOLLOW_UP", "OTHER")


class MedicalRecordInputSerializer(StrictSerializer, serializers.ModelSerializer):
    visit_type = serializers.ChoiceField(choices=VISIT_TYPES)

    class Meta:
        model = MedicalRecord
        fields = ("visit_date", "visit_type", "reason_for_visit", "clinical_findings",
                  "diagnosis", "treatment", "prescribed_medication", "additional_clinical_notes")

    def validate_visit_date(self, value):
        if value > timezone.localdate(timezone=CLINIC_TZ):
            raise serializers.ValidationError("Visit date cannot be in the future.")
        return value
