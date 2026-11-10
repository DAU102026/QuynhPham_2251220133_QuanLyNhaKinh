from django.urls import path
from apps.products import views

urlpatterns = [
    path('', views.product_list, name='product_list'),
    path('export-inventory-excel', views.export_inventory_excel, name='export_inventory_excel'),
    path('inventory-summary', views.get_inventory_summary, name='inventory_summary'),
    path('trace/<str:pid>', views.get_traceability, name='product_trace'),
    path('verify-blockchain/<str:pid>', views.verify_blockchain, name='product_verify_blockchain'),
    path('<str:pid>/reseal', views.reseal_blockchain, name='product_reseal_blockchain'),
    path('<str:pid>/register-blockchain', views.register_blockchain_batch, name='product_register_blockchain'),
    path('<str:pid>/reconcile-blockchain', views.reconcile_blockchain_batch, name='product_reconcile_blockchain'),
    path('<str:pid>/export-sale', views.export_sale, name='product_export_sale'),
    path('<str:pid>/loss-dispose', views.loss_dispose, name='product_loss_dispose'),
    path('<str:pid>/change-status', views.change_product_status, name='product_change_status'),
    path('<str:pid>', views.product_detail, name='product_detail'),
]
