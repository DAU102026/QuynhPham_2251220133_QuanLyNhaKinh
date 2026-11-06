from django.urls import path
from apps.cultivation import views_care_task

urlpatterns = [
    path('', views_care_task.care_task_list, name='care_task_list'),
    path('send-reminders', views_care_task.send_shift_reminders, name='care_task_send_reminders'),
    path('send-reminders/', views_care_task.send_shift_reminders, name='care_task_send_reminders_slash'),
    path('export-excel', views_care_task.export_care_excel, name='care_task_export_excel'),
    path('export-excel/', views_care_task.export_care_excel, name='care_task_export_excel_slash'),
    path('<str:id>/delegate', views_care_task.delegate_care_task, name='care_task_delegate'),
    path('<str:id>/delegate/', views_care_task.delegate_care_task, name='care_task_delegate_slash'),
    path('<str:id>', views_care_task.care_task_detail, name='care_task_detail'),
    path('<str:id>/', views_care_task.care_task_detail, name='care_task_detail_slash'),
]
