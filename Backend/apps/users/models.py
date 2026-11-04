import datetime
import bcrypt
import secrets
import hashlib
from mongoengine import (
    Document, StringField, BooleanField, DateTimeField, 
    ReferenceField, IntField
)

from common.enums import UserRole, UserGender

class User(Document):
    meta = {
        'collection': 'users',
        'auto_create_index': False,
        'strict': False,  # Bỏ qua các trường legacy như rawPassword trong MongoDB
        'indexes': [
            'email',
            'phone',
            'role',
            'greenhouse',
            ('role', 'isVerified'),
        ]
    }

    name = StringField(required=True)
    image = StringField(default=None)
    email = StringField(required=True, unique=True)
    phone = StringField(required=True, unique=True)
    password = StringField(required=True)
    rawPassword = StringField(default=None) # Trường legacy từ bản Node.js cũ
    role = StringField(
        choices=UserRole.values,
        default=UserRole.USER.value
    )
    isVerified = BooleanField(default=True)
    isActive = BooleanField(default=True)
    is_active = BooleanField(default=True)
    failedLoginAttempts = IntField(default=0)
    lockoutUntil = DateTimeField(default=None)
    otp = StringField(default=None)
    otpExpires = DateTimeField(default=None)
    gender = StringField(choices=UserGender.values, default=None)
    dateOfBirth = DateTimeField(default=None)
    greenhouse = ReferenceField('Greenhouse', default=None)
    passwordResetToken = StringField(default=None)
    passwordResetExpires = DateTimeField(default=None)

    createdAt = DateTimeField(default=datetime.datetime.utcnow)
    updatedAt = DateTimeField(default=datetime.datetime.utcnow)

    @property
    def is_authenticated(self):
        return True

    @is_authenticated.setter
    def is_authenticated(self, value):
        pass

    @property
    def is_anonymous(self):
        return False

    @is_anonymous.setter
    def is_anonymous(self, value):
        pass

    def clean(self):
        if self.email:
            self.email = self.email.strip().lower()
        active = self.is_active_account()
        self.isVerified = active
        self.isActive = active
        self.is_active = active
        self.updatedAt = datetime.datetime.utcnow()

    def is_active_account(self) -> bool:
        """Kiểm tra tài khoản có đang hoạt động hay bị Admin khóa"""
        def _is_falsy(v):
            if v is None:
                return False
            if isinstance(v, bool):
                return not v
            if isinstance(v, (int, float)):
                return v == 0
            if isinstance(v, str):
                return v.strip().lower() in ('false', '0', 'no', 'f', 'inactive', 'locked', 'banned', 'disabled', '')
            return not bool(v)

        if _is_falsy(getattr(self, 'isVerified', True)):
            return False
        if _is_falsy(getattr(self, 'isActive', True)):
            return False
        if _is_falsy(getattr(self, 'is_active', True)):
            return False
        return True

    def is_locked_out(self):
        """Kiểm tra tài khoản có đang trong thời gian tạm khóa do nhập sai mật khẩu 5 lần liên tiếp"""
        if self.lockoutUntil and datetime.datetime.utcnow() < self.lockoutUntil:
            remaining_secs = (self.lockoutUntil - datetime.datetime.utcnow()).total_seconds()
            remaining_mins = max(1, int(round(remaining_secs / 60.0)))
            return True, remaining_mins
        return False, 0

    def record_failed_login(self) -> int:
        """Ghi nhận lần đăng nhập sai, nếu đủ 5 lần thì khóa 15 phút"""
        self.failedLoginAttempts = (self.failedLoginAttempts or 0) + 1
        if self.failedLoginAttempts >= 5:
            self.lockoutUntil = datetime.datetime.utcnow() + datetime.timedelta(minutes=15)
        return self.failedLoginAttempts

    def record_successful_login(self):
        """Reset bộ đếm đăng nhập sai khi đăng nhập thành công"""
        self.failedLoginAttempts = 0
        self.lockoutUntil = None

    def set_password(self, raw_password: str):
        """Mã hóa mật khẩu bằng bcrypt tương thích chuẩn bcryptjs của Node.js"""
        salt = bcrypt.gensalt(10)
        hashed = bcrypt.hashpw(raw_password.encode('utf-8'), salt)
        self.password = hashed.decode('utf-8')

    def is_correct_password(self, candidate_password: str) -> bool:
        """Kiểm tra mật khẩu khớp với hash bcrypt đã lưu trong MongoDB"""
        if not self.password or not candidate_password:
            return False
        try:
            return bcrypt.checkpw(
                candidate_password.encode('utf-8'),
                self.password.encode('utf-8')
            )
        except Exception:
            return False

    def create_password_token(self) -> str:
        """Tạo mã xác thực reset mật khẩu"""
        reset_token = secrets.token_hex(32)
        self.passwordResetToken = hashlib.sha256(reset_token.encode('utf-8')).hexdigest()
        self.passwordResetExpires = datetime.datetime.utcnow() + datetime.timedelta(minutes=15)
        return reset_token

    def to_safe_dict(self):
        """Trả về dữ liệu an toàn loại bỏ mật khẩu và mã OTP"""
        from common.serializers import mongo_to_dict
        d = mongo_to_dict(self)
        d.pop('password', None)
        d.pop('rawPassword', None)
        d.pop('otp', None)
        d.pop('otpExpires', None)
        d.pop('passwordResetToken', None)
        d.pop('passwordResetExpires', None)
        d.pop('failedLoginAttempts', None)
        d.pop('lockoutUntil', None)
        return d

    def __str__(self):
        return f"{self.name} ({self.email}) - {self.role}"
