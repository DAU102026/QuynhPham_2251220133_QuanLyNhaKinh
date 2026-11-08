import logging
import cv2
import numpy as np
from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from apps.ai_assistant.models import ChatSession
from apps.ai_assistant.farm_copilot import process_chat_message
from common.upload import upload_image_to_cloudinary
from common.throttling import AiRateThrottle

logger = logging.getLogger(__name__)

# Singleton detector tái sử dụng để tránh tạo mới liên tục
_qr_detector = cv2.QRCodeDetector()

def decode_qr_from_bytes(image_bytes: bytes) -> str | None:
    """Giải mã QR từ luồng bytes ảnh sử dụng OpenCV với cơ chế tối ưu đa kênh màu"""
    try:
        np_arr = np.frombuffer(image_bytes, np.uint8)
        img = cv2.imdecode(np_arr, cv2.IMREAD_COLOR)
        if img is None:
            return None

        # 1. Quét trực tiếp trên ảnh gốc
        data, _, _ = _qr_detector.detectAndDecode(img)
        if data and data.strip():
            return data.strip()

        # 2. Tối ưu: Chuyển sang ảnh thang độ xám (Grayscale) để xử lý ảnh chụp thiếu sáng/chói sáng
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        data_gray, _, _ = _qr_detector.detectAndDecode(gray)
        if data_gray and data_gray.strip():
            return data_gray.strip()
    except Exception as e:
        logger.warning(f"Error decoding QR with OpenCV: {e}")
    return None

@api_view(['GET'])
@permission_classes([AllowAny])
def get_quick_prompts(request):
    """Danh sách các câu hỏi gợi ý nhanh cho Farm Copilot phân biệt theo vai trò người dùng"""
    is_staff = bool(
        request.user 
        and getattr(request.user, 'is_authenticated', False) 
        and getattr(request.user, 'role', None) in ['staff', 'manager', 'admin']
    )
    is_admin = bool(
        request.user 
        and getattr(request.user, 'is_authenticated', False) 
        and getattr(request.user, 'role', None) == 'admin'
    )
    if is_staff:
        prompts = []
        if is_admin:
            prompts.extend([
                {"label": "🚀 Tiến độ Train AI", "prompt": "Cho tôi xem tình trạng huấn luyện mô hình nhận diện sâu bệnh AI hiện tại."},
                {"label": "🎯 Hướng dẫn Train AI", "prompt": "Hướng dẫn tôi quy trình và cấu trúc dataset để train dữ liệu sâu bệnh cho mô hình AI."}
            ])
        prompts.extend([
            {"label": "🏛️ Quy mô cơ sở nhà kính", "prompt": "Hiện tại trang trại của mình có mấy nhà kính, lồng màng và luống đất?"},
            {"label": "👷 Phân công nhân sự", "prompt": "Ai đang phụ trách các nhà kính trong trang trại?"},
            {"label": "🛡️ Sâu bệnh chưa xử lý", "prompt": "Cho tôi biết hiện giờ có sâu bệnh nào đang chưa xử lý?"},
            {"label": "🌡️ Nhiệt độ nhà kính", "prompt": "Nhiệt độ và độ ẩm nhà kính hiện tại thế nào?"},
            {"label": "🥬 Tiến độ các vụ mùa", "prompt": "Các vụ trồng hiện tại tiến độ ra sao, bao giờ thu hoạch?"},
            {"label": "💧 Lịch sử tưới & dinh dưỡng", "prompt": "Hôm nay hoặc gần đây đã tưới nước và chăm sóc những gì?"},
            {"label": "⏰ Đặt lịch tưới ca sáng", "prompt": "Đặt lịch tưới nước vào lúc 07:30 sáng tại Luống 1A-1."},
            {"label": "📦 Kho nông sản & QR", "prompt": "Cho tôi xem danh sách các lô nông sản vừa thu hoạch trong kho."}
        ])
    else:
        prompts = [
            {"label": "🔍 Truy xuất nguồn gốc QR", "prompt": "Tôi muốn truy xuất nguồn gốc một lô nông sản theo mã QR."},
            {"label": "🥬 Nông sản sạch có sẵn", "prompt": "Trang trại hiện có những loại rau củ sạch nào vừa thu hoạch?"},
            {"label": "🌡️ Môi trường nhà kính", "prompt": "Nhiệt độ và vi khí hậu bên trong nhà kính hiện tại ra sao?"},
            {"label": "🌦️ Thời tiết hôm nay", "prompt": "Thời tiết khu vực hôm nay thế nào, có thích hợp chăm sóc cây không?"},
            {"label": "💡 Mẹo bảo quản rau tươi", "prompt": "Làm thế nào để bảo quản rau củ quả VietGAP tươi lâu trong tủ lạnh?"}
        ]
    return Response({
        "success": True,
        "is_staff": is_staff,
        "data": prompts
    })

