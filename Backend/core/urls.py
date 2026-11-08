import datetime
from django.urls import path, include
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from common.exceptions import ApiError
from common.upload import upload_image_to_cloudinary
from common.views_realtime import realtime_events_endpoint
from common.views_enums import system_enums_endpoint

@api_view(['GET'])
@permission_classes([AllowAny])
def health_check(request):
    """Root Health-check Endpoint tương thích API Node.js cũ"""
    return Response({
        "success": True,
        "message": "🌱 Greenhouse Management System API (Django Python Engine) is running live!",
        "status": "healthy",
        "timestamp": datetime.datetime.utcnow().isoformat()
    })

@api_view(['POST'])
def upload_image_endpoint(request):
    """Upload ảnh lên Cloudinary trả về URL ảnh khớp Node.js"""
    if 'image' not in request.FILES:
        raise ApiError(400, "Vui lòng đính kèm tệp ảnh qua trường 'image'.")

    file_obj = request.FILES['image']
    image_url = upload_image_to_cloudinary(file_obj)
    if not image_url:
        raise ApiError(500, "Không thể tải ảnh lên máy chủ Cloudinary.")

    return Response({
        "success": True,
        "message": "Image uploaded successfully",
        "imageUrl": image_url,
        "imageSize": f"{(file_obj.size / 1024):.2f} KB"
    })

@api_view(['GET', 'POST', 'PUT', 'DELETE', 'PATCH'])
@permission_classes([AllowAny])
def v2_placeholder_endpoint(request, *args, **kwargs):
    """Endpoint giữ chỗ tương thích cho các phân hệ thuộc Version 02"""
    return Response({
        "success": True,
        "message": "Phân hệ thuộc lộ trình phát triển của Version 02.",
        "data": []
    })

def safe_include(module_path, fallback_view=v2_placeholder_endpoint):
    """Nạp an toàn module URLs nếu tồn tại, ngược lại trỏ về fallback endpoint"""
    try:
        import importlib
        importlib.import_module(module_path)
        return include(module_path)
    except (ImportError, ModuleNotFoundError):
        from django.urls import re_path
        return include(([
            path('', fallback_view),
            re_path(r'^.*$', fallback_view),
        ], None))

urlpatterns = [
    # Health check
    path('', health_check, name='health_check'),

    # File Upload
    path('api/upload', upload_image_endpoint, name='upload_image'),
    path('api/upload/', upload_image_endpoint, name='upload_image_slash'),

    # User & Auth
    path('api/user/', include('apps.users.urls')),
    path('api/auth/', include('apps.users.urls')),

    # Infrastructure: Greenhouse, Cage, Bed
    path('api/greenhouse/', include('apps.greenhouses.urls')),
    path('api/greenhousecage/', include('apps.greenhouses.urls_cage')),
    path('api/bed/', include('apps.greenhouses.urls_bed')),

    # Cultivation: Crop, SeedBatch, CropCycle, CareTask
    path('api/crop-cycle/', include('apps.cultivation.urls_crop_cycle')),
    path('api/care-task/', include('apps.cultivation.urls_care_task')),
    path('api/seed-batch/', include('apps.cultivation.urls_seed_batch')),
    path('api/crop/', include('apps.cultivation.urls_crop')),

    # Products & Categories (Tự động nạp khi phân hệ Version 02 được thêm)
    path('api/product/', safe_include('apps.products.urls')),
    path('api/category/', safe_include('apps.products.urls_category')),
    path('api/public/', safe_include('apps.products.urls_public')),

    # Notifications
    path('api/notifications/', include('apps.notifications.urls')),
    path('api/notification/', include('apps.notifications.urls')),

    # Environment & Alerts
    path('api/sensor/', include('apps.environment.urls_sensor')),
    path('api/alert/', include('apps.environment.urls_alert')),

    # Pest Management & Diagnosis
    path('api/pest/', safe_include('apps.ai_assistant.urls_pest')),
    path('api/diagnosis/', safe_include('apps.ai_assistant.urls_diagnosis')),

    # Realtime SSE fallback
    path('api/realtime/events', realtime_events_endpoint, name='realtime_events'),

    # Traceability & QR Code
    path('api/traceability/', safe_include('apps.traceability.urls')),
    path('api/qr/', safe_include('apps.products.urls_qr')),

    # AI Chatbot Farm Copilot
    path('api/chatbot/', safe_include('apps.ai_assistant.urls')),

    # AI Training & Model Management (Admin Only)
    path('api/ai/train/', safe_include('apps.ai_assistant.urls_training')),

    # Centralized System Enums (Single Source of Truth)
    path('api/system/enums', system_enums_endpoint, name='system_enums'),
    path('api/enums', system_enums_endpoint, name='enums_alias'),
    path('api/enums/', system_enums_endpoint, name='enums_alias_slash'),
]

handler404 = 'common.exceptions.custom_404_handler'
