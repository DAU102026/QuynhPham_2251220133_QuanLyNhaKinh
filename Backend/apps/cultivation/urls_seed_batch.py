from django.urls import path
from apps.cultivation import views_seed_batch

urlpatterns = [
    path('', views_seed_batch.seed_batch_list, name='seed_batch_list'),
    path('<str:id>', views_seed_batch.seed_batch_detail, name='seed_batch_detail'),
    path('<str:id>/dispose', views_seed_batch.dispose_seed_batch, name='seed_batch_dispose'),
]
