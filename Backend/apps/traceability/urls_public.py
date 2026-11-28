from django.urls import path
from apps.traceability import views

urlpatterns = [
    path('<str:batch_code>/verify/', views.verify_public_traceability, name='public_trace_verify'),
    path('<path:code>', views.trace_harvest_lot, name='public_trace_lookup'),
]
