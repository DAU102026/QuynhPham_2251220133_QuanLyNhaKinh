from django.urls import path
from apps.users import views

urlpatterns = [
    path('register', views.register, name='user_register'),
    path('login', views.login, name='user_login'),
    path('refreshtoken', views.refresh_token, name='user_refresh_token'),
    path('resendotp', views.resend_otp, name='user_resend_otp'),
    path('verifyotp', views.verify_otp, name='user_verify_otp'),
    path('logout', views.logout, name='user_logout'),
    path('profile', views.get_current_user, name='user_profile'),
    path('change-password', views.change_password, name='user_change_password'),
    path('', views.get_users, name='user_list'),
    path('<str:id>', views.user_detail_by_id, name='user_detail'),
    path('<str:id>/reset-password', views.admin_reset_password, name='user_admin_reset_password'),
]
