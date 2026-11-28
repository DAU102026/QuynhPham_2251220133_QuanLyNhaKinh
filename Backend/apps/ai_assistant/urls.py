from django.urls import path
from apps.ai_assistant import views

urlpatterns = [
    path('quick-prompts', views.get_quick_prompts, name='chatbot_quick_prompts'),
    path('history/<str:sessionId>', views.chat_history, name='chatbot_history'),
    path('message', views.send_chat_message, name='chatbot_message'),
]
