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

def init_mongo_connection():
    """
    Kết nối tới MongoDB Atlas sử dụng MongoEngine
    Đảm bảo kết nối đồng nhất với database 'test' của Mongoose Node.js
    """
    mongodb_url = os.getenv("MONGODB_URL", "mongodb://localhost:27017/test")
    db_name = os.getenv("MONGODB_DB", "test")
    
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

        # Tự động nạp các Document models vào MongoEngine Registry
        from apps.users.models import User
        from apps.greenhouses.models import Greenhouse, GreenhouseCage, Bed
        from apps.cultivation.models import Vegetable, SeedBatch, CropCycle, CareTask
        from apps.iot_sensors.models import SensorReading, Alert
        from apps.notifications.models import Notification
        from apps.iot_sensors.models import SensorReading, Alert
        from apps.notifications.models import Notification

        try:
            from apps.products.models import Product, Category
        except ImportError:
            pass

        try:
            from apps.ai_assistant.models import PestObservation, ChatSession
        except ImportError:
            pass

        return connection
    except Exception as e:
        logger.error(f"❌ Lỗi kết nối MongoDB: {e}")
        raise e

def ensure_database_indexes():
    """Tự động kiểm tra và khởi tạo các Index hiệu năng cao trên MongoDB Atlas"""
    try:
        from apps.users.models import User
        from apps.greenhouses.models import Greenhouse, GreenhouseCage, Bed
        from apps.cultivation.models import Vegetable, SeedBatch, CropCycle, CareTask
        from apps.iot_sensors.models import SensorReading, Alert
        from apps.notifications.models import Notification
        models = [
            User, Greenhouse, GreenhouseCage, Bed,
            Vegetable, SeedBatch, CropCycle, CareTask,
            SensorReading, Alert, Notification
        ]
        try:
            from apps.products.models import Product, Category
            models.extend([Product, Category])
        except ImportError:
            pass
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
