import os
import logging
from mongoengine import connect, disconnect
from dotenv import load_dotenv

# Cấu hình DNS Server độ tin cậy cao (Google / Cloudflare DNS) cho dnspython
# nhằm giải quyết triệt để lỗi phân giải MongoDB Atlas SRV (_mongodb._tcp) trên mạng Windows
try:
    import dns.resolver
    resolver = dns.resolver.Resolver(configure=True)
    resolver.nameservers = ['8.8.8.8', '1.1.1.1', '8.8.4.4']
    dns.resolver.default_resolver = resolver
except Exception:
    pass

load_dotenv()
logger = logging.getLogger(__name__)

DEFAULT_MONGO_URI = "mongodb+srv://phamnguyennhuquynh15_db_user:vKm8wVmh3jT2D3bo@cluster2.d8vpmke.mongodb.net/"
DEFAULT_DB_NAME = "admins"

def init_mongo_connection():
    """
    Kết nối tới MongoDB Atlas sử dụng MongoEngine
    Hỗ trợ đồng thời cả MONGODB_URI, MONGODB_URL và DATABASE_URL từ biến môi trường
    Có fallback cố định về MongoDB Atlas Cloud cluster để không bao giờ bị mất dữ liệu khi restart trên Render.
    """
    mongodb_url = (
        os.getenv("MONGODB_URI") or 
        os.getenv("MONGODB_URL") or 
        os.getenv("DATABASE_URL") or 
        DEFAULT_MONGO_URI
    )
    db_name = os.getenv("MONGODB_DB") or DEFAULT_DB_NAME
    
    try:
        connection = connect(
            db=db_name,
            host=mongodb_url,
            alias="default",
            maxPoolSize=50,
            minPoolSize=5,
            maxIdleTimeMS=60000,
            serverSelectionTimeoutMS=5000,
            connectTimeoutMS=5000,
            socketTimeoutMS=15000
        )
        logger.info(f"✅ Đã kết nối thành công tới MongoDB: {db_name}")

        # Tự động nạp toàn bộ Document models vào MongoEngine Registry
        # để giải quyết triệt để lỗi NotRegistered khi giải mã ReferenceField
        from apps.users.models import User
        from apps.greenhouses.models import Greenhouse, Bed
        from apps.cultivation.models import Vegetable, SeedBatch, CropCycle, CareTask
        from apps.products.models import Product, Category
        from apps.environment.models import SensorReading, Alert
        from apps.notifications.models import Notification
        from apps.ai_assistant.models import PestObservation, ChatSession

        return connection
    except Exception as e:
        logger.error(f"❌ Lỗi kết nối MongoDB: {e}")
        raise e

def ensure_database_indexes():
    """Tự động kiểm tra và khởi tạo các Index hiệu năng cao trên MongoDB Atlas"""
    try:
        from apps.users.models import User
        from apps.greenhouses.models import Greenhouse, Bed
        from apps.cultivation.models import Vegetable, SeedBatch, CropCycle, CareTask
        from apps.products.models import Product, Category
        from apps.environment.models import SensorReading, Alert
        from apps.notifications.models import Notification

        models = [
            User, Greenhouse, Bed,
            Vegetable, SeedBatch, CropCycle, CareTask,
            Product, Category, SensorReading, Alert, Notification
        ]
        created = 0
        for m in models:
            try:
                m.ensure_indexes()
                created += 1
            except Exception as ex:
                logger.warning(f"Bỏ qua index cho {m.__name__}: {ex}")
        logger.info(f"⚡ Đã tối ưu hóa index cơ sở dữ liệu cho {created} models trên MongoDB.")
    except Exception as e:
        logger.warning(f"Lỗi khi kiểm tra index: {e}")
