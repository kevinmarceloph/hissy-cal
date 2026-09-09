from django.urls import path

from .views import ItemsView, ItemView, StateView, TodayView

urlpatterns = [
    path("state", StateView.as_view()),
    path("today", TodayView.as_view()),
    path("items", ItemsView.as_view()),
    path("items/<str:item_id>", ItemView.as_view()),
]
