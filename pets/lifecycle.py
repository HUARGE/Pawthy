"""Private pet details, owner archive and recoverable clinical records."""
import uuid

from django.db import transaction
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.exceptions import NotFound
from rest_framework.response import Response

from accounts.models import User
from .models import MedicalRecord, MedicalRecordLifecycleEvent, Pet
from .serializers import MedicalRecordSerializer, PetSerializer, StrictSerializer
from .views import ProtectedView, get_pet, page

OWNER = User.Role.OWNER
VET = User.Role.VET


class PrivateDetailsInput(StrictSerializer, serializers.Serializer):
    personal_notes = serializers.CharField(max_length=10000, allow_blank=True, trim_whitespace=False)


class PetArchiveInput(StrictSerializer, serializers.Serializer):
    archived = serializers.BooleanField()


class PersonalDetailsView(ProtectedView):
    read_roles = write_roles = (OWNER,)

    def get(self, request, pet_id):
        pet = get_pet(request.user, pet_id)
        return Response({"personal_notes": pet.personal_notes})

    def patch(self, request, pet_id):
        pet = get_pet(request.user, pet_id)
        serializer = PrivateDetailsInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        pet.personal_notes = serializer.validated_data["personal_notes"]
        pet.save(update_fields=["personal_notes"])
        return Response(serializer.data)


class PetArchiveView(ProtectedView):
    write_roles = (OWNER,)

    @transaction.atomic
    def patch(self, request, pet_id):
        pet = get_pet(request.user, pet_id)
        serializer = PetArchiveInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        pet = Pet.objects.select_for_update().get(pk=pet.pk, owner=request.user)
        # Archive is a personal visibility setting, not a clinical status or a deletion.
        pet.archived_by_owner = serializer.validated_data["archived"]
        pet.save(update_fields=["archived_by_owner"])
        return Response(PetSerializer(pet, context={"request": request}).data)


class DeletedRecordSerializer(MedicalRecordSerializer):
    deleted_by_id = serializers.CharField(read_only=True)

    class Meta(MedicalRecordSerializer.Meta):
        fields = MedicalRecordSerializer.Meta.fields + ("deleted_at", "deleted_by_id")
        read_only_fields = fields


class DeletedMedicalRecordsView(ProtectedView):
    read_roles = (VET,)

    def get(self, request, pet_id):
        pet = get_pet(request.user, pet_id)
        return page(MedicalRecord.objects.filter(pet=pet, deleted_at__isnull=False),
                    request, DeletedRecordSerializer, "deleted_at")


def locked_record(request, pet_id, record_id):
    pet = get_pet(request.user, pet_id)
    try:
        key = uuid.UUID(record_id)
    except ValueError:
        raise NotFound()
    record = MedicalRecord.objects.select_for_update().filter(pk=key, pet=pet).first()
    if record is None:
        raise NotFound()
    return record


@transaction.atomic
def soft_delete_record(request, pet_id, record_id):
    record = locked_record(request, pet_id, record_id)
    if record.deleted_at is None:
        record.deleted_at = timezone.now()
        record.deleted_by = request.user
        record.save(update_fields=["deleted_at", "deleted_by"])
        MedicalRecordLifecycleEvent.objects.create(record=record, actor=request.user, action="DELETED")
    return Response(status=status.HTTP_204_NO_CONTENT)


class RestoreMedicalRecordView(ProtectedView):
    write_roles = (VET,)

    @transaction.atomic
    def post(self, request, pet_id, record_id):
        record = locked_record(request, pet_id, record_id)
        if record.deleted_at is not None:
            record.deleted_at = None
            record.restored_at = timezone.now()
            record.restored_by = request.user
            record.save(update_fields=["deleted_at", "restored_at", "restored_by"])
            MedicalRecordLifecycleEvent.objects.create(record=record, actor=request.user, action="RESTORED")
        return Response(MedicalRecordSerializer(record).data)
