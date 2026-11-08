from django.urls import path
from apps.iot_sensors import views

urlpatterns = [
    path('', views.sensor_list, name='sensor_list'),
    path('latest', views.get_latest_sensor, name='sensor_latest'),
    path('latest-bed', views.get_latest_sensor, name='sensor_latest_bed'),
    path('summary', views.get_sensor_summary, name='sensor_summary'),
    path('average', views.get_average_sensor, name='sensor_average'),
]
