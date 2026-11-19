from django.urls import path
from apps.products import views

urlpatterns = [
    path('', views.create_harvest_batch_srs, name='harvest_batch_root'),
    path('<str:pid>/register/', views.register_blockchain_batch, name='harvest_register_blockchain'),
    path('<str:pid>/register', views.register_blockchain_batch, name='harvest_register_blockchain_noslash'),
    path('<str:pid>/reconcile/', views.reconcile_blockchain_batch, name='harvest_reconcile_blockchain'),
    path('<str:pid>/reconcile', views.reconcile_blockchain_batch, name='harvest_reconcile_blockchain_noslash'),
    path('<str:pid>/status/', views.change_product_status, name='harvest_change_status'),
    path('<str:pid>/status', views.change_product_status, name='harvest_change_status_noslash'),
]
