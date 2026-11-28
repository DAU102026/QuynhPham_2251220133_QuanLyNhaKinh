from django.urls import path
from apps.products import views_public

urlpatterns = [
    # Sản phẩm & Danh mục công khai
    path('products', views_public.public_product_list, name='public_product_list'),
    path('products/<str:pid>', views_public.public_product_detail, name='public_product_detail'),
    path('categories', views_public.public_categories, name='public_categories'),
    
    # Bản đồ & Cơ sở Nhà kính đón khách
    path('greenhouses/info', views_public.get_greenhouses_map_info, name='public_greenhouses_map_info'),
    
    # Đặt hàng thương mại điện tử
    path('orders', views_public.create_public_order, name='public_create_order'),
    path('orders/my-orders', views_public.get_my_orders, name='public_my_orders'),
    path('orders/manage', views_public.admin_list_orders, name='admin_list_orders'),
    path('orders/<str:order_id>/status', views_public.admin_update_order_status, name='admin_update_order_status'),
]
