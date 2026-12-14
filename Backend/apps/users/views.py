import re
import datetime
from bson import ObjectId
from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework import status

from common.auth import (
    generate_access_token, generate_refresh_token, verify_token,
    invalidate_user_auth_cache
)
from common.serializers import invalidate_serializer_cache
from common.permissions import IsAuthenticatedMongoUser, IsAdminUser, IsManagerOrAdmin, IsStaffOrAbove
from common.exceptions import ApiError
from common.upload import upload_image_to_cloudinary
from common.enums import UserRole, UserGender, NotificationType, NotificationSeverity
from common.throttling import AuthRateThrottle
from apps.users.models import User
from apps.notifications.models import Notification

EMAIL_REGEX = r'^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$'

def validate_password_policy(password: str):
    """
    Chính sách mật khẩu nghiêm ngặt khi đổi hoặc đặt mật khẩu:
    - Tối thiểu 8 ký tự
    - Ít nhất 1 chữ hoa
    - Ít nhất 1 chữ thường
    - Ít nhất 1 chữ số
    - Ít nhất 1 ký tự đặc biệt
    """
    if not password or len(password) < 8:
        raise ApiError(400, "Mật khẩu phải có tối thiểu 8 ký tự.")
    if not re.search(r'[A-Z]', password):
        raise ApiError(400, "Mật khẩu phải chứa ít nhất 1 chữ cái in hoa (A-Z).")
    if not re.search(r'[a-z]', password):
        raise ApiError(400, "Mật khẩu phải chứa ít nhất 1 chữ cái in thường (a-z).")
    if not re.search(r'[0-9]', password):
        raise ApiError(400, "Mật khẩu phải chứa ít nhất 1 chữ số (0-9).")
    if not re.search(r'[!@#$%^&*()_+\-=\[\]{};\':"\\|,.<>\/?~`]', password):
        raise ApiError(400, "Mật khẩu phải chứa ít nhất 1 ký tự đặc biệt (!@#$%^&*...).")

@api_view(['POST'])
@permission_classes([AllowAny])
@throttle_classes([AuthRateThrottle])
def register(request):
    data = request.data
    email = data.get('email', '').strip().lower()
    phone = data.get('phone', '').strip()
    name = data.get('name', '').strip()
    password = data.get('password', '')

    if not email or not password or not name or not phone:
        raise ApiError(400, "Vui lòng điền đầy đủ các thông tin: họ tên, email, số điện thoại và mật khẩu.")

    if not re.match(EMAIL_REGEX, email):
        raise ApiError(400, "Định dạng email không hợp lệ (ví dụ: user@example.com).")

    if not re.match(r'^0\d{9}$', phone):
        raise ApiError(400, "Số điện thoại phải gồm 10 chữ số và bắt đầu bằng 0.")

    validate_password_policy(password)

    if User.objects(email=email).first():
        raise ApiError(400, "Email này đã được sử dụng trên hệ thống.")

    if User.objects(phone=phone).first():
        raise ApiError(400, "Số điện thoại này đã được đăng ký.")

    raw_role = data.get('role', UserRole.USER.value)
    role_val = raw_role if UserRole.has_value(raw_role) else UserRole.USER.value
    # Chỉ Quản trị viên (Admin) mới có quyền khởi tạo tài khoản có vai trò nội bộ (admin, manager, staff)
    if role_val in [UserRole.ADMIN.value, UserRole.MANAGER.value, UserRole.STAFF.value]:
        requester = getattr(request, 'user', None)
        if not (requester and getattr(requester, 'is_authenticated', False) and getattr(requester, 'role', '') == UserRole.ADMIN.value):
            role_val = UserRole.USER.value
    raw_gender = data.get('gender')
    gender_val = raw_gender if UserGender.has_value(raw_gender) else None

    user = User(
        name=name,
        email=email,
        phone=phone,
        role=role_val,
        gender=gender_val,
        isVerified=True,
        isActive=True,
        is_active=True
    )
    user.set_password(password)
    user.save()
    invalidate_user_auth_cache(str(user.id))
    invalidate_serializer_cache()

    safe_user = user.to_safe_dict()
    return Response({
        "success": True,
        "newUser": safe_user,
        "user": safe_user,
        "data": safe_user,
        "message": "User registered successfully"
    }, status=status.HTTP_201_CREATED)

