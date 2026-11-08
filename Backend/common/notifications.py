"""
Common Notification Service
Gửi thông báo hệ thống, lưu trữ vào MongoDB và phát Realtime tới React Web qua Socket.IO / SSE
"""

import logging
from bson import ObjectId

logger = logging.getLogger(__name__)

def send_system_notification(
    title: str = "Thông báo hệ thống",
    message: str = "",
    notif_type: str = "system",
    severity: str = "info",
    user_id=None,
    reference_id: str = None,
    reference_type: str = None,
    greenhouse_id=None,
    cage_id=None,
    bed_id=None,
    task_type: str = None,
    link: str = None
):
    try:
        from apps.notifications.models import Notification
        from common.serializers import mongo_to_dict
        from common.realtime import broadcast

        gh_ref = None
        if greenhouse_id:
            gh_ref = greenhouse_id if hasattr(greenhouse_id, 'id') else ObjectId(str(greenhouse_id))

        cage_ref = None
        if cage_id:
            cage_ref = cage_id if hasattr(cage_id, 'id') else ObjectId(str(cage_id))

        bed_ref = None
        if bed_id:
            bed_ref = bed_id if hasattr(bed_id, 'id') else ObjectId(str(bed_id))

        u_ref = None
        if user_id:
            u_ref = user_id if hasattr(user_id, 'id') else ObjectId(str(user_id))

        notif = Notification(
            title=title,
            message=message,
            type=notif_type or "system",
            severity=severity or "info",
            userId=u_ref,
            referenceId=str(reference_id) if reference_id else None,
            referenceType=reference_type,
            greenhouseId=gh_ref,
            cageId=cage_ref,
            bedId=bed_ref,
            taskType=task_type,
            link=link,
            isRead=False
        )
        notif.save()

        # Phát Realtime tới các client đang kết nối
        try:
            notif_data = mongo_to_dict(notif)
            broadcast("new_notification", notif_data)
            if u_ref:
                broadcast(f"notification_{str(u_ref)}", notif_data)
        except Exception as bex:
            logger.warning(f"Lỗi phát realtime thông báo: {bex}")

        return notif
    except Exception as e:
        logger.error(f"[send_system_notification] Lỗi lưu thông báo: {e}")
        return None
