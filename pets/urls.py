from django.urls import path

from .views import (MedicalRecordListView, ObservationDetailView, ObservationListView, OwnerPetsView,
                    PetDetailView, PetListView, SpeciesView, SymptomsView)

urlpatterns = [
    path("species", SpeciesView.as_view()),
    path("symptoms", SymptomsView.as_view()),
    path("pets", PetListView.as_view()),
    path("pet-owners/<str:owner_id>/pets", OwnerPetsView.as_view()),
    path("pets/<str:pet_id>", PetDetailView.as_view()),
    path("pets/<str:pet_id>/observations", ObservationListView.as_view()),
    path("pets/<str:pet_id>/observations/<str:observation_id>", ObservationDetailView.as_view()),
    path("pets/<str:pet_id>/medical-records", MedicalRecordListView.as_view()),
]
