from django.urls import path
from apps.products import views_qr

urlpatterns = [
    path('generate', views_qr.generate_qr, name='qr_generate'),
    path('product/<str:code>', views_qr.generate_product_qr, name='qr_product'),
    path('decode-image', views_qr.decode_qr_image, name='qr_decode_image'),
    path('scan', views_qr.scan_qr, name='qr_scan'),
]