@api_view(['GET', 'DELETE'])
@permission_classes([AllowAny])
def chat_history(request, sessionId):
    if request.method == 'GET':
        session = ChatSession.objects(sessionId=sessionId).first()
        return Response({
            "success": True,
            "data": {
                "sessionId": sessionId,
                "title": session.title if session else "Cuộc trò chuyện mới",
                "messages": session.messages if session else []
            }
        })

    # DELETE: Làm mới phiên trò chuyện
    ChatSession.objects(sessionId=sessionId).delete()
    return Response({
        "success": True,
        "message": "Đã làm mới phiên hội thoại thành công."
    })

@api_view(['POST'])
@permission_classes([AllowAny])
@throttle_classes([AiRateThrottle])
def send_chat_message(request):
    session_id = request.data.get('sessionId')
    user_msg = request.data.get('message', '')
    qr_code_text = request.data.get('qrCodeText')

    # Kiểm tra xem có file dataset (.zip) được đính kèm không
    attached_file = request.FILES.get('image') or request.FILES.get('file') or request.FILES.get('dataset')
    if attached_file and attached_file.name.lower().endswith(('.zip', '.tar.gz')):
        user_role = getattr(request.user, 'role', '')
        if user_role != 'admin':
            return Response({
                "success": True,
                "data": {
                    "reply": "⛔ **QUYỀN BỊ TỪ CHỐI:** Tính năng tải lên tập dữ liệu và huấn luyện lại mô hình học sâu AI chỉ dành riêng cho **Quản trị viên tối cao (Admin)**. Bạn vui lòng liên hệ Admin để thực hiện tác vụ này.",
                    "sessionId": session_id,
                    "tools_used": []
                }
            })

        # Xử lý lưu streaming file zip dataset an toàn
        import os, time
        from apps.ai_assistant.training_manager import validate_dataset_zip, get_base_dir
        staging_root = os.path.join(get_base_dir(), "tmp", "datasets")
        os.makedirs(staging_root, exist_ok=True)
        dest_zip = os.path.join(staging_root, f"dataset_{int(time.time())}_{attached_file.name}")
        try:
            with open(dest_zip, 'wb+') as dest:
                for chunk in attached_file.chunks(chunk_size=64 * 1024):
                    dest.write(chunk)
            val = validate_dataset_zip(dest_zip)
            if val.get("valid"):
                user_msg = (
                    f"{user_msg}\n\n[ADMIN ĐÃ ĐÍNH KÈM TẬP DỮ LIỆU ZIP HỢP LỆ]: "
                    f"File '{attached_file.name}' ({val['size_mb']}MB), "
                    f"tìm thấy {val['class_count']} lớp bệnh ({', '.join(val['classes'])}) "
                    f"với {val['image_count']} bức ảnh. Đường dẫn data.yaml: '{val['yaml_path']}'."
                )
            else:
                user_msg = f"{user_msg}\n\n[LỖI TẬP DỮ LIỆU]: File '{attached_file.name}' không hợp lệ: {val.get('error')}"
        except Exception as e:
            logger.error(f"Error handling zip upload in chat: {e}")
            user_msg = f"{user_msg}\n\n[LỖI TẬP DỮ LIỆU]: Lỗi đọc file zip: {str(e)}"

    image_url = None
    if attached_file and not attached_file.name.lower().endswith(('.zip', '.tar.gz')):
        file_obj = attached_file
        try:
            image_bytes = file_obj.read()
            file_obj.seek(0)
            if not qr_code_text and image_bytes:
                detected = decode_qr_from_bytes(image_bytes)
                if detected:
                    qr_code_text = detected
        except Exception as e:
            logger.warning(f"Error reading image bytes for QR scan: {e}")
            file_obj.seek(0)

        image_url = upload_image_to_cloudinary(file_obj)
    elif request.data.get('imageUrl'):
        image_url = request.data.get('imageUrl')

    result = process_chat_message(
        session_id=session_id,
        message_text=user_msg,
        user=request.user,
        image_url=image_url,
        qr_code_text=qr_code_text
    )

    return Response({
        "success": True,
        "data": result
    })
