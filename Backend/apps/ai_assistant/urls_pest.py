from django.urls import path
from apps.ai_assistant import views_pest

urlpatterns = [
    path('', views_pest.pest_list, name='pest_list'),
    path('<str:id>', views_pest.pest_detail, name='pest_detail'),
]
