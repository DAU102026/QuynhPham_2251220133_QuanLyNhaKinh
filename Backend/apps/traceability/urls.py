from django.urls import path
from apps.traceability import views

urlpatterns = [
    path('<path:code>', views.trace_harvest_lot, name='trace_harvest_lot'),
]
