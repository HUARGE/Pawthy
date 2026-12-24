"""Persist and acknowledge appointment notices using only the authenticated owner scope."""
import uuid

from django.db import transaction
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import NotFound
from rest_framework.response import Response

from accounts.models import User
from pets.serializers import StrictSerializer
from pets.views import ProtectedView, page

from .models import AppointmentNotice

OWNER = User.Role.OWNER


class NoticeSerializer(serializers.ModelSerializer):
    appointment_id = serializers.UUIDField(read_only=True)

    class Meta:
        model = AppointmentNotice
        fields = ("id", "appointment_id", "kind", "starts_at", "ends_at", "status", "created_at", "read_at")
        read_only_fields = fields


class AcknowledgeInput(StrictSerializer, serializers.Serializer):
    read = serializers.BooleanField()

    def validate_read(self, value):
        if not value:
            raise serializers.ValidationError("Acknowledgement cannot be undone.")
        return value


class NoticeListView(ProtectedView):
    read_roles = (OWNER,)

    def get(self, request):
        qs = AppointmentNotice.objects.filter(owner=request.user)
        return page(qs, request, NoticeSerializer, "created_at")


class NoticeDetailView(ProtectedView):
    write_roles = (OWNER,)

    @transaction.atomic
    def patch(self, request, notice_id):
        serializer = AcknowledgeInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            key = uuid.UUID(notice_id)
        except ValueError:
            raise NotFound()
        notice = AppointmentNotice.objects.select_for_update().filter(pk=key, owner=request.user).first()
        if notice is None:
            raise NotFound()
        if notice.read_at is None:
            notice.read_at = timezone.now()
            notice.save(update_fields=["read_at"])
        return Response(NoticeSerializer(notice).data)
