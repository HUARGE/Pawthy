import base64
import hashlib

from django.conf import settings
from django.core.cache import cache
from django.db import transaction
from django.db.models import Q
from rest_framework import status
from rest_framework.authtoken.models import Token
from rest_framework.exceptions import (
    AuthenticationFailed,
    NotFound,
    ParseError,
    Throttled,
)
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import User
from .permissions import IsVet, PasswordChangeNotRequired
from .serializers import (
    ChangePasswordSerializer,
    LoginSerializer,
    OwnerAccountSerializer,
    owner_to_dict,
    provisioned_to_dict,
)
from .services import (
    authenticate_user,
    create_owner,
    issue_token,
    reset_temporary_password,
)

VET_ONLY = [IsAuthenticated, PasswordChangeNotRequired, IsVet]
DEFAULT_LIMIT = 20
MAX_LIMIT = 100


def _failure_key(request, identifier):
    raw = f"{request.META.get('REMOTE_ADDR', '')}:{identifier.lower()}"
    return "login-failures:" + hashlib.sha256(raw.encode()).hexdigest()


def _parse_limit(raw):
    if raw is None:
        return DEFAULT_LIMIT
    try:
        limit = int(raw)
    except ValueError:
        raise ParseError("limit must be an integer.")
    if not 1 <= limit <= MAX_LIMIT:
        raise ParseError(f"limit must be between 1 and {MAX_LIMIT}.")
    return limit


def _encode_cursor(pk):
    return base64.urlsafe_b64encode(str(pk).encode()).decode()


def _decode_cursor(raw):
    if not raw:
        return None
    try:
        return int(base64.urlsafe_b64decode(raw.encode()).decode())
    except ValueError:
        raise ParseError("Invalid cursor.")


def _get_owner_or_404(owner_id):
    user = User.objects.filter(owner_id=owner_id, role=User.Role.OWNER).first()
    if user is None:
        raise NotFound()
    return user


class LoginView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    @transaction.atomic
    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        owner_id = data.get("owner_id")
        email = data.get("email")

        key = _failure_key(request, owner_id or email)
        failures = cache.get(key, 0)
        if failures >= settings.LOGIN_MAX_FAILURES:
            raise Throttled(wait=settings.LOGIN_LOCK_SECONDS)

        user = authenticate_user(
            owner_id=owner_id, email=email, password=data["password"], lock=True
        )
        if user is None:
            cache.set(key, failures + 1, settings.LOGIN_LOCK_SECONDS)
            raise AuthenticationFailed()
        cache.delete(key)

        token = issue_token(user)
        return Response(
            {
                "access_token": token.key,
                "must_change_password": user.must_change_password,
                "role": user.api_role,
                "expires_in": settings.TOKEN_LIFETIME_SECONDS,
            }
        )


class LogoutView(APIView):
    permission_classes = [IsAuthenticated]  # allowed with a temporary password

    def post(self, request):
        # A delayed logout request may have authenticated before a newer login.
        # Revoke only the credential actually presented, never its replacement.
        if request.auth is not None:
            Token.objects.filter(pk=request.auth.pk, user=request.user).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class ChangePasswordView(APIView):
    permission_classes = [IsAuthenticated]  # allowed with a temporary password

    @transaction.atomic
    def post(self, request):
        user = User.objects.select_for_update().get(pk=request.user.pk)
        if request.auth is not None and not Token.objects.filter(pk=request.auth.pk, user=user).exists():
            raise AuthenticationFailed()
        request.user = user
        serializer = ChangePasswordSerializer(
            data=request.data, context={"request": request}
        )
        serializer.is_valid(raise_exception=True)
        user = request.user
        user.set_password(serializer.validated_data["new_password"])
        user.must_change_password = False
        user.save(update_fields=["password", "must_change_password"])
        Token.objects.filter(user=user).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class OwnerListCreateView(APIView):
    permission_classes = VET_ONLY

    def get(self, request):
        limit = _parse_limit(request.query_params.get("limit"))
        last_id = _decode_cursor(request.query_params.get("cursor"))
        queryset = User.objects.filter(role=User.Role.OWNER).order_by("id")
        for term in request.query_params.get("q", "").split():
            queryset = queryset.filter(
                Q(owner_id__icontains=term)
                | Q(first_name__icontains=term)
                | Q(last_name__icontains=term)
                | Q(phone__icontains=term)
                | Q(email__icontains=term)
            )
        if last_id is not None:
            queryset = queryset.filter(id__gt=last_id)
        rows = list(queryset[: limit + 1])
        page = rows[:limit]
        next_cursor = _encode_cursor(page[-1].id) if len(rows) > limit else None
        return Response(
            {"items": [owner_to_dict(u) for u in page], "next_cursor": next_cursor}
        )

    def post(self, request):
        serializer = OwnerAccountSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        user, temporary_password = create_owner(
            full_name=data["full_name"],
            phone_number=data["phone_number"],
            email=data.get("email", ""),
        )
        return Response(
            provisioned_to_dict(user, temporary_password),
            status=status.HTTP_201_CREATED,
        )


class OwnerDetailView(APIView):
    permission_classes = VET_ONLY

    def get(self, request, owner_id):
        return Response(owner_to_dict(_get_owner_or_404(owner_id)))


class OwnerTemporaryPasswordView(APIView):
    permission_classes = VET_ONLY

    def post(self, request, owner_id):
        user = _get_owner_or_404(owner_id)
        temporary_password = reset_temporary_password(user)
        return Response(provisioned_to_dict(user, temporary_password))
