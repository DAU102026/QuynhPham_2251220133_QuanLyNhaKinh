from django.urls import path
from apps.cultivation import views_crop

urlpatterns = [
    path('', views_crop.crop_list, name='crop_list'),
    path('<str:cropid>/toggle-status', views_crop.crop_toggle_status, name='crop_toggle_status'),
    path('<str:cropid>/toggle-status/', views_crop.crop_toggle_status, name='crop_toggle_status_slash'),
    path('<str:cropid>', views_crop.crop_detail, name='crop_detail'),
    path('<str:cropid>/', views_crop.crop_detail, name='crop_detail_slash'),
]
