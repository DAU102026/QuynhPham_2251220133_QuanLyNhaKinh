"""
API Views for AI YOLO Model Training (Admin Only RBAC)
Endpoints:
  POST /api/ai/train/upload-dataset  - Upload & Validate Dataset Zip
  POST /api/ai/train/start           - Trigger Background Training
  GET  /api/ai/train/status          - Query Training Progress
  POST /api/ai/train/cancel          - Cancel Training
"""

import os
import time
import logging
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from common.permissions import IsAuthenticatedMongoUser
from common.exceptions import ApiError
from apps.ai_assistant.training_manager import (
    validate_dataset_zip,
    start_training_job,
    get_current_training_status,
    cancel_active_training,
    get_base_dir
)

logger = logging.getLogger(__name__)


def check_is_admin(request):
    """Enforce strict Admin-only permission"""
    role = getattr(request.user, 'role', '')
    if role != 'admin':
        raise ApiError(403, "Quyền bị từ chối: Chỉ Quản trị viên tối cao (Admin) mới có quyền huấn luyện mô hình AI.")


@api_view(['POST'])
@permission_classes([IsAuthenticatedMongoUser])
def upload_dataset(request):
    """
    POST /api/ai/train/upload-dataset
    Admin uploads dataset zip, stream-writes to disk, and runs pre-flight validation.
    """
    check_is_admin(request)

    if 'file' not in request.FILES:
        raise ApiError(400, "Vui lòng đính kèm file nén tập dữ liệu (.zip).")

    uploaded_file = request.FILES['file']
    filename = uploaded_file.name

    if not filename.lower().endswith(('.zip', '.tar.gz')):
        raise ApiError(400, "Tập dữ liệu phải ở định dạng file nén .zip")

    base_dir = get_base_dir()
    staging_root = os.path.join(base_dir, "tmp", "datasets")
    os.makedirs(staging_root, exist_ok=True)

    dest_zip_path = os.path.join(staging_root, f"upload_{int(time.time())}_{filename}")

    # Stream-write chunks to disk to protect RAM
    try:
        with open(dest_zip_path, 'wb+') as destination:
            for chunk in uploaded_file.chunks(chunk_size=64 * 1024):
                destination.write(chunk)
    except Exception as e:
        logger.error(f"Error saving uploaded zip: {e}")
        raise ApiError(500, f"Lỗi lưu trữ tệp tin trên máy chủ: {str(e)}")

    # Pre-flight check
    validation = validate_dataset_zip(dest_zip_path)
    if not validation.get("valid"):
        # Cleanup invalid file
        try:
            os.remove(dest_zip_path)
        except Exception:
            pass
        return Response({
            "success": False,
            "message": validation.get("error", "Tập dữ liệu không hợp lệ."),
            "data": validation
        }, status=400)

    return Response({
        "success": True,
        "message": f"Tập dữ liệu hợp lệ! Nhận diện {validation['class_count']} lớp bệnh với {validation['image_count']} bức ảnh.",
        "data": {
            **validation,
            "filename": filename,
            "uploaded_at": time.strftime("%Y-%m-%d %H:%M:%S")
        }
    })


@api_view(['POST'])
@permission_classes([IsAuthenticatedMongoUser])
def start_training(request):
    """
    POST /api/ai/train/start
    Admin initiates background YOLO training.
    """
    check_is_admin(request)

    yaml_path = request.data.get("yaml_path")
    if not yaml_path or not os.path.exists(yaml_path):
        raise ApiError(400, f"Không tìm thấy file cấu hình data.yaml tại: {yaml_path}")

    epochs = int(request.data.get("epochs", 50))
    epochs = max(5, min(epochs, 300))  # Range: 5 - 300
    imgsz = int(request.data.get("imgsz", 640))
    batch_size = int(request.data.get("batch_size", 16))

    admin_username = getattr(request.user, 'username', 'admin') or getattr(request.user, 'email', 'admin')

    res = start_training_job(
        yaml_path=yaml_path,
        admin_user=admin_username,
        epochs=epochs,
        imgsz=imgsz,
        batch_size=batch_size
    )

    if not res.get("success"):
        return Response(res, status=400)

    return Response(res)


@api_view(['GET'])
@permission_classes([IsAuthenticatedMongoUser])
def training_status(request):
    """
    GET /api/ai/train/status
    Get progress of currently running or last completed training job.
    """
    status_data = get_current_training_status()
    return Response({
        "success": True,
        "data": status_data
    })


@api_view(['POST'])
@permission_classes([IsAuthenticatedMongoUser])
def cancel_training(request):
    """
    POST /api/ai/train/cancel
    Cancel current running job.
    """
    check_is_admin(request)
    admin_username = getattr(request.user, 'username', 'admin')
    res = cancel_active_training(admin_username)
    return Response(res)
