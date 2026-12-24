from django.urls import path

from .views import (
    ChangePasswordView,
    LoginView,
    LogoutView,
    OwnerDetailView,
    OwnerListCreateView,
    OwnerTemporaryPasswordView,
)

from .preferences import OwnerPhoneView, ThemeView, TutorialView

urlpatterns = [
    path("me/theme", ThemeView.as_view()),
    path("me/guided-tour", TutorialView.as_view()),
    path("me/contact", OwnerPhoneView.as_view()),
    path("auth/login", LoginView.as_view()),
    path("auth/logout", LogoutView.as_view()),
    path("auth/change-password", ChangePasswordView.as_view()),
    path("pet-owners", OwnerListCreateView.as_view()),
    path("pet-owners/<str:owner_id>", OwnerDetailView.as_view()),
    path(
        "pet-owners/<str:owner_id>/temporary-password",
        OwnerTemporaryPasswordView.as_view(),
    ),
]
