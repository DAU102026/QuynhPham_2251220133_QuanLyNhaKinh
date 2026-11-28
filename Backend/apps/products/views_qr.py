import logging
import cv2
import numpy as np
from rest_framework.decorators import api_view, permission_classes, authentication_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from common.auth import LenientMongoJWTAuthentication
from common.exceptions import ApiError
from apps.products.qr_service import generate_qr_data_url, get_trace_url
from apps.traceability.views import trace_harvest_lot

logger = logging.getLogger(__name__)
_qr_detector = cv2.QRCodeDetector()

def decode_image_qr_bytes(image_bytes: bytes) -> str | None:
    try:
        np_arr = np.frombuffer(image_bytes, np.uint8)
        img = cv2.imdecode(np_arr, cv2.IMREAD_COLOR)
        if img is None:
            return None

        # 1. Direct scan on original color image
        data, _, _ = _qr_detector.detectAndDecode(img)
        if data and data.strip():
            return data.strip()

        # 2. Grayscale conversion
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        data_gray, _, _ = _qr_detector.detectAndDecode(gray)
        if data_gray and data_gray.strip():
            return data_gray.strip()

        # 3. Otsu thresholding for high contrast QR labels
        _, thresh = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY | cv2.THRESH_OTSU)
        data_th, _, _ = _qr_detector.detectAndDecode(thresh)
        if data_th and data_th.strip():
            return data_th.strip()

        # 4. Multi-scale resize (large phone photos downscaled to standard widths)
        h, w = gray.shape[:2]
        for target_w in (800, 1200, 500):
            if abs(w - target_w) > 150:
                scale = target_w / float(w)
                resized = cv2.resize(gray, (target_w, int(h * scale)), interpolation=cv2.INTER_AREA)
                data_scale, _, _ = _qr_detector.detectAndDecode(resized)
                if data_scale and data_scale.strip():
                    return data_scale.strip()
    except Exception as e:
        logger.warning(f"Error decoding QR image with OpenCV: {e}")
    return None

@api_view(['GET', 'POST'])
@authentication_classes([LenientMongoJWTAuthentication])
@permission_classes([AllowAny])
def generate_qr(request):
    text = request.GET.get('text') or request.data.get('text')
    if not text:
        raise ApiError(400, "Vui lòng cung cấp nội dung cần tạo mã QR.")

    qr_url = generate_qr_data_url(text)
    return Response({
        "success": True,
        "qrCode": qr_url
    })

@api_view(['GET'])
@authentication_classes([LenientMongoJWTAuthentication])
@permission_classes([AllowAny])
def generate_product_qr(request, code):
    trace_url = get_trace_url(code)
    qr_data_url = generate_qr_data_url(trace_url)
    return Response({
        "success": True,
        "traceUrl": trace_url,
        "qrCode": qr_data_url
    })

@api_view(['POST'])
@authentication_classes([LenientMongoJWTAuthentication])
@permission_classes([AllowAny])
def decode_qr_image(request):
    file = request.FILES.get('file') or request.FILES.get('image')
    if not file:
        raise ApiError(400, "Vui lòng tải lên file ảnh tem QR cần giải mã.")

    image_bytes = file.read()
    decoded = decode_image_qr_bytes(image_bytes)
    if not decoded:
        return Response({
            "success": False,
            "message": "Không tìm thấy mã QR hợp lệ trong ảnh tải lên. Vui lòng chụp rõ nét hơn hoặc crop gần mã QR."
        }, status=400)

    return Response({
        "success": True,
        "code": decoded
    })

@api_view(['POST'])
@authentication_classes([LenientMongoJWTAuthentication])
@permission_classes([AllowAny])
def scan_qr(request):
    code = request.data.get('code') or request.data.get('qrCodeText')
    if not code:
        raise ApiError(400, "Vui lòng cung cấp mã QR cần giải mã.")

    return trace_harvest_lot(request, code)
