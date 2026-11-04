from rest_framework.permissions import BasePermission

class IsAuthenticatedMongoUser(BasePermission):
    """Yêu cầu người dùng phải đăng nhập qua JWT hợp lệ và tài khoản đang hoạt động"""
    message = "Tài khoản của bạn đã bị vô hiệu hóa hoặc tạm khóa. Vui lòng liên hệ Quản trị viên."

    def has_permission(self, request, view):
        user = getattr(request, 'user', None)
        if not user or not getattr(user, 'is_authenticated', False):
            return False
        if hasattr(user, 'is_active_account') and not user.is_active_account():
            self.message = "Tài khoản của bạn đã bị vô hiệu hóa hoặc tạm khóa. Vui lòng liên hệ Quản trị viên."
            return False
        return True

class IsAdminUser(BasePermission):
    """Chỉ dành cho quản trị viên tối cao (admin)"""
    def has_permission(self, request, view):
        return bool(
            request.user and 
            getattr(request.user, 'is_authenticated', False) and 
            getattr(request.user, 'role', '') == 'admin'
        )

class IsManagerOrAdmin(BasePermission):
    """Dành cho Admin hoặc Quản lý trang trại (Manager)"""
    def has_permission(self, request, view):
        return bool(
            request.user and 
            getattr(request.user, 'is_authenticated', False) and 
            getattr(request.user, 'role', '') in ['admin', 'manager']
        )

class IsStaffOrAbove(BasePermission):
    """Dành cho Admin, Manager hoặc Kỹ thuật viên (Staff)"""
    def has_permission(self, request, view):
        return bool(
            request.user and 
            getattr(request.user, 'is_authenticated', False) and 
            getattr(request.user, 'role', '') in ['admin', 'manager', 'staff']
        )

def get_user_assigned_greenhouse_id(user):
    """
    Lấy ID nhà kính mà người dùng (đặc biệt là nhân viên Staff) được phân công phụ trách:
    - Admin / Manager: trả về None (toàn quyền truy cập tất cả nhà kính).
    - Staff: 
      + Nếu có gán user.greenhouse -> trả về ObjectId của nhà kính đó.
      + Hoặc nếu user.id nằm trong Greenhouse.operator -> lấy ID nhà kính đó.
      + Nếu Staff chưa được phân công nhà kính nào -> trả về False (không có quyền xem bất kỳ nhà kính nào).
    - Khác: trả về None.
    """
    if not user or not getattr(user, 'is_authenticated', False):
        return None
    if getattr(user, 'role', '') == 'staff':
        gh = getattr(user, 'greenhouse', None)
        if gh:
            return getattr(gh, 'id', gh)
        # Fallback kiểm tra Greenhouse.operator
        try:
            from apps.greenhouses.models import Greenhouse
            user_id = getattr(user, 'id', None)
            if user_id:
                gh_obj = Greenhouse.objects(operator=user_id).first()
                if gh_obj:
                    return gh_obj.id
        except Exception:
            pass
        return False
    return None

