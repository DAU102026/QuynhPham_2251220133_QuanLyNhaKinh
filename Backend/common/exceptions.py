from rest_framework.views import exception_handler
from rest_framework.response import Response
from rest_framework import status
import logging

logger = logging.getLogger(__name__)

class ApiError(Exception):
    def __init__(self, status_code=400, message="", field=None):
        super().__init__(message)
        self.status_code = status_code
        self.message = message
        self.field = field

def custom_exception_handler(exc, context):
    """
    Chuẩn hóa cấu trúc phản hồi lỗi về định dạng thống nhất của dự án:
    {
        "success": False,
        "status": 400,
        "message": "Chi tiết lỗi"
    }
    """
    if isinstance(exc, ApiError):
        return Response({
            "success": False,
            "status": exc.status_code,
            "message": exc.message,
            "field": exc.field
        }, status=exc.status_code)

    from rest_framework.exceptions import Throttled
    if isinstance(exc, Throttled):
        wait = int(getattr(exc, 'wait', 60) or 60)
        return Response({
            "success": False,
            "status": status.HTTP_429_TOO_MANY_REQUESTS,
            "message": f"Bạn đã gửi quá nhiều yêu cầu liên tục. Vui lòng thử lại sau {wait} giây.",
            "retryAfter": wait
        }, status=status.HTTP_429_TOO_MANY_REQUESTS, headers={'Retry-After': str(wait)})

    response = exception_handler(exc, context)

    if response is not None:
        status_code = response.status_code
        message = ""
        if isinstance(response.data, dict):
            if "detail" in response.data:
                message = response.data["detail"]
            else:
                # Gộp thông báo lỗi từ serializer
                message = "; ".join([f"{k}: {', '.join(v) if isinstance(v, list) else v}" for k, v in response.data.items()])
        elif isinstance(response.data, list):
            message = "; ".join(response.data)
        else:
            message = str(response.data)

        return Response({
            "success": False,
            "status": status_code,
            "message": message or "Đã xảy ra lỗi yêu cầu"
        }, status=status_code)

    logger.error(f"Lỗi 500 Unhandled: {exc}", exc_info=True)
    return Response({
        "success": False,
        "status": 500,
        "message": str(exc) or "Internal Server Error"
    }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

def custom_404_handler(request, exception=None):
    """Xử lý route 404 trả về JSON chuẩn như Node.js thay vì HTML mặc định của Django"""
    from django.http import JsonResponse
    return JsonResponse({
        "success": False,
        "status": 404,
        "message": f"Đường dẫn {request.path} không tồn tại trên hệ thống"
    }, status=404)
