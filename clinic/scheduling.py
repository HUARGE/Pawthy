"""US-11/12: manual scheduling, privacy-safe calendars and owner-isolated appointments."""
import uuid
from datetime import date, datetime, time, timedelta

from django.core import signing
from django.db import transaction
from django.db.models import Q
from rest_framework import serializers
from rest_framework.exceptions import APIException, NotFound, ParseError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import User
from accounts.views import _parse_limit
from pets.catalogues import CLINIC_TZ
from pets.models import Pet
from pets.serializers import StrictSerializer
from pets.views import ProtectedView, get_owner
from .models import Appointment, AppointmentNotice, AppointmentPet, CalendarBlock, ClinicContact, WeeklySchedule

TZ_NAME = "Europe/Istanbul"
VET = User.Role.VET


class CalendarConflict(APIException):
    status_code = 409
    default_code = "calendar_block_conflict"


class AppointmentConflict(APIException):
    status_code = 409
    default_code = "appointment_overlap"


def iso(value):
    return value.astimezone(CLINIC_TZ).isoformat()


class ZonedDateTime(serializers.DateTimeField):
    def to_internal_value(self, value):
        # Reject ambiguous local timestamps; contract uses date-time with offset.
        if not isinstance(value, str):
            self.fail("invalid", format="ISO 8601 with offset")
        try:
            parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            self.fail("invalid", format="ISO 8601 with offset")
        if parsed.tzinfo is None or parsed.utcoffset() is None:
            self.fail("invalid", format="ISO 8601 with offset")
        return super().to_internal_value(value)


class PeriodInput(StrictSerializer, serializers.Serializer):
    day_of_week = serializers.IntegerField(min_value=1, max_value=7)
    start_time = serializers.RegexField(r"^([01][0-9]|2[0-3]):[0-5][0-9]$")
    end_time = serializers.RegexField(r"^([01][0-9]|2[0-3]):[0-5][0-9]$")

    def validate(self, attrs):
        if attrs["start_time"] >= attrs["end_time"]:
            raise serializers.ValidationError("End must be later than start.")
        return attrs


class ScheduleInput(StrictSerializer, serializers.Serializer):
    timezone = serializers.ChoiceField(choices=[TZ_NAME])
    periods = PeriodInput(many=True, max_length=168)

    def validate_periods(self, periods):
        periods.sort(key=lambda p: (p["day_of_week"], p["start_time"]))
        for a, b in zip(periods, periods[1:]):
            if a["day_of_week"] == b["day_of_week"] and a["end_time"] > b["start_time"]:
                raise serializers.ValidationError("Weekly periods overlap.")
        return periods


class BlockInput(StrictSerializer, serializers.Serializer):
    starts_at = ZonedDateTime()
    ends_at = ZonedDateTime()
    status = serializers.ChoiceField(choices=["AVAILABLE", "BUSY"])
    note = serializers.CharField(required=False, allow_blank=True, max_length=4000)


class BusyInput(StrictSerializer, serializers.Serializer):
    starts_at = ZonedDateTime()
    ends_at = ZonedDateTime()
    reason = serializers.CharField(required=False, allow_blank=True, max_length=4000)


class AppointmentPetInput(StrictSerializer, serializers.Serializer):
    pet_id = serializers.UUIDField()
    visit_type = serializers.ChoiceField(
        choices=["ROUTINE_CHECKUP", "VACCINATION", "ILLNESS", "FOLLOW_UP", "OTHER"],
        required=False, allow_blank=False,
    )
    custom_visit_reason = serializers.CharField(required=False, allow_blank=True, max_length=4000)
    notes = serializers.CharField(required=False, allow_blank=True, max_length=4000)

    def validate(self, attrs):
        if attrs.get("visit_type") == "OTHER" and not attrs.get("custom_visit_reason"):
            raise serializers.ValidationError({"custom_visit_reason": "Required for OTHER."})
        return attrs


