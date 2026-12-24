import secrets

from django.contrib.auth.hashers import make_password
from django.db import IntegrityError, transaction
from rest_framework.authtoken.models import Token

from .exceptions import EmailAlreadyExists
from .models import User

_PASSWORD_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"


def generate_owner_id():
    for _ in range(20):
        candidate = f"OWN-{secrets.randbelow(1_000_000):06d}"
        if not User.objects.filter(owner_id=candidate).exists():
            return candidate
    raise RuntimeError("Could not generate a unique Owner ID.")


def generate_temporary_password(length=12):
    return "".join(secrets.choice(_PASSWORD_ALPHABET) for _ in range(length))


def create_owner(*, full_name, phone_number, email=""):
    """Create a pet owner account. Returns (user, plaintext temporary password)."""
    email = (email or "").strip().lower()
    if email and User.objects.filter(email__iexact=email).exists():
        raise EmailAlreadyExists()
    temporary_password = generate_temporary_password()
    first_name, _, last_name = " ".join(full_name.split()).partition(" ")
    for _ in range(5):
        owner_id = generate_owner_id()
        try:
            with transaction.atomic():
                user = User.objects.create_user(
                    username=owner_id,
                    password=temporary_password,
                    email=email,
                    first_name=first_name,
                    last_name=last_name,
                    role=User.Role.OWNER,
                    owner_id=owner_id,
                    phone=phone_number,
                    must_change_password=True,
                )
            return user, temporary_password
        except IntegrityError:
            continue
    raise RuntimeError("Could not create owner account.")


@transaction.atomic
def reset_temporary_password(user):
    user = User.objects.select_for_update().get(pk=user.pk)
    temporary_password = generate_temporary_password()
    user.set_password(temporary_password)
    user.must_change_password = True
    user.save(update_fields=["password", "must_change_password"])
    Token.objects.filter(user=user).delete()
    return temporary_password


def authenticate_user(*, owner_id=None, email=None, password, lock=False):
    """Owners sign in with Owner ID, the veterinarian with email."""
    users = User.objects.select_for_update() if lock else User.objects
    if owner_id:
        user = users.filter(owner_id__iexact=owner_id, role=User.Role.OWNER).first()
    else:
        user = users.filter(email__iexact=email, role=User.Role.VET).first()
    if user is None:
        make_password(password)  # keep timing similar for unknown accounts
        return None
    if not user.is_active or not user.check_password(password):
        return None
    return user


@transaction.atomic
def issue_token(user):
    User.objects.select_for_update().get(pk=user.pk)
    Token.objects.filter(user=user).delete()
    return Token.objects.create(user=user)
