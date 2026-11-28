from django.urls import path
from apps.greenhouses import views_bed

urlpatterns = [
    path('', views_bed.bed_list, name='bed_list'),
    path('historylog', views_bed.get_bed_history_logs, name='bed_history_logs'),
    path('log/<str:bedid>', views_bed.bed_monitoring_logs, name='bed_monitoring_logs'),
    path('statuslog/<str:bedid>', views_bed.update_bed_status, name='bed_status_log'),
    path('history/<str:bedid>/<str:historyid>', views_bed.delete_history_log, name='bed_delete_history_log'),
    path('<str:bedid>/<str:logid>', views_bed.delete_monitoring_log, name='bed_delete_monitoring_log'),
    path('<str:bedid>', views_bed.bed_detail, name='bed_detail'),
]