class AppointmentInput(StrictSerializer, serializers.Serializer):
    owner_id = serializers.CharField(max_length=20)
    starts_at = ZonedDateTime()
    ends_at = ZonedDateTime()
    pets = AppointmentPetInput(many=True, allow_empty=False, max_length=100)
    visit_reason = serializers.CharField(required=False, allow_blank=True, max_length=4000)
    notes = serializers.CharField(required=False, allow_blank=True, max_length=4000)


class AppointmentUpdate(AppointmentInput):
    owner_id = None
    status = serializers.ChoiceField(choices=["CONFIRMED", "CANCELLED"], required=False)


def validated(cls, data, partial=False):
    serializer = cls(data=data, partial=partial)
    serializer.is_valid(raise_exception=True)
    if partial and not serializer.validated_data:
        raise serializers.ValidationError("Supply at least one editable field.")
    return serializer.validated_data


def schedule_row(lock=False):
    qs = WeeklySchedule.objects
    if lock:
        qs = qs.select_for_update()
    # Migration seeds this row; get_or_create supports empty test databases.
    return qs.get_or_create(pk=1)[0]


def check_range(start, end, minimum=0):
    if end <= start or end - start < timedelta(minutes=minimum):
        raise serializers.ValidationError({"ends_at": "End must follow start and meet minimum duration."})


def overlap(qs, start, end):
    return qs.filter(starts_at__lt=end, ends_at__gt=start)


def query_bounds(request, required=False, max_days=None):
    values = []
    for field in ("from", "to"):
        raw = request.query_params.get(field)
        if raw is None:
            if required:
                raise ParseError(field + " is required.")
            values.append(None)
            continue
        try:
            values.append(ZonedDateTime().run_validation(raw))
        except serializers.ValidationError:
            raise ParseError(field + " must be an ISO 8601 timestamp with offset.")
    start, end = values
    if start is not None and end is not None:
        if end <= start or (max_days and end - start > timedelta(days=max_days)):
            raise ParseError("Invalid calendar range.")
    return start, end


def get_uuid(qs, key):
    try:
        key = uuid.UUID(str(key))
    except (TypeError, ValueError, AttributeError):
        raise NotFound()
    item = qs.filter(pk=key).first()
    if item is None:
        raise NotFound()
    return item


def paginate(qs, request, represent):
    """Ascending signed keyset pagination, preserving the access-scoped query."""
    limit = _parse_limit(request.query_params.get("limit"))
    salt = "pawthy-schedule-" + qs.model._meta.label_lower
    raw = request.query_params.get("cursor")
    if raw is not None:
        try:
            key, stamp = signing.loads(raw, salt=salt)
            key = uuid.UUID(key)
            stamp = datetime.fromisoformat(stamp)
            if stamp.tzinfo is None:
                raise ValueError()
            qs = qs.filter(Q(starts_at__gt=stamp) | Q(starts_at=stamp, pk__gt=key))
        except (signing.BadSignature, TypeError, ValueError):
            raise ParseError("Invalid cursor.")
    rows = list(qs.order_by("starts_at", "pk")[:limit + 1])
    result = rows[:limit]
    cursor = None
    if len(rows) > limit:
        cursor = signing.dumps([str(result[-1].pk), result[-1].starts_at.isoformat()], salt=salt)
    return Response({"items": [represent(row) for row in result], "next_cursor": cursor})


def weekly_ranges(start, end, periods):
    """Yield clipped recurring opening ranges, in clinic local time."""
    start, end = start.astimezone(CLINIC_TZ), end.astimezone(CLINIC_TZ)
    day = start.date()
    while day <= end.date():
        for p in periods:
            if p["day_of_week"] == day.isoweekday():
                a = max(start, datetime.combine(day, time.fromisoformat(p["start_time"]), CLINIC_TZ))
                b = min(end, datetime.combine(day, time.fromisoformat(p["end_time"]), CLINIC_TZ))
                if a < b:
                    yield a, b
        if day == end.date():
            break
        day += timedelta(days=1)


