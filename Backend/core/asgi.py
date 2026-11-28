import os
import django
import socketio
from django.core.asgi import get_asgi_application

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'core.settings')
django.setup()

# Khởi tạo Socket.IO Async Server tương thích hoàn toàn Socket.IO client của React
sio = socketio.AsyncServer(
    async_mode='asgi',
    cors_allowed_origins='*',
    logger=False,
    engineio_logger=False
)

@sio.event
async def connect(sid, environ):
    # print(f"Client kết nối Socket: {sid}")
    pass

@sio.event
async def join_room(sid, user_id):
    await sio.enter_room(sid, str(user_id))
    # print(f"User {user_id} đã tham gia room")

@sio.event
async def disconnect(sid):
    # print(f"Client ngắt kết nối: {sid}")
    pass

django_asgi_app = get_asgi_application()

# Bọc Socket.IO và Django ASGI thành 1 ứng dụng đồng nhất
application = socketio.ASGIApp(sio, other_asgi_app=django_asgi_app)

# Gắn sio server vào realtime hub
from common.realtime import set_sio_instance
set_sio_instance(sio)

# Khởi chạy CareScheduler
from apps.tasks.care_scheduler import start_care_scheduler
start_care_scheduler()

# Warm-up trước AI detector singleton trong background để tránh trễ lần gọi đầu
try:
    import threading
    def _warmup_ai():
        from common.yolo_detector import get_yolo_detector
        get_yolo_detector()
    threading.Thread(target=_warmup_ai, daemon=True).start()
except Exception:
    pass
