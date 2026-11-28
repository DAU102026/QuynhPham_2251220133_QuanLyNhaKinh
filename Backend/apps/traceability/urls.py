from django.urls import path
from apps.traceability import views

urlpatterns = [
    path('batches/<str:batch_code>/status/', views.update_traceability_batch_status, name='trace_batch_status'),
    path('<path:code>', views.trace_harvest_lot, name='trace_harvest_lot'),
]