def within_working_hours(start, end, periods):
    """Adjacent periods may join; a gap of any size is not working time."""
    start, end = start.astimezone(CLINIC_TZ), end.astimezone(CLINIC_TZ)
    # Weekly period end_time cannot be 24:00, so no continuous opening
    # can span midnight under the current contract. Also bound large inputs.
    if start.date() != end.date():
        return False
    cursor = start
    for a, b in sorted(weekly_ranges(start, end, periods)):
        if a > cursor:
            return False
        cursor = max(cursor, b)
    return cursor >= end


def calendar_intervals(start, end, periods, exclude=None):
    """Sweep half-open boundaries. BUSY > recurring hours > CLOSED.

    AVAILABLE blocks never extend working hours (Sprint 4 PO decision).
    Keep existing configured blocks and confirmed appointments intact.
    """
    start, end = start.astimezone(CLINIC_TZ), end.astimezone(CLINIC_TZ)
    ranges = []

    def add(a, b, priority):
        a, b = max(a, start), min(b, end)
        if a < b:
            ranges.append((a, b, priority))

    for a, b in weekly_ranges(start, end, periods):
        add(a, b, 1)
    for block in overlap(CalendarBlock.objects.filter(status="BUSY"), start, end):
        add(block.starts_at, block.ends_at, 3)
    appointments = Appointment.objects.filter(status="CONFIRMED")
    if exclude is not None:
        appointments = appointments.exclude(pk=exclude)
    for app in overlap(appointments, start, end):
        add(app.starts_at, app.ends_at, 3)
    points = sorted({start, end, *(p for a, b, _ in ranges for p in (a, b))})
    intervals = []
    for a, b in zip(points, points[1:]):
        priority = max((p for x, y, p in ranges if x <= a and b <= y), default=0)
        status = "BUSY" if priority == 3 else "AVAILABLE" if priority else "CLOSED"
        if intervals and intervals[-1]["status"] == status:
            intervals[-1]["ends_at"] = iso(b)
        else:
            intervals.append({"starts_at": iso(a), "ends_at": iso(b), "status": status})
    return intervals


def ensure_available(start, end, periods, exclude=None):
    check_range(start, end, 10)
    # Bound pathological multi-year queries; a manual visit cannot exceed one week.
    if end - start > timedelta(days=7):
        raise serializers.ValidationError({"ends_at": "Appointment must fit within one week."})
    if any(i["status"] != "AVAILABLE" for i in calendar_intervals(start, end, periods, exclude)):
        raise AppointmentConflict("The selected interval is unavailable or overlaps a confirmed appointment.")


def block_dict(block):
    result = {"id": str(block.pk), "starts_at": iso(block.starts_at), "ends_at": iso(block.ends_at)}
    if block.legacy:
        result["reason"] = block.note
    else:
        result.update(status=block.status, note=block.note)
    return result


def appointment_dict(app, vet=False):
    pets = []
    for row in app.pets.select_related("pet").order_by("pk"):
        item = {"pet_id": str(row.pet_id), "pet_name": row.pet.name}
        if row.visit_type:
            item["visit_type"] = row.visit_type
        if row.custom_visit_reason:
            item["custom_visit_reason"] = row.custom_visit_reason
        if row.notes:
            item["notes"] = row.notes
        pets.append(item)
    result = {"id": str(app.pk), "owner_id": app.owner.owner_id, "starts_at": iso(app.starts_at),
              "ends_at": iso(app.ends_at), "status": app.status, "pets": pets, "created_at": iso(app.created_at)}
    if app.visit_reason:
        result["visit_reason"] = app.visit_reason
    if vet:
        result["owner_name"] = app.owner.get_full_name()
        result["notes"] = app.notes
    return result


def resolve_pets(items, owner):
    ids = [item["pet_id"] for item in items]
    if len(set(ids)) != len(ids):
        raise serializers.ValidationError({"pets": "Duplicate pet IDs."})
    available = set(Pet.objects.filter(pk__in=ids, owner=owner, clinical_status="ACTIVE").values_list("pk", flat=True))
    if available != set(ids):
        raise NotFound("Pet is missing, inactive or does not belong to the selected owner.")
    return items


def replace_pets(app, items):
    app.pets.all().delete()
    AppointmentPet.objects.bulk_create([AppointmentPet(appointment=app, **item) for item in items])


