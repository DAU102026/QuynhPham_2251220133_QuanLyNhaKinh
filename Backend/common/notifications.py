import datetime
import logging
from common.serializers import mongo_to_dict
from common.realtime import broadcast

logger = logging.getLogger(__name__)

def send_system_notification(
    title: str,
    message: str,
    notif_type: str = "system",
    severity: str = "info",
    reference_id: str = None,
    reference_type: str = None,
    user_id=None,
    greenhouse_id=None,
    cage_id=None,
    bed_id=None,
    task_type: str = None
):
    """
    Tạo bản ghi Notification trong MongoDB và phát Socket.IO realtime ('new_notification')
    ngay lập tức tới toàn bộ người dùng và chuông thông báo (NotificationBell).
    """
    from apps.notifications.models import Notification

    try:
        # TC-CARE-037: Chống gửi thông báo giao việc / nhắc việc trùng lặp trong thời gian ngắn (30s)
        if reference_id and user_id:
            cutoff = datetime.datetime.utcnow() - datetime.timedelta(seconds=30)
            existing = Notification.objects(
                referenceId=str(reference_id),
                userId=user_id,
                title=title,
                createdAt__gte=cutoff
            ).first()
            if existing:
                return existing

        notif = Notification(
            title=title,
            message=message,
            type=notif_type,
            severity=severity,
            referenceId=str(reference_id) if reference_id else None,
            referenceType=reference_type,
            userId=user_id,
            greenhouseId=greenhouse_id,
            cageId=cage_id,
            bedId=bed_id,
            taskType=task_type,
            isRead=False,
            readBy=[],
            createdAt=datetime.datetime.utcnow(),
            updatedAt=datetime.datetime.utcnow()
        )
        notif.save()
        serialized = mongo_to_dict(notif)
        broadcast("new_notification", serialized)
        logger.info(f"🔔 [Notification Hub] Đã gửi thông báo '{title}': {message}")
        return notif
    except Exception as e:
        logger.error(f"❌ [Notification Hub] Lỗi gửi thông báo hệ thống: {e}")
        return None
