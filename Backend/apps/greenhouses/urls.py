from django.urls import path
from apps.greenhouses import views

urlpatterns = [
    path('', views.greenhouse_list, name='greenhouse_list'),
    path('<str:grid>', views.greenhouse_detail, name='greenhouse_detail'),
]
