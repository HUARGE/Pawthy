"""Account-scoped preferences; never authorize by an identifier supplied by the client."""
from django.db import transaction
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import User
from .permissions import PasswordChangeNotRequired
from .serializers import OwnerAccountSerializer, StrictSerializer


class ThemeInput(StrictSerializer):
    theme = serializers.ChoiceField(choices=("LIGHT", "DARK"))


class TutorialInput(StrictSerializer):
    status = serializers.ChoiceField(choices=("COMPLETED", "SKIPPED"))


class PhoneInput(StrictSerializer):
    phone_number = serializers.CharField()
    validate_phone_number = OwnerAccountSerializer.validate_phone_number


class AccountView(APIView):
    permission_classes = [IsAuthenticated, PasswordChangeNotRequired]


class ThemeView(AccountView):
    def get(self, request):
        return Response({"theme": request.user.theme})

    def patch(self, request):
        serializer = ThemeInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        request.user.theme = serializer.validated_data["theme"]
        request.user.save(update_fields=["theme"])
        return self.get(request)


class TutorialView(AccountView):
    def owner_only(self, request):
        if request.user.role != User.Role.OWNER:
            raise PermissionDenied()

    def get(self, request):
        self.owner_only(request)
        return Response({"status": request.user.tutorial_status})

    @transaction.atomic
    def patch(self, request):
        self.owner_only(request)
        serializer = TutorialInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = User.objects.select_for_update().get(pk=request.user.pk)
        # The first completed/skipped state is durable; replay is a frontend-only action.
        if user.tutorial_status == "NOT_STARTED":
            user.tutorial_status = serializer.validated_data["status"]
            user.save(update_fields=["tutorial_status"])
        return Response({"status": user.tutorial_status})


class OwnerPhoneView(AccountView):
    def patch(self, request):
        if request.user.role != User.Role.OWNER:
            raise PermissionDenied()
        serializer = PhoneInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        request.user.phone = serializer.validated_data["phone_number"]
        request.user.save(update_fields=["phone"])
        return Response({"phone_number": request.user.phone})
