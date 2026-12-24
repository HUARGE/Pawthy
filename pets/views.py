import uuid
from datetime import date, datetime, time, timedelta

from django.core import signing
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.db.models import Q, Exists, OuterRef
from rest_framework import status
from rest_framework.exceptions import NotFound, ParseError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import User
from accounts.permissions import PasswordChangeNotRequired
from accounts.views import _parse_limit
from .catalogues import CLINIC_TZ, SPECIES, SYMPTOMS
from .models import ClinicalPhoto, MedicalRecord, Observation, Pet
from .permissions import PetAccessPermission
from .statistics import aggregate_observations
from .serializers import (MedicalRecordInputSerializer, MedicalRecordSerializer, ObservationSerializer, PetSerializer,
                          VetPetUpdateSerializer)


def accessible_pets(user):
    qs = Pet.objects.select_related("owner").annotate(has_clinical_photo=Exists(ClinicalPhoto.objects.filter(pet_id=OuterRef("pk"))))
    if user.role == User.Role.VET:
        return qs
    return qs.filter(owner=user)


def get_pet(user, pet_id):
    try:
        key = uuid.UUID(str(pet_id))
    except (TypeError, ValueError, AttributeError):
        raise NotFound()
    pet = accessible_pets(user).filter(pk=key).first()
    if pet is None:
        raise NotFound()
    return pet


def get_owner(owner_id):
    owner = User.objects.filter(owner_id=owner_id, role=User.Role.OWNER).first()
    if owner is None:
        raise NotFound()
    return owner


def filter_pets(qs, request, allow_status=False):
    archived = request.query_params.get("include_archived", "false").lower()
    if archived not in ("true", "false"):
        raise ParseError("include_archived must be true or false.")
    if archived == "false" and request.user.role == User.Role.OWNER:
        qs = qs.filter(archived_by_owner=False)
    if allow_status and "clinical_status" in request.query_params:
        value = request.query_params["clinical_status"]
        if value not in ("ACTIVE", "DECEASED", "NO_LONGER_AT_CLINIC"):
            raise ParseError("Invalid clinical_status.")
        qs = qs.filter(clinical_status=value)
    return qs


def page(qs, request, serializer, sort_field=None):
    """Signed keyset cursor; all pages retain the original access-scoped queryset."""
    limit = _parse_limit(request.query_params.get("limit"))
    salt = "pawthy-p0-" + qs.model._meta.label_lower
    raw = request.query_params.get("cursor")
    if raw is not None:
        try:
            anchor = signing.loads(raw, salt=salt)
            if not isinstance(anchor, list) or len(anchor) != 2:
                raise ValueError()
            key = uuid.UUID(anchor[0])
            if sort_field:
                qs = qs.filter(Q(**{sort_field + "__lt": anchor[1]}) |
                               Q(**{sort_field: anchor[1], "pk__lt": key}))
            else:
                qs = qs.filter(pk__gt=key)
        except (signing.BadSignature, TypeError, ValueError, DjangoValidationError):
            raise ParseError("Invalid cursor.")
    ordering = ("-" + sort_field, "-pk") if sort_field else ("pk",)
    rows = list(qs.order_by(*ordering)[:limit + 1])
    items = rows[:limit]
    cursor = None
    if len(rows) > limit:
        last = items[-1]
        position = getattr(last, sort_field).isoformat() if sort_field else None
        cursor = signing.dumps([str(last.pk), position], salt=salt)
    return Response({"items": serializer(items, many=True, context={"request": request}).data, "next_cursor": cursor})


def filter_observations(qs, request):
    bounds = {}
    for name in ("from_date", "to_date"):
        if name in request.query_params:
            try:
                bounds[name] = date.fromisoformat(request.query_params[name])
            except ValueError:
                raise ParseError(name + " must be an ISO date.")
    if "from_date" in bounds and "to_date" in bounds and bounds["from_date"] > bounds["to_date"]:
        raise ParseError("from_date cannot be after to_date.")
    if "from_date" in bounds:
        qs = qs.filter(observed_at__gte=datetime.combine(bounds["from_date"], time.min, CLINIC_TZ))
    if "to_date" in bounds and bounds["to_date"] < date.max:
        qs = qs.filter(observed_at__lt=datetime.combine(bounds["to_date"] + timedelta(days=1), time.min, CLINIC_TZ))
    return qs


class ProtectedView(APIView):
    permission_classes = [IsAuthenticated, PasswordChangeNotRequired, PetAccessPermission]


class SpeciesView(ProtectedView):
    def get(self, request):
        return Response(SPECIES)


class SymptomsView(ProtectedView):
    def get(self, request):
        return Response(SYMPTOMS)


class PetListView(ProtectedView):
    def get(self, request):
        qs = filter_pets(accessible_pets(request.user), request, allow_status=True)
        return page(qs, request, PetSerializer)


