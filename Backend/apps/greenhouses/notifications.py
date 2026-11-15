import logging
from common.notifications import send_system_notification

logger = logging.getLogger(__name__)

def notify_greenhouse_change(action: str, greenhouse, user=None, old_name: str = None):
    """
    Gửi thông báo hệ thống và realtime khi Thêm / Sửa / Xóa Nhà kính.
    """
    try:
        gh_id = str(getattr(greenhouse, 'id', greenhouse))
        gh_name = old_name or getattr(greenhouse, 'name', 'Nhà kính')
        user_id = getattr(user, 'id', None)

        if action == "create":
            area_str = f", Diện tích: {greenhouse.area} m²" if getattr(greenhouse, 'area', None) else ""
            title = "🏡 Tạo mới nhà kính"
            message = f"Đã khởi tạo nhà kính '{greenhouse.name}' ({greenhouse.address}{area_str})."
            severity = "info"
        elif action == "update":
            title = "🏡 Cập nhật nhà kính"
            message = f"Đã cập nhật thông tin nhà kính '{greenhouse.name}'."
            severity = "info"
        elif action == "delete":
            title = "🏡 Xóa nhà kính"
            message = f"Đã xóa nhà kính '{gh_name}' khỏi hệ thống."
            severity = "warning"
        else:
            return None

        return send_system_notification(
            title=title,
            message=message,
            notif_type="greenhouse",
            severity=severity,
            reference_id=gh_id,
            reference_type="Greenhouse",
            greenhouse_id=greenhouse if action != "delete" else None,
            user_id=user_id
        )
    except Exception as e:
        logger.error(f"[notify_greenhouse_change] Lỗi gửi thông báo: {e}")
        return None


def notify_bed_change(action: str, bed, user=None, greenhouse=None, old_name: str = None, old_code: str = None):
    """
    Gửi thông báo hệ thống và realtime khi Thêm / Sửa / Xóa Luống canh tác (Bed).
    """
    try:
        bed_id = str(getattr(bed, 'id', bed))
        bed_name = old_name or getattr(bed, 'name', 'Luống')
        bed_code = old_code or getattr(bed, 'bedCode', '')
        user_id = getattr(user, 'id', None)

        gh = greenhouse or getattr(bed, 'greenhouse', None)
        gh_name = getattr(gh, 'name', '')
        loc_str = f" tại {gh_name}" if gh_name else ""

        if action == "create":
            code_str = f" (Mã: {bed.bedCode})" if getattr(bed, 'bedCode', None) else ""
            soil_str = f", Loại đất: {bed.soilType}" if getattr(bed, 'soilType', None) else ""
            title = "🌱 Tạo mới luống canh tác"
            message = f"Đã tạo luống '{bed.name}'{code_str}{soil_str}{loc_str}."
            severity = "info"
        elif action == "update":
            code_str = f" (Mã: {bed.bedCode})" if getattr(bed, 'bedCode', None) else ""
            status_str = f", Trạng thái: {bed.status}" if getattr(bed, 'status', None) else ""
            title = "🌱 Cập nhật luống canh tác"
            message = f"Đã cập nhật thông tin luống '{bed.name}'{code_str}{status_str}{loc_str}."
            severity = "info"
        elif action == "delete":
            code_str = f" (Mã: {bed_code})" if bed_code else ""
            title = "🌱 Xóa luống canh tác"
            message = f"Đã xóa luống '{bed_name}'{code_str}{loc_str}."
            severity = "warning"
        else:
            return None

        return send_system_notification(
            title=title,
            message=message,
            notif_type="greenhouse",
            severity=severity,
            reference_id=bed_id,
            reference_type="Bed",
            bed_id=bed if action != "delete" else None,
            greenhouse_id=gh if (gh and action != "delete") else None,
            user_id=user_id
        )
    except Exception as e:
        logger.error(f"[notify_bed_change] Lỗi gửi thông báo: {e}")
        return None
