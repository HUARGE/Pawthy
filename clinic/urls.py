from django.urls import path

from .views import ClinicContactView
from .notices import NoticeDetailView, NoticeListView

urlpatterns = [
    path("me/appointment-notifications", NoticeListView.as_view()),
    path("me/appointment-notifications/<str:notice_id>", NoticeDetailView.as_view()),
    path("clinic/contact", ClinicContactView.as_view()),
]

from .scheduling import (
    AppointmentDetailView, AppointmentListView, BlockDetailView, BlockListView,
    BusyDetailView, BusyListView, PublicCalendarView, ScheduleView, VetCalendarView,
)

urlpatterns += [
    path("veterinarian/schedule", ScheduleView.as_view()),
    path("availability/calendar", PublicCalendarView.as_view()),
    path("availability/blocks", BlockListView.as_view()),
    path("availability/blocks/<str:block_id>", BlockDetailView.as_view()),
    path("busy-times", BusyListView.as_view()),
    path("busy-times/<str:block_id>", BusyDetailView.as_view()),
    path("veterinarian/calendar", VetCalendarView.as_view()),
    path("appointments", AppointmentListView.as_view()),
    path("appointments/<str:appointment_id>", AppointmentDetailView.as_view()),
]