class VetView(ProtectedView):
    read_roles = (VET,)
    write_roles = (VET,)


class ScheduleView(VetView):
    def get(self, request):
        return Response({"timezone": TZ_NAME, "periods": schedule_row().periods})

    @transaction.atomic
    def put(self, request):
        data = validated(ScheduleInput, request.data)
        row = schedule_row(lock=True)
        row.periods = data["periods"]
        row.save(update_fields=["periods"])
        return Response(data)


class BlockListView(VetView):
    legacy = False

    def get(self, request):
        start, end = query_bounds(request)
        qs = CalendarBlock.objects.filter(legacy=self.legacy)
        if start is not None:
            qs = qs.filter(ends_at__gt=start)
        if end is not None:
            qs = qs.filter(starts_at__lt=end)
        return paginate(qs, request, block_dict)

    @transaction.atomic
    def post(self, request):
        schedule = schedule_row(lock=True)
        data = validated(BusyInput if self.legacy else BlockInput, request.data)
        start, end = data["starts_at"], data["ends_at"]
        check_range(start, end)
        if self.legacy:
            data["status"] = "BUSY"
            data["note"] = data.pop("reason", "")
        elif overlap(CalendarBlock.objects.filter(legacy=False), start, end).exists():
            raise CalendarConflict("Explicit availability blocks overlap.")
        if data["status"] == "AVAILABLE" and not within_working_hours(start, end, schedule.periods):
            raise CalendarConflict("Available blocks must fit within weekly working hours.")
        return Response(block_dict(CalendarBlock.objects.create(legacy=self.legacy, **data)), status=201)


class BlockDetailView(VetView):
    legacy = False

    @transaction.atomic
    def patch(self, request, block_id):
        schedule = schedule_row(lock=True)
        block = get_uuid(CalendarBlock.objects.filter(legacy=self.legacy), block_id)
        data = validated(BusyInput if self.legacy else BlockInput, request.data, partial=True)
        if self.legacy and "reason" in data:
            data["note"] = data.pop("reason")
        start, end = data.get("starts_at", block.starts_at), data.get("ends_at", block.ends_at)
        check_range(start, end)
        if not self.legacy and overlap(CalendarBlock.objects.filter(legacy=False).exclude(pk=block.pk), start, end).exists():
            raise CalendarConflict("Explicit availability blocks overlap.")
        new_status = data.get("status", block.status)
        changed_range = (start, end, new_status) != (block.starts_at, block.ends_at, block.status)
        if (new_status == "AVAILABLE" and changed_range
                and not within_working_hours(start, end, schedule.periods)):
            raise CalendarConflict("Available blocks must fit within weekly working hours.")
        for field, value in data.items():
            setattr(block, field, value)
        block.save()
        return Response(block_dict(block))

    @transaction.atomic
    def delete(self, request, block_id):
        schedule_row(lock=True)
        get_uuid(CalendarBlock.objects.filter(legacy=self.legacy), block_id).delete()
        return Response(status=204)


class BusyListView(BlockListView):
    legacy = True


class BusyDetailView(BlockDetailView):
    legacy = True


class PublicCalendarView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request):
        start, end = query_bounds(request, required=True, max_days=7)
        view = request.query_params.get("view", "week")
        if view not in ("day", "week"):
            raise ParseError("Invalid view.")
        contact = ClinicContact.objects.first()
        return Response({"timezone": TZ_NAME, "view": view,
                         "intervals": calendar_intervals(start, end, schedule_row().periods),
                         "clinic_phone_number": contact.phone_number if contact else ""})