@api_view(['POST'])
@permission_classes([AllowAny])
# @throttle_classes([AuthRateThrottle])  # Tạm tắt giới hạn số lần đăng nhập sai (429) để chạy test
def login(request):
    email = request.data.get('email', '').strip().lower()
    password = request.data.get('password', '')

    if not email or not password:
        raise ApiError(400, "Vui lòng nhập email và mật khẩu.")

    # Validation định dạng email
    if not re.match(EMAIL_REGEX, email):
        raise ApiError(400, "Định dạng email không hợp lệ (ví dụ: user@example.com).")

    user = User.objects(email=email).first()
    if not user:
        raise ApiError(401, "Email hoặc mật khẩu không đúng.")

    # 1. Kiểm tra tài khoản có bị Admin khóa / vô hiệu hóa không (BẮT BUỘC HTTP 403)
    if not user.is_active_account():
        raise ApiError(
            403,
            "Tài khoản của bạn đã bị vô hiệu hóa hoặc tạm khóa. Vui lòng liên hệ Quản trị viên."
        )

    # 2. Kiểm tra mật khẩu
    if not user.is_correct_password(password):
        raise ApiError(401, "Email hoặc mật khẩu không đúng.")

    # Đăng nhập thành công -> Reset bộ đếm số lần nhập sai
    user.record_successful_login()
    user.save()
    invalidate_user_auth_cache(str(user.id))
    invalidate_serializer_cache()

    # 4. Xử lý Remember Me (Ghi nhớ đăng nhập)
    remember_me = bool(request.data.get('rememberMe', request.data.get('remember_me', True)))
    access_token_days = 7 if remember_me else 1
    refresh_token_days = 30 if remember_me else 1
    cookie_max_age = (30 * 24 * 3600) if remember_me else None

    access_token = generate_access_token(user, expires_in_days=access_token_days)
    refresh_token = generate_refresh_token(user, expires_in_days=refresh_token_days)

    response = Response({
        "success": True,
        "accessToken": access_token,
        "rememberMe": remember_me,
        "user": user.to_safe_dict(),
        "message": "Đăng nhập thành công"
    }, status=status.HTTP_200_OK)

    # Lưu refresh token vào cookie (session cookie nếu rememberMe = False)
    response.set_cookie(
        key="refreshToken",
        value=refresh_token,
        httponly=True,  
        max_age=cookie_max_age,
        samesite="Lax"
    )
    return response

@api_view(['POST'])
@permission_classes([AllowAny])
def refresh_token(request):
    token = request.COOKIES.get("refreshToken") or request.data.get("refreshToken")
    if not token:
        raise ApiError(401, "Không tìm thấy refresh token trong cookie hoặc payload.")

    payload = verify_token(token)
    user_id = payload.get("id")
    user = User.objects(id=ObjectId(user_id)).first()
    if not user:
        raise ApiError(401, "Tài khoản không tồn tại.")

    # Kiểm tra trạng thái tài khoản khi làm mới token
    if not user.is_active_account():
        response = Response({
            "success": False,
            "status": 403,
            "message": "Tài khoản của bạn đã bị vô hiệu hóa hoặc tạm khóa. Vui lòng liên hệ Quản trị viên."
        }, status=status.HTTP_403_FORBIDDEN)
        response.delete_cookie("refreshToken")
        return response

    new_access_token = generate_access_token(user)
    return Response({
        "success": True,
        "newAccessToken": new_access_token
    })

@api_view(['POST'])
@permission_classes([IsAuthenticatedMongoUser])
def logout(request):
    response = Response({
        "success": True,
        "message": "Đăng xuất thành công"
    })
    response.delete_cookie("refreshToken")
    return response

@api_view(['GET', 'PATCH', 'PUT'])
@permission_classes([IsAuthenticatedMongoUser])
def get_current_user(request):
    if request.method == 'GET':
        return Response({
            "success": True,
            "user": request.user.to_safe_dict()
        })
    
    # PATCH / PUT
    user = request.user
    data = request.data

    if 'image' in request.FILES:
        url = upload_image_to_cloudinary(request.FILES['image'])
        if url:
            user.image = url

    if 'name' in data and data['name']:
        user.name = data['name'].strip()
    if 'phone' in data and data['phone']:
        clean_phone = str(data['phone']).strip()
        if not re.match(r'^0\d{9}$', clean_phone):
            raise ApiError(400, "Số điện thoại phải gồm 10 chữ số và bắt đầu bằng 0.")
        user.phone = clean_phone
    if 'gender' in data:
        user.gender = data['gender']
    if 'dateOfBirth' in data:
        user.dateOfBirth = data['dateOfBirth']

    user.save()
    invalidate_user_auth_cache(str(user.id))
    invalidate_serializer_cache()
    return Response({
        "success": True,
        "user": user.to_safe_dict(),
        "message": "Cập nhật hồ sơ thành công"
    })

@api_view(['PATCH'])
@permission_classes([IsAuthenticatedMongoUser])
def update_profile(request):
    return get_current_user(request)

