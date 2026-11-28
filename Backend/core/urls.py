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

urlpatterns = [
    # Health check endpoints (hỗ trợ đánh thức Render Free Tier từ Frontend)
    path('', health_check, name='health_check'),
    path('health', health_check, name='health_check_raw'),
    path('health/', health_check, name='health_check_raw_slash'),
    path('api/health', health_check, name='health_check_api'),
    path('api/health/', health_check, name='health_check_api_slash'),

    # File Upload
    path('api/upload', upload_image_endpoint, name='upload_image'),
    path('api/upload/', upload_image_endpoint, name='upload_image_slash'),

    # User & Auth
    path('api/user/', include('apps.users.urls')),
    path('api/auth/', include('apps.users.urls')),

    # Infrastructure: Greenhouse, Bed
    path('api/greenhouse/', include('apps.greenhouses.urls')),
    path('api/bed/', include('apps.greenhouses.urls_bed')),

    # Cultivation: Crop, SeedBatch, CropCycle, CareTask
    path('api/crop-cycle/', include('apps.cultivation.urls_crop_cycle')),
    path('api/care-task/', include('apps.cultivation.urls_care_task')),
    path('api/seed-batch/', include('apps.cultivation.urls_seed_batch')),
    path('api/crop/', include('apps.cultivation.urls_crop')),

    # Products & Categories
    path('api/product/', include('apps.products.urls')),
    path('api/products/harvest/', include('apps.products.urls_harvest')),
    path('api/category/', include('apps.products.urls_category')),
    path('api/public/traceability/', include('apps.traceability.urls_public')),
    path('api/public/', include('apps.products.urls_public')),

    # Notifications
    path('api/notifications/', include('apps.notifications.urls')),
    path('api/notification/', include('apps.notifications.urls')),

    # Environment & Alerts
    path('api/sensor/', include('apps.environment.urls_sensor')),
    path('api/sensors/', include('apps.environment.urls_sensor')),
    path('api/alert/', include('apps.environment.urls_alert')),
    path('api/alerts/', include('apps.environment.urls_alert')),

    # Pest Management & Diagnosis
    path('api/pest/', include('apps.ai_assistant.urls_pest')),
    path('api/diagnosis/', include('apps.ai_assistant.urls_diagnosis')),
    path('api/ai/diagnose/', include('apps.ai_assistant.urls_diagnosis')),

    # Realtime SSE fallback
    path('api/realtime/events', realtime_events_endpoint, name='realtime_events'),

    # Traceability & QR Code
    path('api/traceability/', include('apps.traceability.urls')),
    path('api/qr/', include('apps.products.urls_qr')),

    # AI Chatbot Farm Copilot
    path('api/chatbot/', include('apps.ai_assistant.urls')),
    path('api/ai/copilot/', include('apps.ai_assistant.urls')),
    path('api/ai/copilot', include('apps.ai_assistant.urls')),

    # AI Training & Model Management (Admin Only)
    path('api/ai/train/', include('apps.ai_assistant.urls_training')),

    # Centralized System Enums (Single Source of Truth)
    path('api/system/enums', system_enums_endpoint, name='system_enums'),
    path('api/enums', system_enums_endpoint, name='enums_alias'),
    path('api/enums/', system_enums_endpoint, name='enums_alias_slash'),
]

handler404 = 'common.exceptions.custom_404_handler'