class VetCalendarView(VetView):
    def get(self, request):
        view = request.query_params.get("view")
        if view not in ("day", "week"):
            raise ParseError("view must be day or week.")
        try:
            day = date.fromisoformat(request.query_params.get("date", ""))
            if view == "week":
                day -= timedelta(days=day.weekday())
            start = datetime.combine(day, time.min, CLINIC_TZ)
            end = start + timedelta(days=7 if view == "week" else 1)
        except (ValueError, OverflowError):
            raise ParseError("date must be an ISO date in supported range.")
        events = [
            {"id": str(b.pk), "kind": "AVAILABILITY_BLOCK", "starts_at": iso(b.starts_at),
             "ends_at": iso(b.ends_at), "status": b.status, "note": b.note}
            for b in overlap(CalendarBlock.objects.all(), start, end)
        ]
        events += [
            {"id": str(a.pk), "kind": "APPOINTMENT", "starts_at": iso(a.starts_at),
             "ends_at": iso(a.ends_at), "status": "BUSY", "appointment": appointment_dict(a, True)}
            for a in overlap(Appointment.objects.filter(status="CONFIRMED").select_related("owner"), start, end)
        ]
        events.sort(key=lambda e: (e["starts_at"], e["id"]))
        return Response({"timezone": TZ_NAME, "view": view, "from": iso(start), "to": iso(end),
                         "intervals": calendar_intervals(start, end, schedule_row().periods), "events": events})


def visible_appointments(user):
    qs = Appointment.objects.select_related("owner")
    return qs if user.role == VET else qs.filter(owner=user)


class AppointmentListView(ProtectedView):
    write_roles = (VET,)

    def get(self, request):
        qs = visible_appointments(request.user)
        vet = request.user.role == VET
        start, end = query_bounds(request)
        if start is not None:
            qs = qs.filter(starts_at__gte=start)
        if end is not None:
            qs = qs.filter(starts_at__lt=end)
        status = request.query_params.get("status")
        if status is not None:
            if status not in ("CONFIRMED", "CANCELLED"):
                raise ParseError("Invalid status.")
            qs = qs.filter(status=status)
        if vet and "owner_id" in request.query_params:
            qs = qs.filter(owner__owner_id=request.query_params["owner_id"])
        return paginate(qs, request, lambda a: appointment_dict(a, vet))

    @transaction.atomic
    def post(self, request):
        schedule = schedule_row(lock=True)
        data = validated(AppointmentInput, request.data)
        owner = get_owner(data.pop("owner_id"))
        items = resolve_pets(data.pop("pets"), owner)
        ensure_available(data["starts_at"], data["ends_at"], schedule.periods)
        app = Appointment.objects.create(owner=owner, **data)
        replace_pets(app, items)
        return Response(appointment_dict(app, True), status=201)


class AppointmentDetailView(ProtectedView):
    write_roles = (VET,)

    def get(self, request, appointment_id):
        app = get_uuid(visible_appointments(request.user), appointment_id)
        return Response(appointment_dict(app, request.user.role == VET))

    @transaction.atomic
    def patch(self, request, appointment_id):
        schedule = schedule_row(lock=True)
        app = get_uuid(visible_appointments(request.user), appointment_id)
        # Compare only owner-visible content; a vet-only note edit must not issue a notice.
        before = appointment_dict(app)
        data = validated(AppointmentUpdate, request.data, partial=True)
        items = data.pop("pets", None)
        if items is not None:
            resolve_pets(items, app.owner)
        start, end = data.get("starts_at", app.starts_at), data.get("ends_at", app.ends_at)
        check_range(start, end, 10)
        new_status = data.get("status", app.status)
        if new_status == "CONFIRMED" and (app.status != "CONFIRMED" or start != app.starts_at or end != app.ends_at):
            ensure_available(start, end, schedule.periods, exclude=app.pk)
        for field, value in data.items():
            setattr(app, field, value)
        app.save()
        if items is not None:
            replace_pets(app, items)
        after = appointment_dict(app)
        # Order is not a material change to the set of pets.
        before["pets"].sort(key=lambda row: row["pet_id"])
        after["pets"].sort(key=lambda row: row["pet_id"])
        if before != after:
            kind = "CANCELLED" if before["status"] != "CANCELLED" and app.status == "CANCELLED" else "UPDATED"
            AppointmentNotice.objects.create(
                appointment=app, owner=app.owner, kind=kind, starts_at=app.starts_at,
                ends_at=app.ends_at, status=app.status,
            )
        return Response(appointment_dict(app, True))