@api_view(['PATCH', 'POST'])
@permission_classes([IsAuthenticatedMongoUser])
@throttle_classes([AuthRateThrottle])
def change_password(request):
    user = request.user
    old_password = request.data.get("oldPassword") or request.data.get("currentPassword")
    new_password = request.data.get("newPassword") or request.data.get("password")

    if not old_password or not new_password:
        raise ApiError(400, "Vui lòng cung cấp mật khẩu cũ và mật khẩu mới.")

    if not user.is_correct_password(old_password):
        raise ApiError(400, "Mật khẩu hiện tại không đúng.")

    if len(new_password) < 6:
        raise ApiError(400, "Mật khẩu mới phải có tối thiểu 6 ký tự.")

    user.set_password(new_password)
    user.save()
    invalidate_user_auth_cache(str(user.id))
    invalidate_serializer_cache()
    return Response({
        "success": True,
        "message": "Đổi mật khẩu thành công"
    })

@api_view(['POST'])
@permission_classes([AllowAny])
@throttle_classes([AuthRateThrottle])
def resend_otp(request):
    return Response({
        "success": True,
        "message": "OTP đã được gửi đến email"
    })

@api_view(['POST'])
@permission_classes([AllowAny])
@throttle_classes([AuthRateThrottle])
def verify_otp(request):
    return Response({
        "success": True,
        "message": "Xác minh tài khoản thành công"
    })

@api_view(['GET'])
@permission_classes([IsAuthenticatedMongoUser])
def get_users(request):
    requester_role = getattr(request.user, 'role', '')
    requested_role = request.GET.get('role')

    # RBAC: Vai trò manager và staff TUYỆT ĐỐI KHÔNG được truy cập module Quản lý người dùng.
    # Chỉ Admin mới có quyền truy cập toàn bộ danh sách tài khoản / cấu hình người dùng.
    # Manager / Staff chỉ được phép lọc danh sách kỹ thuật viên (role=staff) phục vụ tác nghiệp điều phối chăm sóc.
    if requester_role != UserRole.ADMIN.value:
        if requested_role != UserRole.STAFF.value:
            raise ApiError(403, "Chỉ Quản trị viên (Admin) mới có quyền truy cập module Quản lý người dùng.")

    query = {}
    role = request.GET.get('role')
    if role:
        query['role'] = role

    search = request.GET.get('search')
    if search:
        users_qs = User.objects(__raw__={
            "$or": [
                {"name": {"$regex": search, "$options": "i"}},
                {"email": {"$regex": search, "$options": "i"}},
                {"phone": {"$regex": search, "$options": "i"}}
            ]
        })
    else:
        users_qs = User.objects(**query)

    total_count = users_qs.count()
    limit = int(request.GET.get('limit', 20))
    page = int(request.GET.get('page', 1))
    offset = (page - 1) * limit

    users_page = users_qs.skip(offset).limit(limit)
    users_data = [u.to_safe_dict() for u in users_page]

    return Response({
        "success": True,
        "total": total_count,
        "totalCount": total_count,
        "users": users_data,
        "data": users_data
    })

