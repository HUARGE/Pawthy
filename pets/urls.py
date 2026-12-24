from django.urls import path

from .views import (MedicalRecordDetailView, MedicalRecordListView, ObservationDetailView, ObservationListView, ObservationStatisticsView, OwnerPetsView,
                    PetDetailView, PetListView, SpeciesView, SymptomsView)

from .lifecycle import DeletedMedicalRecordsView, PersonalDetailsView, PetArchiveView, RestoreMedicalRecordView
from .media import ClinicalPhotoView, PersonalPhotosView, PersonalPhotoView

urlpatterns = [
    path("pets/<str:pet_id>/personal-details", PersonalDetailsView.as_view()),
    path("pets/<str:pet_id>/archive", PetArchiveView.as_view()),
    path("pets/<str:pet_id>/photos", PersonalPhotosView.as_view()),
    path("pets/<str:pet_id>/photos/<str:photo_id>", PersonalPhotoView.as_view()),
    path("pets/<str:pet_id>/clinical-photo", ClinicalPhotoView.as_view()),
    path("pets/<str:pet_id>/medical-records/deleted", DeletedMedicalRecordsView.as_view()),
    path("pets/<str:pet_id>/medical-records/<str:record_id>/restore", RestoreMedicalRecordView.as_view()),
    path("species", SpeciesView.as_view()),
    path("symptoms", SymptomsView.as_view()),
    path("pets", PetListView.as_view()),
    path("pet-owners/<str:owner_id>/pets", OwnerPetsView.as_view()),
    path("pets/<str:pet_id>", PetDetailView.as_view()),
    path("pets/<str:pet_id>/observation-statistics", ObservationStatisticsView.as_view()),
    path("pets/<str:pet_id>/observations", ObservationListView.as_view()),
    path("pets/<str:pet_id>/observations/<str:observation_id>", ObservationDetailView.as_view()),
    path("pets/<str:pet_id>/medical-records", MedicalRecordListView.as_view()),
    path("pets/<str:pet_id>/medical-records/<str:record_id>", MedicalRecordDetailView.as_view()),
]
