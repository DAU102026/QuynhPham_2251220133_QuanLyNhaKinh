from django.urls import path
from apps.environment import views

urlpatterns = [
    path('', views.alert_list, name='alert_list'),
    path('<str:id>/resolve', views.resolve_alert, name='alert_resolve'),
]
