import os
import socketio
from django.core.asgi import get_asgi_application
from common.realtime import set_sio_instance

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'core.settings')

django_asgi_app = get_asgi_application()

# Khởi tạo Socket.IO Server hỗ trợ kết nối realtime từ Frontend React
sio = socketio.AsyncServer(
    async_mode='asgi',
    cors_allowed_origins='*',
    logger=False,
    engineio_logger=False
)
set_sio_instance(sio)

@sio.event
async def connect(sid, environ):
    pass

@sio.event
async def disconnect(sid):
    pass

# Đóng gói Socket.IO cùng Django ASGI app
application = socketio.ASGIApp(sio, django_asgi_app)
