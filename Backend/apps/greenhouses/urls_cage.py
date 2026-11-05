from django.urls import path
from apps.greenhouses import views_cage

urlpatterns = [
    path('', views_cage.greenhouse_cage_list, name='cage_list'),
    path('<str:cageid>', views_cage.greenhouse_cage_detail, name='cage_detail'),
]
