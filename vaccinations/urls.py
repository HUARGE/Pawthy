from django.urls import path

from .views import ReminderListView, ReminderReadView, VaccinationDetailView, VaccinationListView, VaccineCatalogueView

urlpatterns = [
    path("species/<str:species_code>/vaccines", VaccineCatalogueView.as_view()),
    path("pets/<str:pet_id>/vaccinations", VaccinationListView.as_view()),
    path("pets/<str:pet_id>/vaccinations/<str:vaccination_id>", VaccinationDetailView.as_view()),
    path("vaccination-reminders", ReminderListView.as_view()),
    path("vaccination-reminders/<str:reminder_id>/read", ReminderReadView.as_view()),
]