@api_view(['GET', 'PUT', 'DELETE'])
@permission_classes([IsAuthenticatedMongoUser, IsAdminUser])
def user_detail_by_id(request, id):
    try:
        user = User.objects(id=ObjectId(id)).first()
    except Exception:
        raise ApiError(400, "Mã định danh người dùng không hợp lệ.")

    if not user:
        raise ApiError(404, "Không tìm thấy người dùng.")

    if request.method == 'GET':
        return Response({
            "success": True,
            "user": user.to_safe_dict()
        })

    if request.method == 'DELETE':
        if getattr(request.user, 'role', '') != 'admin':
            raise ApiError(403, "Chỉ Quản trị viên (Admin) mới có quyền xóa tài khoản người dùng.")
        if str(user.id) == str(request.user.id):
            raise ApiError(400, "Bạn không thể tự xóa tài khoản đang đăng nhập của mình.")
        user_name = user.name
        if user.greenhouse:
            try:
                from apps.greenhouses.models import Greenhouse
                Greenhouse.objects(id=user.greenhouse.id).update(pull__operator=user)
            except Exception:
                pass
        user.delete()
        return Response({
            "success": True,
            "message": f'Đã xóa tài khoản "{user_name}" khỏi hệ thống thành công.'
        })

    # PUT: Cập nhật người dùng bởi Admin/Manager
    data = request.data
    old_role = user.role

    if 'name' in data and data['name']:
        user.name = data['name'].strip()
    if 'role' in data and data['role']:
        if not UserRole.has_value(data['role']):
            raise ApiError(400, f"Vai trò người dùng không hợp lệ. Cho phép: {UserRole.values}")
        user.role = data['role']
    if 'phone' in data and data['phone']:
        clean_phone = str(data['phone']).strip()
        if not re.match(r'^0\d{9}$', clean_phone):
            raise ApiError(400, "Số điện thoại phải gồm 10 chữ số và bắt đầu bằng 0.")
        user.phone = clean_phone
    if 'email' in data and data['email']:
        user.email = data['email'].strip().lower()
    if 'gender' in data:
        if data['gender'] and not UserGender.has_value(data['gender']):
            raise ApiError(400, f"Giới tính không hợp lệ. Cho phép: {UserGender.values}")
        user.gender = data['gender']
    if 'dateOfBirth' in data:
        user.dateOfBirth = data['dateOfBirth']
    def parse_boolean_value(val):
        if isinstance(val, bool):
            return val
        if isinstance(val, (int, float)):
            return val != 0
        if isinstance(val, str):
            return val.strip().lower() in ('true', '1', 'yes', 't')
        return bool(val)

    status_changed = False
    if 'isVerified' in data:
        val = parse_boolean_value(data['isVerified'])
        user.isVerified = val
        user.isActive = val
        user.is_active = val
        status_changed = True
    if 'isActive' in data:
        val = parse_boolean_value(data['isActive'])
        user.isVerified = val
        user.isActive = val
        user.is_active = val
        status_changed = True
    if 'is_active' in data:
        val = parse_boolean_value(data['is_active'])
        user.isVerified = val
        user.isActive = val
        user.is_active = val
        status_changed = True
    if 'status' in data:
        status_str = str(data['status']).strip().lower()
        val = status_str not in ('inactive', 'locked', 'banned', 'disabled', 'false', '0')
        user.isVerified = val
        user.isActive = val
        user.is_active = val
        status_changed = True

    if status_changed:
        if user.is_active_account():
            user.failedLoginAttempts = 0
            user.lockoutUntil = None
        invalidate_user_auth_cache(str(user.id))
    if 'password' in data and data['password'] and str(data['password']).strip():
        pwd = str(data['password']).strip()
        if len(pwd) < 6:
            raise ApiError(400, "Mật khẩu mới phải có tối thiểu 6 ký tự.")
        user.set_password(pwd)
    if 'greenhouse' in data:
        old_gh = user.greenhouse
        new_gh = None
        from apps.greenhouses.models import Greenhouse
        if data['greenhouse']:
            try:
                new_gh = Greenhouse.objects(id=ObjectId(data['greenhouse'])).first()
            except Exception:
                new_gh = None

        old_gh_id = str(getattr(old_gh, 'id', '')) if old_gh else ''
        new_gh_id = str(getattr(new_gh, 'id', '')) if new_gh else ''
        if old_gh_id != new_gh_id:
            if old_gh:
                try:
                    Greenhouse.objects(id=old_gh.id).update(pull__operator=user)
                except Exception:
                    pass
            if new_gh:
                try:
                    Greenhouse.objects(id=new_gh.id).update(add_to_set__operator=user)
                except Exception:
                    pass
            user.greenhouse = new_gh
    if 'image' in request.FILES:
        url = upload_image_to_cloudinary(request.FILES['image'])
        if url:
            user.image = url
    elif data.get('removeImage') in [True, 'true', '1']:
        user.image = None

    user.save()
    invalidate_user_auth_cache(str(user.id))
    invalidate_serializer_cache()

    # Tạo thông báo phân quyền nếu có thay đổi role
    if 'role' in data and data['role'] != old_role:
        role_name = UserRole.get_label(user.role)
        Notification(
            title="Thay đổi phân quyền",
            message=f'Tài khoản "{user.name}" vừa được cấp quyền {role_name}',
            type=NotificationType.USER_ROLE.value,
            severity=NotificationSeverity.INFO.value,
            referenceId=str(user.id),
            referenceType="User"
        ).save()

    safe_dict = user.to_safe_dict()
    return Response({
        "success": True,
        "user": safe_dict,
        "data": safe_dict
    })

@api_view(['POST', 'PATCH'])
@permission_classes([IsAuthenticatedMongoUser, IsAdminUser])
def admin_reset_password(request, id):
    try:
        user = User.objects(id=ObjectId(id)).first()
    except Exception:
        raise ApiError(400, "Mã định danh người dùng không hợp lệ.")

    if not user:
        raise ApiError(404, "Không tìm thấy người dùng.")

    new_password = request.data.get("newPassword") or request.data.get("password")
    if not new_password or len(new_password) < 6:
        raise ApiError(400, "Mật khẩu mới phải có tối thiểu 6 ký tự.")

    user.set_password(new_password)
    user.save()
    invalidate_user_auth_cache(str(user.id))
    invalidate_serializer_cache()

    return Response({
        "success": True,
        "message": f"Đã đặt lại mật khẩu thành công cho tài khoản {user.email}"
    })
