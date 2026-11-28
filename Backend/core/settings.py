import os
import warnings
from pathlib import Path
from dotenv import load_dotenv
import cloudinary

# Bỏ qua cảnh báo InsecureKeyLengthWarning để tương thích key cũ & FutureWarning của genai
try:
    from jwt.warnings import InsecureKeyLengthWarning
    warnings.filterwarnings("ignore", category=InsecureKeyLengthWarning)
except ImportError:
    pass
warnings.filterwarnings("ignore", category=FutureWarning)

BASE_DIR = Path(__file__).resolve().parent.parent

# Load biến môi trường từ .env
load_dotenv(BASE_DIR / '.env')

SECRET_KEY = os.getenv('DJANGO_SECRET_KEY', 'django-insecure-greenhouse-smart-farm-key')
DEBUG = os.getenv('DEBUG', 'True').lower() in ('true', '1', 'yes')
ALLOWED_HOSTS = ['*']

# Application definition
INSTALLED_APPS = [
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.staticfiles',
    
    # Third party packages
    'rest_framework',
    'corsheaders',

    # Custom Greenhouse Apps
    'apps.users',
    'apps.greenhouses',
    'apps.cultivation',
    'apps.environment',
    'apps.products',
    'apps.traceability',
    'apps.notifications',
    'apps.ai_assistant',
]

MIDDLEWARE = [
    'corsheaders.middleware.CorsMiddleware',  # Bắt buộc đặt trên cùng để xử lý CORS preflight
    'common.middleware.ExpressStyleUrlMiddleware',  # Hỗ trợ nhận cả /api/abc và /api/abc/ như Express.js
    'django.middleware.security.SecurityMiddleware',
    'django.middleware.common.CommonMiddleware',
]

APPEND_SLASH = False

ROOT_URLCONF = 'core.urls'

WSGI_APPLICATION = 'core.wsgi.application'
ASGI_APPLICATION = 'core.asgi.application'

# SQLite dùng nội bộ cho Django system state (Dữ liệu nghiệp vụ dùng 100% MongoDB Atlas qua MongoEngine)
DATABASES = {
    'default': {
        'ENGINE': 'django.db.backends.sqlite3',
        'NAME': BASE_DIR / 'db.sqlite3',
    }
}

# Cấu hình Cache bộ nhớ trong (LocMemCache) hiệu năng cao dùng cho Rate Limiting / Throttling
CACHES = {
    'default': {
        'BACKEND': 'django.core.cache.backends.locmem.LocMemCache',
        'LOCATION': 'greenhouse_rate_limit_cache',
    }
}

# Cấu hình Django REST Framework
REST_FRAMEWORK = {
    'DEFAULT_AUTHENTICATION_CLASSES': [
        'common.auth.MongoJWTAuthentication',
    ],
    'DEFAULT_PERMISSION_CLASSES': [
        'rest_framework.permissions.AllowAny',
    ],
    'DEFAULT_THROTTLE_CLASSES': [
        'common.throttling.MongoAnonRateThrottle',
        'common.throttling.MongoUserRateThrottle',
    ],
    'DEFAULT_THROTTLE_RATES': {
        'anon': '120/minute',
        'user': '600/minute',
        'auth': '60/minute',
        'ai': '20/minute',
        'order': '10/minute',
    },
    'EXCEPTION_HANDLER': 'common.exceptions.custom_exception_handler',
}

# Cấu hình JWT & Xác thực
JWT_SECRET = os.getenv('JWT_SECRET', 'Abcd1234')

# Cấu hình CORS tương thích Frontend React trên Render và Local
CORS_ALLOW_ALL_ORIGINS = True
CORS_ALLOW_CREDENTIALS = True
CORS_ALLOWED_ORIGINS = [
    "https://nha-kinh-thong-minh-ztc6.onrender.com",
    "https://quan-ly-nha-kinh.onrender.com",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:8020",
    "http://127.0.0.1:8020",
]
CORS_ALLOWED_ORIGIN_REGEXES = [
    r"^https:\/\/.*\.onrender\.com$",
    r"^http:\/\/localhost:[0-9]+$",
    r"^http:\/\/127\.0\.0\.1:[0-9]+$",
]
CORS_ALLOW_HEADERS = [
    'accept',
    'accept-encoding',
    'authorization',
    'content-type',
    'dnt',
    'origin',
    'user-agent',
    'x-csrftoken',
    'x-requested-with',
]

# Cấu hình Cloudinary
cloudinary.config(
    cloud_name=os.getenv('CLOUDINARY_NAME'),
    api_key=os.getenv('CLOUDINARY_KEY'),
    api_secret=os.getenv('CLOUDINARY_SECRET'),
    secure=True
)

# Cấu hình Email SMTP (gửi mã xác thực OTP)
EMAIL_BACKEND = 'django.core.mail.backends.smtp.EmailBackend'
EMAIL_HOST = 'smtp.gmail.com'
EMAIL_PORT = 587
EMAIL_USE_TLS = True
EMAIL_HOST_USER = os.getenv('EMAIL_NAME', '')
EMAIL_HOST_PASSWORD = os.getenv('EMAIL_APP_PASSWORD', '')

# Múi giờ Việt Nam khớp logic CareScheduler
TIME_ZONE = 'Asia/Ho_Chi_Minh'
USE_TZ = True

STATIC_URL = 'static/'

# Tự động kích hoạt kết nối MongoEngine khi nạp settings
from common.mongo import init_mongo_connection, ensure_database_indexes
init_mongo_connection()

# Khởi chạy kiểm tra Index trong luồng nền (background thread) để không chặn tiến trình khởi động server
import threading
threading.Thread(target=ensure_database_indexes, daemon=True, name="EnsureMongoIndexes").start()
