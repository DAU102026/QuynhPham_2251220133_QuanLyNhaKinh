from django.urls import path
from apps.ai_assistant import views_diagnosis

urlpatterns = [
    path('', views_diagnosis.diagnose_pest, name='ai_diagnose_root'),
    path('pest', views_diagnosis.diagnose_pest, name='diagnose_pest'),
    path('symptoms', views_diagnosis.diagnose_by_symptoms_only, name='diagnose_symptoms'),
    path('knowledge-base', views_diagnosis.get_knowledge_base, name='knowledge_base'),
    path('history/', views_diagnosis.diagnose_history, name='diagnose_history'),
    path('<str:did>/', views_diagnosis.diagnose_detail, name='diagnose_detail'),
]
