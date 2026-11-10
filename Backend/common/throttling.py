from rest_framework.throttling import SimpleRateThrottle, AnonRateThrottle, UserRateThrottle

class MongoUserRateThrottle(UserRateThrottle):
    """
    Giới hạn tốc độ gọi API cho người dùng đã xác thực (Admin, Manager, Staff, User).
    Tương thích hoàn hảo với User document của MongoEngine (sử dụng user.id hoặc user.pk).
    """
    scope = 'user'

    def get_cache_key(self, request, view):
        if request.user and getattr(request.user, 'is_authenticated', False):
            ident = str(getattr(request.user, 'id', None) or getattr(request.user, 'pk', None) or 'auth_user')
        else:
            ident = self.get_ident(request)

        return self.cache_format % {
            'scope': self.scope,
            'ident': ident
        }

class MongoAnonRateThrottle(AnonRateThrottle):
    """
    Giới hạn tốc độ gọi API cho khách vãng lai (chưa đăng nhập).
    Dựa trên địa chỉ IP client.
    """
    scope = 'anon'

class AuthRateThrottle(SimpleRateThrottle):
    """
    Giới hạn riêng cho các API xác thực nhạy cảm: Đăng nhập, Gửi lại OTP, Xác thực OTP, Đổi mật khẩu.
    Ngăn chặn tấn công dò mật khẩu (Brute-Force) và Spam gửi email OTP.
    """
    scope = 'auth'

    def get_cache_key(self, request, view):
        ident = self.get_ident(request)
        return self.cache_format % {
            'scope': self.scope,
            'ident': ident
        }

class AiRateThrottle(SimpleRateThrottle):
    """
    Giới hạn gọi Trợ lý AI và Chẩn đoán bệnh cây trồng (Gemini API).
    Ngăn chặn spam làm cạn kiệt hạn mức (Quota) của Google AI Studio.
    """
    scope = 'ai'

    def get_cache_key(self, request, view):
        if request.user and getattr(request.user, 'is_authenticated', False):
            ident = str(getattr(request.user, 'id', None) or getattr(request.user, 'pk', None))
        else:
            ident = self.get_ident(request)

        return self.cache_format % {
            'scope': self.scope,
            'ident': ident
        }

class OrderRateThrottle(SimpleRateThrottle):
    """
    Giới hạn tạo đơn hàng thương mại điện tử nhằm ngăn chặn bot spam đơn ảo.
    """
    scope = 'order'

    def get_cache_key(self, request, view):
        ident = self.get_ident(request)
        return self.cache_format % {
            'scope': self.scope,
            'ident': ident
        }
