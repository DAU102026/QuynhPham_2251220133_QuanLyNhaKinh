import asyncio
import logging
from asgiref.sync import async_to_sync

logger = logging.getLogger(__name__)

# Global Socket.IO Server instance
sio_server = None

def set_sio_instance(instance):
    global sio_server
    sio_server = instance

def broadcast(event: str, data: dict = None):
    """
    Phát sự kiện realtime tới toàn bộ các client đang kết nối (React Web)
    Tương đương logic broadcast() trong realtimeHub.js của Node.js
    """
    # Tự động làm mới cache tuần tự hóa Document khi có bất kỳ thay đổi nào
    try:
        from common.serializers import invalidate_serializer_cache
        invalidate_serializer_cache()
    except Exception:
        pass

    if data is None:
        data = {}

    if sio_server:
        try:
            try:
                loop = asyncio.get_running_loop()
                loop.create_task(sio_server.emit(event, data))
                loop.create_task(sio_server.emit("data_updated", {"event": event, "data": data}))
            except RuntimeError:
                async_to_sync(sio_server.emit)(event, data)
                async_to_sync(sio_server.emit)("data_updated", {"event": event, "data": data})
            logger.info(f"📡 [Realtime Hub] Đã phát sự kiện realtime: {event}")
        except Exception as e:
            logger.warning(f"⚠️ [Realtime Hub] Lỗi phát socket: {e}")
    else:
        logger.debug(f"[Realtime Hub] Chưa khởi tạo Socket.IO, bỏ qua emit sự kiện: {event}")
