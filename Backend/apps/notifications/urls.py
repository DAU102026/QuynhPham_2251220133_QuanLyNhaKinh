from django.urls import path
from apps.notifications import views

urlpatterns = [
    path('', views.notification_list, name='notification_list'),
    path('my', views.my_notifications, name='my_notifications'),
    path('mark-all-read', views.mark_all_as_read, name='mark_all_as_read'),
    path('<str:noId>/read', views.mark_one_as_read, name='mark_one_as_read'),
    path('<str:noId>', views.delete_notification, name='delete_notification'),
]
