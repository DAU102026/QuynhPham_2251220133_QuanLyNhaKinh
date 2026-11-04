import logging
from django.urls import resolve, Resolver404

logger = logging.getLogger(__name__)

class ExpressStyleUrlMiddleware:
    """
    Middleware tương thích hoàn hảo cách xử lý URL của Express.js:
    Cho phép nhận request dù có hay không có dấu gạch chéo cuối trang ('/care-task' hoặc '/care-task/')
    mà KHÔNG bao giờ bị 301 Redirect làm mất dữ liệu POST/PUT.
    """
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        path = request.path_info
        try:
            resolve(path)
        except Resolver404:
            # Nếu đường dẫn chưa khớp, thử thêm hoặc bớt dấu gạch chéo cuối
            alt_path = path + '/' if not path.endswith('/') else path.rstrip('/')
            try:
                resolve(alt_path)
                request.path_info = alt_path
            except Resolver404:
                if path.startswith('/api/'):
                    from django.http import JsonResponse
                    return JsonResponse({
                        "success": False,
                        "status": 404,
                        "message": f"Đường dẫn {path} không tồn tại trên hệ thống"
                    }, status=404)

        return self.get_response(request)
