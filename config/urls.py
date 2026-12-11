from django.contrib import admin
from django.urls import include, path
from django.conf import settings
from django.conf.urls.static import static

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/v1/", include("accounts.urls")),
    path("api/v1/", include("pets.urls")),
]

if settings.DEBUG:
    urlpatterns += static(
        "/frontend/",
        document_root=settings.BASE_DIR / "frontend"
    )