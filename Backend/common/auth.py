import os
import warnings
import jwt
import datetime
from bson import ObjectId
from rest_framework.authentication import BaseAuthentication
from rest_framework.exceptions import AuthenticationFailed
from apps.users.models import User
from dotenv import load_dotenv

# Tắt cảnh báo độ dài key của PyJWT để tương thích 100% với secret key cũ (Abcd1234)
try:
    from jwt.warnings import InsecureKeyLengthWarning
    warnings.filterwarnings("ignore", category=InsecureKeyLengthWarning)
except ImportError:
    pass

load_dotenv()
JWT_SECRET = os.getenv("JWT_SECRET") or os.getenv("DJANGO_SECRET_KEY") or "Abcd1234"
JWT_ALGORITHM = "HS256"

def generate_access_token(user: User, expires_in_days: int = 1) -> str:
    """Sinh access token khớp định dạng của Node.js jsonwebtoken"""
    payload = {
        "id": str(user.id),
        "role": user.role,
        "exp": datetime.datetime.utcnow() + datetime.timedelta(days=expires_in_days),
        "iat": datetime.datetime.utcnow(),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)

def generate_refresh_token(user: User, expires_in_days: int = 7) -> str:
    """Sinh refresh token lưu vào cookie"""
    payload = {
        "id": str(user.id),
        "exp": datetime.datetime.utcnow() + datetime.timedelta(days=expires_in_days),
        "iat": datetime.datetime.utcnow(),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)

_USER_AUTH_CACHE = {}
_USER_AUTH_CACHE_TTL = 60.0  # 60s cache trong bộ nhớ

def invalidate_user_auth_cache(user_id: str = None):
    global _USER_AUTH_CACHE
    if user_id:
        _USER_AUTH_CACHE.pop(str(user_id), None)
    else:
        _USER_AUTH_CACHE.clear()

def _get_cached_user(user_id: str):
    import time
    now = time.time()
    cached = _USER_AUTH_CACHE.get(str(user_id))
    if cached:
        user_obj, expire_at = cached
        if now < expire_at:
            return user_obj
    try:
        user = User.objects(id=ObjectId(user_id)).first()
        if user:
            user.is_authenticated = True
            _USER_AUTH_CACHE[str(user_id)] = (user, now + _USER_AUTH_CACHE_TTL)
        return user
    except Exception:
        return None

def verify_token(token: str) -> dict:
    """Giải mã và xác thực token JWT"""
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        return payload
    except jwt.ExpiredSignatureError:
        raise AuthenticationFailed("Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.")
    except jwt.InvalidTokenError:
        raise AuthenticationFailed("Mã xác thực không hợp lệ.")

class MongoJWTAuthentication(BaseAuthentication):
    """
    DRF Authentication Class xác thực Bearer Token tương thích 100% với React client
    """
    def authenticate(self, request):
        auth_header = request.headers.get("Authorization") or request.META.get("HTTP_AUTHORIZATION")
        if not auth_header:
            return None

        parts = auth_header.split()
        if len(parts) != 2 or parts[0].lower() != "bearer":
            return None

        token = parts[1]
        payload = verify_token(token)
        user_id = payload.get("id")

        if not user_id:
            raise AuthenticationFailed("Token không chứa thông tin định danh người dùng.")

        user = _get_cached_user(user_id)

        if not user:
            raise AuthenticationFailed("Người dùng không tồn tại.")

        if hasattr(user, 'is_active_account') and not user.is_active_account():
            from rest_framework.exceptions import PermissionDenied
            raise PermissionDenied("Tài khoản của bạn đã bị vô hiệu hóa hoặc tạm khóa. Vui lòng liên hệ Quản trị viên.")

        user.is_authenticated = True
        return (user, token)

    def authenticate_header(self, request):
        return 'Bearer realm="api"'

class LenientMongoJWTAuthentication(BaseAuthentication):
    """
    Xác thực JWT mềm dẻo cho các endpoint AllowAny / công khai (như notification/my, public shop, v.v.):
    - Nếu có token và token hợp lệ: gắn request.user (is_authenticated = True).
    - Nếu không có token, hoặc token hết hạn/không hợp lệ: KHÔNG ném lỗi 401 mà trả về None.
      Nhờ đó, view AllowAny vẫn thực thi bình thường và trả về kết quả an toàn (0 thông báo / khách vãng lai).
    """
    def authenticate(self, request):
        auth_header = request.headers.get("Authorization") or request.META.get("HTTP_AUTHORIZATION")
        if not auth_header:
            return None

        parts = auth_header.split()
        if len(parts) != 2 or parts[0].lower() != "bearer":
            return None

        token = parts[1]
        try:
            payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
            user_id = payload.get("id")
            if not user_id:
                return None
            user = _get_cached_user(user_id)
            if not user:
                return None
            if hasattr(user, 'is_active_account') and not user.is_active_account():
                return None
            user.is_authenticated = True
            return (user, token)
        except Exception:
            return None

    def authenticate_header(self, request):
        return 'Bearer realm="api"'


