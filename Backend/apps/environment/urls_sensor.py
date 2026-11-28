from django.urls import path
from apps.environment import views

urlpatterns = [
    path('', views.sensor_list, name='sensor_list'),
    path('manual', views.sensor_list, name='sensor_manual'),
    path('manual/', views.sensor_list, name='sensor_manual_slash'),
    path('latest', views.get_latest_sensor, name='sensor_latest'),
    path('summary', views.get_sensor_summary, name='sensor_summary'),
    path('average', views.get_average_sensor, name='sensor_average'),
]
