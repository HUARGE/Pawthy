"""Authenticated image storage. No publicly served directory or user-provided path."""
from io import BytesIO
import uuid
import warnings

from django.db import transaction
from django.http import HttpResponse
from PIL import Image, UnidentifiedImageError
from rest_framework import serializers, status
from rest_framework.exceptions import NotFound
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response

from accounts.models import User
from .models import ClinicalPhoto, PersonalPhoto, Pet
from .serializers import PetSerializer, StrictSerializer
from .views import ProtectedView, get_pet

MAX_UPLOAD = 5 * 1024 * 1024
MAX_PIXELS = 16_000_000
MAX_SIDE = 2048


class PhotoInput(StrictSerializer, serializers.Serializer):
    image = serializers.FileField(max_length=255, allow_empty_file=False)


def validated_image(request):
    serializer = PhotoInput(data=request.data)
    serializer.is_valid(raise_exception=True)
    upload = serializer.validated_data["image"]
    if upload.size > MAX_UPLOAD:
        raise serializers.ValidationError({"image": "Maximum upload size is 5 MiB."})
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(upload) as source:
                if source.format not in ("JPEG", "PNG", "WEBP"):
                    raise ValueError("Not an accepted image format.")
                if source.width * source.height > MAX_PIXELS or getattr(source, "n_frames", 1) != 1:
                    raise ValueError("Image dimensions or frame count are not supported.")
                source.verify()
            upload.seek(0)
            with Image.open(upload) as source:
                source.thumbnail((MAX_SIDE, MAX_SIDE))
                image = source.convert("RGB")
                output = BytesIO()
                # Re-encode to remove untrusted metadata and normalize to a non-executable format.
                image.save(output, format="JPEG", quality=88, optimize=True)
                result = output.getvalue()
        if len(result) > MAX_UPLOAD:
            raise ValueError("Encoded image too large.")
        return result
    except (UnidentifiedImageError, OSError, ValueError, SyntaxError,
            Image.DecompressionBombError, Image.DecompressionBombWarning):
        raise serializers.ValidationError({"image": "Upload a valid still JPEG, PNG or WebP image (up to 16 MP)."})


def image_response(data):
    response = HttpResponse(bytes(data), content_type="image/jpeg")
    response["Cache-Control"] = "private, no-store"
    response["X-Content-Type-Options"] = "nosniff"
    response["Content-Disposition"] = 'inline; filename="pet.jpg"'
    return response


def personal_repr(request, photo):
    return {
        "id": str(photo.pk),
        "pet_id": str(photo.pet_id),
        "image_url": request.build_absolute_uri(f"/api/v1/pets/{photo.pet_id}/photos/{photo.pk}"),
        "created_at": photo.created_at.isoformat(),
    }


class PersonalPhotosView(ProtectedView):
    read_roles = write_roles = (User.Role.OWNER,)
    parser_classes = [MultiPartParser]

    def get(self, request, pet_id):
        pet = get_pet(request.user, pet_id)
        photos = PersonalPhoto.objects.filter(pet=pet).defer("image").order_by("-created_at", "-pk")
        return Response([personal_repr(request, photo) for photo in photos])

    def post(self, request, pet_id):
        pet = get_pet(request.user, pet_id)
        image = validated_image(request)
        photo = PersonalPhoto.objects.create(pet=pet, image=image)
        return Response(personal_repr(request, photo), status=status.HTTP_201_CREATED)


class PersonalPhotoView(ProtectedView):
    read_roles = write_roles = (User.Role.OWNER,)

    def photo(self, request, pet_id, photo_id):
        pet = get_pet(request.user, pet_id)
        try:
            key = uuid.UUID(photo_id)
        except ValueError:
            raise NotFound()
        photo = PersonalPhoto.objects.filter(pet=pet, pk=key).first()
        if photo is None:
            raise NotFound()
        return photo

    def get(self, request, pet_id, photo_id):
        return image_response(self.photo(request, pet_id, photo_id).image)

    def delete(self, request, pet_id, photo_id):
        self.photo(request, pet_id, photo_id).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class ClinicalPhotoView(ProtectedView):
    write_roles = (User.Role.VET,)
    parser_classes = [MultiPartParser]

    def get(self, request, pet_id):
        pet = get_pet(request.user, pet_id)
        photo = ClinicalPhoto.objects.filter(pet=pet).first()
        if photo is None:
            raise NotFound()
        return image_response(photo.image)

    @transaction.atomic
    def put(self, request, pet_id):
        pet = get_pet(request.user, pet_id)
        image = validated_image(request)
        pet = Pet.objects.select_for_update().get(pk=pet.pk)
        ClinicalPhoto.objects.update_or_create(pet=pet, defaults={"image": image})
        return Response(PetSerializer(pet, context={"request": request}).data)

    def delete(self, request, pet_id):
        pet = get_pet(request.user, pet_id)
        ClinicalPhoto.objects.filter(pet=pet).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