class OwnerPetsView(ProtectedView):
    read_roles = write_roles = (User.Role.VET,)

    def get(self, request, owner_id):
        qs = filter_pets(accessible_pets(request.user).filter(owner=get_owner(owner_id)), request)
        return page(qs, request, PetSerializer)

    def post(self, request, owner_id):
        owner = get_owner(owner_id)
        serializer = PetSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        serializer.save(owner=owner)
        return Response(serializer.data, status=status.HTTP_201_CREATED)


class PetDetailView(ProtectedView):
    write_roles = (User.Role.VET,)

    def get(self, request, pet_id):
        return Response(PetSerializer(get_pet(request.user, pet_id), context={"request": request}).data)


    @transaction.atomic
    def patch(self, request, pet_id):
        authorized = get_pet(request.user, pet_id)
        pet = Pet.objects.select_for_update().get(pk=authorized.pk)
        serializer = VetPetUpdateSerializer(pet, data=request.data, partial=True, context={"request": request})
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


class ObservationListView(ProtectedView):
    write_roles = (User.Role.OWNER,)

    def get(self, request, pet_id):
        pet = get_pet(request.user, pet_id)
        qs = Observation.objects.filter(pet=pet).select_related("creator")
        return page(filter_observations(qs, request), request, ObservationSerializer, "observed_at")

    def post(self, request, pet_id):
        pet = get_pet(request.user, pet_id)
        serializer = ObservationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save(pet=pet, creator=request.user)
        return Response(serializer.data, status=status.HTTP_201_CREATED)


class ObservationStatisticsView(ProtectedView):
    """Read-only statistics for a single authorized pet and inclusive date range."""

    def get(self, request, pet_id):
        pet = get_pet(request.user, pet_id)
        dates = {}
        for field in ("from_date", "to_date"):
            raw = request.query_params.get(field)
            try:
                value = date.fromisoformat(raw)
                if value.isoformat() != raw:
                    raise ValueError()
            except (TypeError, ValueError):
                raise ParseError(field + " must be an ISO date (YYYY-MM-DD).")
            dates[field] = value
        if dates["from_date"] > dates["to_date"]:
            raise ParseError("from_date cannot be after to_date.")
        try:
            # Check conversions at extreme date values before ORM evaluation.
            datetime.combine(dates["from_date"], time.min, CLINIC_TZ).utctimetuple()
            if dates["to_date"] < date.max:
                datetime.combine(dates["to_date"] + timedelta(days=1), time.min, CLINIC_TZ).utctimetuple()
        except (OverflowError, ValueError):
            raise ParseError("Date range is outside the supported calendar.")

        rows = filter_observations(Observation.objects.filter(pet=pet), request).values_list(
            "observed_at", "observations", "normal_no_concerns"
        ).iterator(chunk_size=1000)
        return Response({
            "pet_id": str(pet.pk),
            "from_date": dates["from_date"].isoformat(),
            "to_date": dates["to_date"].isoformat(),
            **aggregate_observations(rows),
        })


class ObservationDetailView(ProtectedView):
    read_roles = ()
    write_roles = (User.Role.OWNER,)

    def get_observation(self, request, pet_id, observation_id):
        pet = get_pet(request.user, pet_id)
        try:
            key = uuid.UUID(str(observation_id))
        except (TypeError, ValueError, AttributeError):
            raise NotFound()
        entry = Observation.objects.filter(
            pk=key, pet=pet, creator=request.user
        ).select_related("creator").first()
        if entry is None:
            raise NotFound()
        return entry

    def patch(self, request, pet_id, observation_id):
        entry = self.get_observation(request, pet_id, observation_id)
        serializer = ObservationSerializer(entry, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)

    def delete(self, request, pet_id, observation_id):
        entry = self.get_observation(request, pet_id, observation_id)
        entry.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class MedicalRecordListView(ProtectedView):
    write_roles = (User.Role.VET,)

    def get(self, request, pet_id):
        pet = get_pet(request.user, pet_id)
        qs = MedicalRecord.objects.filter(pet=pet, deleted_at__isnull=True)
        return page(qs, request, MedicalRecordSerializer, "visit_date")

    def post(self, request, pet_id):
        pet = get_pet(request.user, pet_id)
        serializer = MedicalRecordInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        record = serializer.save(pet=pet, veterinarian=request.user)
        return Response(MedicalRecordSerializer(record).data, status=status.HTTP_201_CREATED)


class MedicalRecordDetailView(ProtectedView):
    write_roles = (User.Role.VET,)

    @transaction.atomic
    def patch(self, request, pet_id, record_id):
        pet = get_pet(request.user, pet_id)
        try:
            key = uuid.UUID(str(record_id))
        except (TypeError, ValueError, AttributeError):
            raise NotFound()
        record = MedicalRecord.objects.select_for_update().filter(
            pk=key, pet=pet, deleted_at__isnull=True
        ).first()
        if record is None:
            raise NotFound()
        serializer = MedicalRecordInputSerializer(record, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(MedicalRecordSerializer(record).data)

    def delete(self, request, pet_id, record_id):
        from .lifecycle import soft_delete_record
        return soft_delete_record(request, pet_id, record_id)
