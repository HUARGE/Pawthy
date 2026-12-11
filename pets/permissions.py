from rest_framework.permissions import BasePermission, SAFE_METHODS

from accounts.models import User


class PetAccessPermission(BasePermission):
    message = "Your role does not allow this operation."

    def has_permission(self, request, view):
        role = request.user.role
        if request.method in SAFE_METHODS:
            return role in getattr(view, "read_roles", (User.Role.VET, User.Role.OWNER))
        return role in getattr(view, "write_roles", ())
