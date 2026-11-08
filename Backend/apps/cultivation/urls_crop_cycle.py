from django.urls import path
from apps.cultivation import views_crop_cycle

urlpatterns = [
    path('', views_crop_cycle.crop_cycle_list, name='crop_cycle_list'),
    path('suggest-allocation', views_crop_cycle.suggest_allocation, name='crop_cycle_suggest_allocation'),
    path('suggest-allocation/', views_crop_cycle.suggest_allocation, name='crop_cycle_suggest_allocation_slash'),
    path('<str:id>/harvest', views_crop_cycle.record_harvest, name='crop_cycle_harvest'),
    path('<str:id>/harvest/', views_crop_cycle.record_harvest, name='crop_cycle_harvest_slash'),
    path('<str:id>/harvest-batch', views_crop_cycle.record_harvest_batch, name='crop_cycle_harvest_batch'),
    path('<str:id>/harvest-batch/', views_crop_cycle.record_harvest_batch, name='crop_cycle_harvest_batch_slash'),
    path('<str:id>/harvest-batch/<str:batch_id>/cancel', views_crop_cycle.cancel_harvest_batch, name='crop_cycle_cancel_harvest_batch'),
    path('<str:id>/harvest-batch/<str:batch_id>/cancel/', views_crop_cycle.cancel_harvest_batch, name='crop_cycle_cancel_harvest_batch_slash'),
    path('<str:id>/harvest-batch/<str:batch_id>/handover', views_crop_cycle.get_harvest_handover, name='crop_cycle_harvest_handover'),
    path('<str:id>/harvest-batch/<str:batch_id>/handover/', views_crop_cycle.get_harvest_handover, name='crop_cycle_harvest_handover_slash'),
    path('<str:id>/growth-log', views_crop_cycle.add_growth_log, name='crop_cycle_add_growth_log'),
    path('<str:id>/growth-log/', views_crop_cycle.add_growth_log, name='crop_cycle_add_growth_log_slash'),
    path('<str:id>/stage-images', views_crop_cycle.update_growth_stage_images, name='crop_cycle_update_stage_images'),
    path('<str:id>/stage-images/', views_crop_cycle.update_growth_stage_images, name='crop_cycle_update_stage_images_slash'),
    path('<str:id>', views_crop_cycle.crop_cycle_detail, name='crop_cycle_detail'),
    path('<str:id>/', views_crop_cycle.crop_cycle_detail, name='crop_cycle_detail_slash'),
]
