from django.urls import path
from apps.ai_assistant import views_training

urlpatterns = [
    path('upload-dataset', views_training.upload_dataset, name='ai_train_upload_dataset'),
    path('start', views_training.start_training, name='ai_train_start'),
    path('status', views_training.training_status, name='ai_train_status'),
    path('cancel', views_training.cancel_training, name='ai_train_cancel'),
]
