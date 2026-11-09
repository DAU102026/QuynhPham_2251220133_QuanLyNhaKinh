from django.urls import path
from apps.products import views_category

urlpatterns = [
    path('', views_category.category_list, name='category_list'),
    path('<str:cid>', views_category.category_detail, name='category_detail'),
]
