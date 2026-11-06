import re
import datetime
import zoneinfo
import logging
from apscheduler.schedulers.background import BackgroundScheduler
from apps.cultivation.models import CareTask
from apps.notifications.models import Notification
from common.realtime import broadcast
from common.serializers import mongo_to_dict

logger = logging.getLogger(__name__)
scheduler = None

def get_current_vietnam_time():
    """Lấy giờ phút hiện tại theo múi giờ Việt Nam (Asia/Ho_Chi_Minh), sinh các biến thể 24h và 12h"""
    try:
        tz = zoneinfo.ZoneInfo("Asia/Ho_Chi_Minh")
        now = datetime.datetime.now(tz)
    except Exception:
        # Fallback UTC+7 nếu hệ thống thiếu tzdata
        tz = datetime.timezone(datetime.timedelta(hours=7))
        now = datetime.datetime.now(tz)

    h24 = now.strftime("%H:%M")
    h12 = now.hour % 12 or 12
    h12_pad = f"{h12:02d}:{now.minute:02d}"
    h12_raw = f"{h12}:{now.minute:02d}"
    # Tập hợp các biểu diễn của phút hiện tại: vd {"17:58", "05:58", "5:58"}
    current_variants = {h24, f"{now.hour}:{now.minute:02d}", h12_pad, h12_raw}
    return now, h24, current_variants

def check_due_care_tasks():
    """
    Quét các nhiệm vụ chăm sóc đã đến giờ thực hiện
    Hỗ trợ linh hoạt cả định dạng 24h (17:58) lẫn 12h (05:58 / 5:58)
    """
    try:
        now, time_str, current_variants = get_current_vietnam_time()
        now_utc = datetime.datetime.utcnow()

        scheduled_tasks = CareTask.objects(status='scheduled')

        for task in scheduled_tasks:
            times = task.scheduledTimes or []
            matches_time = False

            # Khớp giờ: kiểm tra đối chiếu cả 24h và 12h
            for tm in times:
                tm_clean = str(tm).strip()
                if tm_clean in current_variants:
                    matches_time = True
                    break
                m = re.search(r'(\d{1,2}):(\d{1,2})', tm_clean)
                if m:
                    th = int(m.group(1))
                    tm_min = int(m.group(2))
                    if tm_min == now.minute:
                        # Khớp nếu đúng giờ hoặc chênh 12h (ví dụ task ghi 05:58 vẫn kích hoạt vào 17:58 chiều)
                        if th == now.hour or (th + 12 == now.hour) or (th - 12 == now.hour):
                            matches_time = True
                            break

            # Tránh kích hoạt lặp lại trong vòng 55 giây
            last_reminded = task.lastRemindedAt
            is_already_reminded = False
            if last_reminded:
                diff_seconds = (now_utc - last_reminded).total_seconds()
                if diff_seconds < 55:
                    is_already_reminded = True

            if matches_time and not is_already_reminded:
                bed_name = task.bed.name if task.bed else "Khu vực luống"
                gh_name = task.greenhouse.name if task.greenhouse else "Nhà kính"
                amount_str = f" (Định lượng: {task.amount} {task.unit})" if task.amount else ""
                notes_str = f". Ghi chú: {task.notes}" if task.notes else ""
                logger.info(f"⏰ [CareScheduler] ĐẾN GIỜ NHẮC NHỞ ({time_str}): {task.title} - Luống: {bed_name}")

                # 1. Tạo thông báo CSDL đầy đủ metadata
                notif = Notification(
                    title=f"⏰ [ĐẾN GIỜ THỰC HIỆN] {task.title}",
                    message=f"🔔 Đã đến giờ ({time_str})! Vui lòng thực hiện {task.title}{amount_str} tại {gh_name} - {bed_name}{notes_str}.",
                    type="care",
                    severity="warning",
                    greenhouseId=task.greenhouse if task.greenhouse else None,
                    bedId=task.bed if task.bed else None,
                    referenceId=str(task.id),
                    referenceType="CareTask",
                    taskType=task.taskType
                )
                notif.save()

                # 2. Phát sự kiện Real-time Socket.IO khớp 100% cấu trúc của Frontend
                notif_dict = mongo_to_dict(notif)
                broadcast("new_notification", notif_dict)
                broadcast("care_task_alarm", {
                    "task": {
                        "id": str(task.id),
                        "title": task.title,
                        "taskType": task.taskType,
                        "amount": task.amount,
                        "unit": task.unit,
                        "greenhouseName": gh_name,
                        "bedName": bed_name,
                    },
                    "dueTime": time_str,
                    "notification": notif_dict,
                })

                # 3. Ghi nhận thời điểm nhắc nhở & cập nhật trạng thái nếu tác vụ 1 lần
                task.lastRemindedAt = now_utc
                if task.isRecurring is False:
                    task.status = 'completed'
                task.save()

                # 4. Phát sự kiện cập nhật trạng thái canh tác cho bảng dữ liệu realtime
                task_dict = mongo_to_dict(task)
                broadcast("care_task_updated", task_dict)
                broadcast("data_updated", {"type": "care_task", "action": "updated", "data": task_dict})

    except Exception as e:
        logger.error(f"❌ [CareScheduler] Lỗi trong quá trình quét lịch hẹn: {e}", exc_info=True)

def start_care_scheduler():
    """Khởi động bộ lập lịch chạy ngầm mỗi 10 giây"""
    global scheduler
    if scheduler is not None and scheduler.running:
        return

    scheduler = BackgroundScheduler()
    scheduler.add_job(check_due_care_tasks, 'interval', seconds=10, id='greenhouse_care_scheduler', replace_existing=True)
    scheduler.start()
    logger.info("⏰ [CareScheduler] Đã kích hoạt bộ quét lịch hẹn canh tác mỗi 10 giây")
