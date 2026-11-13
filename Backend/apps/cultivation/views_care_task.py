import datetime
import io
from bson import ObjectId
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response
from rest_framework import status
from django.http import HttpResponse

from common.permissions import IsAuthenticatedMongoUser, get_user_assigned_greenhouse_id
from common.exceptions import ApiError
from common.serializers import mongo_to_dict
from common.realtime import broadcast
from common.notifications import send_system_notification
from common.enums import CareTaskType, CareTaskStatus, CareTaskShift, UserRole, CropCycleStatus
from apps.cultivation.models import CareTask, CropCycle
from apps.greenhouses.models import Greenhouse, Bed
from apps.users.models import User
from apps.notifications.models import Notification

CARE_TASK_TYPE_MAP = {
    'tuoi_nuoc': CareTaskType.TUOI_NUOC.value,
    'watering': CareTaskType.TUOI_NUOC.value,
    'water': CareTaskType.TUOI_NUOC.value,
    'bon_phan': CareTaskType.BON_PHAN.value,
    'fertilizing': CareTaskType.BON_PHAN.value,
    'fertilize': CareTaskType.BON_PHAN.value,
    'fertilizer': CareTaskType.BON_PHAN.value,
    'phun_thuoc': CareTaskType.PHUN_THUOC.value,
    'pest_control': CareTaskType.PHUN_THUOC.value,
    'pesticide': CareTaskType.PHUN_THUOC.value,
    'spray': CareTaskType.PHUN_THUOC.value,
    'tia_canh': CareTaskType.TIA_CANH.value,
    'pruning': CareTaskType.TIA_CANH.value,
    'lam_gian': CareTaskType.LAM_GIAN.value,
    'trellising': CareTaskType.LAM_GIAN.value,
    've_sinh': CareTaskType.VE_SINH.value,
    'cleaning': CareTaskType.VE_SINH.value,
    'kiem_tra': CareTaskType.KIEM_TRA.value,
    'inspection': CareTaskType.KIEM_TRA.value,
    'khac': CareTaskType.KHAC.value,
    'other': CareTaskType.KHAC.value,
}

def normalize_task_type(val):
    if not val:
        return CareTaskType.TUOI_NUOC.value
    clean = str(val).strip().lower()
    return CARE_TASK_TYPE_MAP.get(clean, clean if clean in CareTaskType.values else CareTaskType.KHAC.value)


def get_vietnam_today():
    """Lấy ngày hiện tại theo múi giờ Việt Nam (UTC+7)"""
    vn_tz = datetime.timezone(datetime.timedelta(hours=7))
    return datetime.datetime.now(vn_tz).date()

def parse_task_date(task):
    """Trích xuất ngày thực hiện của công việc dưới dạng datetime.date"""
    if getattr(task, 'taskDate', None):
        try:
            return datetime.datetime.strptime(str(task.taskDate).strip()[:10], "%Y-%m-%d").date()
        except Exception:
            pass
    if getattr(task, 'performedAt', None):
        return task.performedAt.date()
    if getattr(task, 'createdAt', None):
        return task.createdAt.date()
    return None

def is_task_overdue(task, today_date=None):
    """
    TC-CARE-014 & TC-CARE-032:
    Kiểm tra công việc có bị Quá hạn hay không:
    - Trạng thái thuộc nhóm chưa xong: pending, scheduled, in_progress
    - Ngày thực hiện đã qua so với ngày hiện tại
    - Không thuộc completed, cancelled, delayed, skipped
    """
    st = str(getattr(task, 'status', '')).lower()
    if st in [CareTaskStatus.COMPLETED.value, CareTaskStatus.CANCELLED.value, CareTaskStatus.DELAYED.value, CareTaskStatus.SKIPPED.value]:
        return False, 0

    if today_date is None:
        today_date = get_vietnam_today()

    t_date = parse_task_date(task)
    if not t_date:
        return False, 0

    if t_date < today_date:
        diff_days = (today_date - t_date).days
        return True, max(1, diff_days)

    return False, 0

def check_cycle_blockchain_locked(cycle):
    """
    TC-CARE-017 & TC-CARE-034:
    Kiểm tra hồ sơ canh tác đã bị Khóa sổ Blockchain:
    - Điều kiện 1: Vụ mùa ở trạng thái COMPLETED
    - Điều kiện 2: Đã xuất bản mã truy xuất nguồn gốc Blockchain
    """
    if not cycle:
        return False

    c_status = getattr(cycle, 'status', '')
    if c_status != CropCycleStatus.COMPLETED.value:
        return False

    if getattr(cycle, 'isLocked', False) or getattr(cycle, 'blockchainPublished', False):
        return True

    try:
        from apps.products.models import Product
        cycle_id = getattr(cycle, 'id', cycle)
        prod = Product.objects(cropCycle=cycle_id).first()
        if prod and isinstance(prod.blockchain, dict):
            tx_hash = prod.blockchain.get('txHash')
            b_status = prod.blockchain.get('status')
            if tx_hash or b_status in ['confirmed', 'verified']:
                return True
    except Exception:
        pass

    return False

def check_user_can_work_in_greenhouse(user_obj, target_greenhouse_id):
    """
    TC-CARE-016 & TC-CARE-023:
    Kiểm tra nhân viên có thuộc phạm vi phụ trách của nhà kính hay không.
    - Admin / Manager: Toàn quyền trên mọi nhà kính
    - Staff: Phải có user.greenhouse trùng với target_greenhouse_id hoặc là operator của nhà kính đó
    """
    if not user_obj:
        return False
    user_role = getattr(user_obj, 'role', '')
    if user_role in [UserRole.ADMIN.value, UserRole.MANAGER.value]:
        return True

    gh = getattr(user_obj, 'greenhouse', None) or getattr(user_obj, 'assignedGreenhouse', None)
    if gh:
        gh_id = getattr(gh, 'id', gh)
        if str(gh_id) == str(target_greenhouse_id):
            return True

    # Kiểm tra nếu user là operator của nhà kính
    try:
        gh_doc = Greenhouse.objects(id=ObjectId(str(target_greenhouse_id))).first()
        if gh_doc and getattr(gh_doc, 'operator', None):
            op_id = getattr(gh_doc.operator, 'id', gh_doc.operator)
            if str(op_id) == str(user_obj.id):
                return True
    except Exception:
        pass

    return False


def serialize_care_task(t, today_date=None):
    """Chuyển đổi CareTask sang JSON dict kèm các trường tính toán thời gian thực"""
    if today_date is None:
        today_date = get_vietnam_today()

    data = mongo_to_dict(t)
    overdue, days = is_task_overdue(t, today_date)
    data['isOverdue'] = overdue
    data['overdueDays'] = days

    # Ngày thực hiện chuẩn hóa YYYY-MM-DD
    t_date = parse_task_date(t)
    data['taskDate'] = t_date.strftime("%Y-%m-%d") if t_date else ""

    # Ca làm việc
    data['shift'] = getattr(t, 'shift', None) or "morning"

    # Kiểm tra khóa sổ Blockchain
    data['isLocked'] = check_cycle_blockchain_locked(getattr(t, 'cropCycle', None))

    return data


@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticatedMongoUser])
def care_task_list(request):
    if request.method == 'GET':
        assigned_gh = get_user_assigned_greenhouse_id(request.user)
        if assigned_gh is False:
            return Response({"success": True, "data": [], "totalCount": 0})

        query = request.GET
        filter_dict = {}

        # Lọc theo luống
        if query.get('bed'):
            try:
                filter_dict['bed'] = ObjectId(query.get('bed'))
            except Exception:
                pass

        # Lọc theo vụ mùa
        if query.get('cropCycle'):
            try:
                filter_dict['cropCycle'] = ObjectId(query.get('cropCycle'))
            except Exception:
                pass

        # Lọc theo loại hoạt động
        if query.get('taskType'):
            filter_dict['taskType'] = query.get('taskType')

        # Lọc theo ca làm việc (TC-CARE-013, TC-CARE-030)
        if query.get('shift') and query.get('shift') != 'all':
            filter_dict['shift'] = query.get('shift')

        # Lọc "Công việc của tôi"
        if query.get('myTasks') == 'true' or query.get('assignedToMe') == 'true':
            filter_dict['assignedTo'] = request.user.id
        elif query.get('assignedTo'):
            try:
                filter_dict['assignedTo'] = ObjectId(query.get('assignedTo'))
            except Exception:
                pass

        # Lọc theo ngày cụ thể (YYYY-MM-DD)
        if query.get('taskDate'):
            filter_dict['taskDate'] = query.get('taskDate').strip()

        # Phân quyền truy cập theo nhà kính
        if assigned_gh:
            from mongoengine.queryset.visitor import Q
            gh_query = Q(greenhouse=ObjectId(assigned_gh)) | Q(assignedTo=request.user.id)
            if query.get('greenhouse'):
                gh_query = Q(greenhouse=ObjectId(query.get('greenhouse')))
            qs = CareTask.objects(gh_query, **filter_dict)
        elif query.get('greenhouse'):
            filter_dict['greenhouse'] = ObjectId(query.get('greenhouse'))
            qs = CareTask.objects(**filter_dict)
        else:
            qs = CareTask.objects(**filter_dict)

        # TC-CYC-030: Lọc theo activeOnly
        if query.get('activeOnly') == 'true':
            active_cycles = CropCycle.objects(status__in=[CropCycleStatus.ACTIVE.value, CropCycleStatus.HARVESTING.value]).only('id')
            active_cycle_ids = [c.id for c in active_cycles]
            qs = qs.filter(cropCycle__in=active_cycle_ids)

        today_vn = get_vietnam_today()
        status_filter = query.get('status', 'all').lower()
        page = max(1, int(query.get('page', 1)))
        limit = max(1, min(100, int(query.get('limit', 20))))
        offset = (page - 1) * limit

        # Tối ưu hóa truy vấn: Nếu lọc các trạng thái tĩnh, đẩy xuống MongoDB lọc trực tiếp
        if status_filter in ['completed', 'cancelled', 'delayed']:
            qs = qs.filter(status=status_filter)
            total_count = qs.count()
            paginated = list(qs.order_by('-createdAt').skip(offset).limit(limit))
            data = [serialize_care_task(t, today_vn) for t in paginated]
        elif status_filter == 'all':
            total_count = qs.count()
            paginated = list(qs.order_by('-createdAt').skip(offset).limit(limit))
            data = [serialize_care_task(t, today_vn) for t in paginated]
        else:
            # Chỉ nạp các công việc đang mở (chưa completed/cancelled) để tính toán quá hạn nhanh
            active_qs = qs.filter(status__nin=['completed', 'cancelled']).order_by('-createdAt')[:300]
            filtered_tasks = []
            for t in active_qs:
                overdue, _ = is_task_overdue(t, today_vn)
                st = str(t.status or '').lower()
                if status_filter == 'overdue' and overdue:
                    filtered_tasks.append(t)
                elif status_filter in ['pending', 'scheduled'] and st in ['pending', 'scheduled'] and not overdue:
                    filtered_tasks.append(t)
                elif status_filter == 'in_progress' and st == 'in_progress' and not overdue:
                    filtered_tasks.append(t)
                elif st == status_filter:
                    filtered_tasks.append(t)

            total_count = len(filtered_tasks)
            paginated = filtered_tasks[offset:offset + limit]
            data = [serialize_care_task(t, today_vn) for t in paginated]

        total_pages = max(1, (total_count + limit - 1) // limit) if limit > 0 else 1
        return Response({
            "success": True,
            "data": data,
            "totalCount": total_count,
            "total": total_count,
            "totalPages": total_pages,
            "page": page,
            "limit": limit
        })

    # POST: Ghi nhận hoặc đặt lịch công việc chăm sóc
    if getattr(request.user, 'role', '') not in [UserRole.ADMIN.value, UserRole.MANAGER.value, UserRole.STAFF.value]:
        raise ApiError(403, "Bạn không có quyền tạo hoặc phân công công việc chăm sóc. Yêu cầu quyền Kỹ thuật viên (Staff) trở lên.")

    data = request.data
    today_vn_str = get_vietnam_today().strftime("%Y-%m-%d")

    # 1. Validation ngày thực hiện (TC-CARE-004)
    task_date = str(data.get('taskDate') or data.get('task_date') or today_vn_str).strip()[:10]
    if not task_date:
        raise ApiError(400, "Vui lòng chọn ngày thực hiện công việc chăm sóc.")

    # 2. Ca làm việc (TC-CARE-013, TC-CARE-030)
    shift = data.get('shift', CareTaskShift.MORNING.value)
    if shift not in [CareTaskShift.MORNING.value, CareTaskShift.AFTERNOON.value]:
        shift = CareTaskShift.MORNING.value
    shift_label = "Ca sáng (07:00 - 11:30)" if shift == CareTaskShift.MORNING.value else "Ca chiều (13:30 - 17:30)"

    # 3. Validation luống canh tác
    beds_input = data.get('beds')
    bed_id_single = data.get('bed')
    bed_ids = beds_input if isinstance(beds_input, list) and len(beds_input) > 0 else ([bed_id_single] if bed_id_single else [])

    seen_beds = set()
    unique_bed_ids = []
    for bid in bed_ids:
        b_str = str(bid).strip()
        if b_str and b_str not in seen_beds:
            seen_beds.add(b_str)
            unique_bed_ids.append(b_str)

    if not unique_bed_ids:
        raise ApiError(400, "Vui lòng chọn ít nhất một luống canh tác thực hiện.")

    target_beds = []
    for bid in unique_bed_ids:
        try:
            b_obj = Bed.objects(id=ObjectId(bid)).first()
            if b_obj:
                target_beds.append(b_obj)
        except Exception:
            pass

    if not target_beds:
        raise ApiError(404, "Không tìm thấy luống canh tác hợp lệ nào từ danh sách đã chọn.")

    # 4. Kiểm tra vụ mùa & Khóa sổ Blockchain (TC-CARE-017, TC-CARE-034)
    cycle = None
    if data.get('cropCycle') and str(data.get('cropCycle')) not in ('', 'null', 'None'):
        try:
            cycle = CropCycle.objects(id=ObjectId(data.get('cropCycle'))).first()
            if cycle:
                if check_cycle_blockchain_locked(cycle):
                    raise ApiError(403, "Hồ sơ canh tác này đã được khóa sổ và ghi nhận lên Blockchain. Không thể chỉnh sửa dữ liệu lịch sử.")

                if cycle.status == CropCycleStatus.PLANNED.value and data.get('status') == CareTaskStatus.COMPLETED.value:
                    raise ApiError(400, f'Vụ mùa "{cycle.name}" đang ở trạng thái Kế hoạch (PLANNED) chưa gieo trồng thực tế, không thể ghi nhận hoàn thành chăm sóc cây.')
        except ApiError:
            raise
        except Exception:
            pass

    # 5. Phân công nhân sự & Kiểm tra phạm vi nhà kính (TC-CARE-016, TC-CARE-023)
    assigned_to_id = data.get('assignedTo')
    assigned_user = None
    if assigned_to_id and ObjectId.is_valid(str(assigned_to_id)):
        assigned_user = User.objects(id=ObjectId(str(assigned_to_id))).first()
        if not assigned_user:
            raise ApiError(404, "Không tìm thấy tài khoản nhân viên được phân công.")

        if getattr(assigned_user, 'isActive', True) is False or getattr(assigned_user, 'status', 'active') == 'inactive':
            raise ApiError(400, f"Tài khoản nhân viên '{assigned_user.name}' đã bị vô hiệu hóa, không thể phân công việc.")

        # Kiểm tra nhân viên có thuộc nhà kính chứa các luống đã chọn không
        first_gh_id = target_beds[0].cage.greenhouse.id if (target_beds[0].cage and target_beds[0].cage.greenhouse) else None
        if first_gh_id and not check_user_can_work_in_greenhouse(assigned_user, first_gh_id):
            raise ApiError(400, "Nhân viên được chọn không thuộc phạm vi phụ trách của nhà kính này.")

    # 6. Xử lý danh sách hoạt động (TC-CARE-002, TC-CARE-003, TC-CARE-004)
    activities_input = data.get('activities') or data.get('tasks')
    if isinstance(activities_input, list):
        if len(activities_input) == 0:
            raise ApiError(400, "Ca chăm sóc bắt buộc phải có ít nhất một hoạt động. Không thể để trống.")
        clean_activities = []
        for act in activities_input:
            raw_tt = act.get('taskType') or act.get('type') or CareTaskType.TUOI_NUOC.value
            tt = normalize_task_type(raw_tt)
            clean_activities.append({
                'taskType': tt,
                'title': act.get('title') or f"Công việc {tt}",
                'amount': float(act.get('amount', 0)) if act.get('amount') is not None else 0,
                'unit': act.get('unit', 'lần'),
                'notes': act.get('notes', '')
            })
    else:
        # Ca đơn lẻ
        raw_tt = data.get('taskType') or data.get('type') or CareTaskType.TUOI_NUOC.value
        tt = normalize_task_type(raw_tt)
        clean_activities = [{
            'taskType': tt,
            'title': data.get('title') or "Chăm sóc luống",
            'amount': float(data.get('amount', 0)) if data.get('amount') is not None else 0,
            'unit': data.get('unit', 'lần'),
            'notes': data.get('notes', '')
        }]

    performed_by_default = assigned_user.name if assigned_user else data.get('performedBy', 'Kỹ thuật viên chăm sóc')
    task_status_default = data.get('status') or (CareTaskStatus.COMPLETED.value if task_date == today_vn_str and not assigned_to_id else CareTaskStatus.SCHEDULED.value)

    # 7. Xử lý Lịch định kỳ (TC-CARE-005)
    is_recurring = bool(data.get('isRecurring', False))
    frequency = data.get('frequency', 'daily')  # 'daily' | 'every_2_days' | 'weekly'
    recurring_days = int(data.get('recurringDays', 1)) if is_recurring else 1

    interval_days = 1
    if frequency == 'every_2_days':
        interval_days = 2
    elif frequency == 'weekly':
        interval_days = 7

    start_d = datetime.datetime.strptime(task_date, "%Y-%m-%d").date()
    date_schedule_list = []
    curr_d = start_d
    for _ in range(max(1, recurring_days)):
        date_schedule_list.append(curr_d.strftime("%Y-%m-%d"))
        curr_d += datetime.timedelta(days=interval_days)

    created_tasks = []
    assigned_gh = get_user_assigned_greenhouse_id(request.user)

    for scheduled_date_str in date_schedule_list:
        for bed in target_beds:
            gh = None
            if bed.cage and bed.cage.greenhouse:
                gh = bed.cage.greenhouse
            elif data.get('greenhouse'):
                try:
                    gh = Greenhouse.objects(id=ObjectId(data.get('greenhouse'))).first()
                except Exception:
                    pass

            if assigned_gh is not None:
                gh_id = getattr(gh, 'id', gh) if gh else None
                if assigned_gh is False or str(assigned_gh) != str(gh_id):
                    raise ApiError(403, f"Bạn không có quyền thực hiện chăm sóc cho luống {bed.name} thuộc nhà kính khác.")

            # Kiểm tra chống trùng lịch cùng luống, cùng ngày và cùng ca
            existing_task = CareTask.objects(
                bed=bed,
                taskDate=scheduled_date_str,
                shift=shift,
                status__in=[CareTaskStatus.SCHEDULED.value, CareTaskStatus.PENDING.value, CareTaskStatus.IN_PROGRESS.value]
            ).first()

            if existing_task and not is_recurring:
                # Nếu đã có lịch chờ cho ca này, bỏ qua để không nhân bản
                continue

            main_activity = clean_activities[0]
            summary_title = data.get('title') or (", ".join([a['title'] for a in clean_activities]) if len(clean_activities) > 1 else main_activity['title'])

            new_task = CareTask(
                cropCycle=cycle,
                bed=bed,
                greenhouse=gh,
                assignedTo=assigned_user,
                taskDate=scheduled_date_str,
                shift=shift,
                taskType=main_activity['taskType'],
                title=summary_title,
                amount=main_activity['amount'],
                unit=main_activity['unit'],
                activities=clean_activities,
                performedBy=performed_by_default,
                status=task_status_default,
                notes=data.get('notes', ''),
                isRecurring=is_recurring,
                proofImages=data.get('proofImages', [])
            )
            if data.get('materials') or data.get('materials_used'):
                new_task.materials = data.get('materials') or data.get('materials_used')
            if data.get('performedAt'):
                try:
                    p_val = data['performedAt']
                    new_task.performedAt = datetime.datetime.fromisoformat(str(p_val).replace('Z', '+00:00')).replace(tzinfo=None)
                except Exception:
                    pass

            now_utc = datetime.datetime.utcnow()
            if task_status_default == CareTaskStatus.COMPLETED.value:
                new_task.completedAt = now_utc
                new_task.actualEndTime = now_utc
                new_task.completedBy = request.user.id

            new_task.statusHistory.append({
                "status": task_status_default,
                "changedAt": now_utc.strftime("%Y-%m-%dT%H:%M:%SZ"),
                "changedBy": str(request.user.id),
                "changedByName": getattr(request.user, 'name', 'Quản lý'),
                "changedByRole": getattr(request.user, 'role', ''),
                "note": "Khởi tạo ca chăm sóc"
            })

            new_task.save()
            serialized_t = serialize_care_task(new_task)
            broadcast("care_task_created", serialized_t)
            created_tasks.append(serialized_t)

    # 8. TC-CARE-001 & TC-CARE-021: Gửi thông báo CHỈ cho đúng người được phân công
    if assigned_user and created_tasks:
        creator_name = getattr(request.user, 'name', 'Quản lý')
        bed_names_str = ", ".join([b.name for b in target_beds])
        gh_name = target_beds[0].cage.greenhouse.name if (target_beds[0].cage and target_beds[0].cage.greenhouse) else "Nhà kính"
        crop_info = f"Vụ {cycle.name}" if cycle else "Cây trồng luống"
        activities_desc = ", ".join([a['title'] for a in clean_activities])

        send_system_notification(
            title="📋 Phân công ca chăm sóc mới",
            message=f"{creator_name} đã phân công bạn phụ trách {shift_label} ngày {task_date} tại {gh_name} (luống: {bed_names_str}, {crop_info}). Hoạt động: {activities_desc}.",
            notif_type="care",
            severity="warning" if task_status_default != CareTaskStatus.COMPLETED.value else "info",
            user_id=assigned_user.id,
            reference_id=str(created_tasks[0]['_id']),
            reference_type="CareTask",
            greenhouse_id=target_beds[0].cage.greenhouse.id if (target_beds[0].cage and target_beds[0].cage.greenhouse) else None,
            bed_id=target_beds[0].id
        )

    return Response({
        "success": True,
        "message": f"Đã lưu thành công {len(created_tasks)} ca chăm sóc trên {len(target_beds)} luống.",
        "data": created_tasks if len(created_tasks) > 1 else (created_tasks[0] if created_tasks else None)
    }, status=status.HTTP_201_CREATED)


@api_view(['GET', 'PUT', 'PATCH', 'DELETE'])
@permission_classes([IsAuthenticatedMongoUser])
def care_task_detail(request, id):
    try:
        task = CareTask.objects(id=ObjectId(id)).first()
    except Exception:
        raise ApiError(400, "ID công việc chăm sóc không hợp lệ.")

    if not task:
        raise ApiError(404, "Không tìm thấy hoạt động chăm sóc.")

    # Kiểm tra phân quyền truy cập nhà kính
    assigned_gh = get_user_assigned_greenhouse_id(request.user)
    if assigned_gh is not None:
        task_gh = getattr(task, 'greenhouse', None)
        task_gh_id = getattr(task_gh, 'id', task_gh) if task_gh else None
        is_assigned_to_me = getattr(task, 'assignedTo', None) and str(task.assignedTo.id) == str(request.user.id)
        if not is_assigned_to_me and (assigned_gh is False or str(assigned_gh) != str(task_gh_id)):
            raise ApiError(403, "Bạn không có quyền truy cập hoạt động chăm sóc của nhà kính này.")

    if request.method == 'GET':
        return Response({
            "success": True,
            "data": serialize_care_task(task)
        })

    # TC-CARE-017 & TC-CARE-034: Kiểm tra khóa sổ Blockchain
    if check_cycle_blockchain_locked(task.cropCycle):
        raise ApiError(403, "Hồ sơ canh tác này đã được khóa sổ và ghi nhận lên Blockchain. Không thể chỉnh sửa dữ liệu lịch sử.")

    # PUT / PATCH: Cập nhật công việc chăm sóc
    if request.method in ('PUT', 'PATCH'):
        data = request.data
        action = data.get('action', '')
        now = datetime.datetime.utcnow()
        now_iso = now.strftime("%Y-%m-%dT%H:%M:%SZ")
        user_role = getattr(request.user, 'role', '')

        # TC-CARE-027: Nhân viên được phân công không được tự ý đổi người phụ trách trực tiếp
        if user_role == UserRole.STAFF.value and 'assignedTo' in data and str(data['assignedTo']) != str(request.user.id):
            raise ApiError(403, "Nhân viên không có quyền tự ý chuyển giao người phụ trách. Vui lòng liên hệ Quản lý.")

        # Xử lý các Hành động (Actions) nghiệp vụ chuẩn:
        # A. Bắt đầu thực hiện
        if action == 'start' or data.get('status') == CareTaskStatus.IN_PROGRESS.value:
            task.status = CareTaskStatus.IN_PROGRESS.value
            task.actualStartTime = now
            task.statusHistory.append({
                "status": CareTaskStatus.IN_PROGRESS.value,
                "changedAt": now_iso,
                "changedBy": str(request.user.id),
                "changedByName": getattr(request.user, 'name', 'Kỹ thuật viên'),
                "changedByRole": user_role,
                "note": data.get('note') or "Bắt đầu triển khai ca chăm sóc"
            })

        # B. Đánh dấu hoàn thành (TC-CARE-012, TC-CARE-024)
        elif action == 'complete' or data.get('status') == CareTaskStatus.COMPLETED.value:
            task.status = CareTaskStatus.COMPLETED.value
            task.completedAt = now
            task.actualEndTime = now
            task.completedBy = request.user.id
            task.performedBy = getattr(request.user, 'name', task.performedBy)

            # Tải ảnh minh chứng từ điện thoại
            proof_imgs = data.get('proofImages') or ([data.get('proofImage')] if data.get('proofImage') else [])
            if proof_imgs:
                current_imgs = list(task.proofImages or [])
                for img_url in proof_imgs:
                    if img_url and img_url not in current_imgs:
                        current_imgs.append(img_url)
                task.proofImages = current_imgs

            task.statusHistory.append({
                "status": CareTaskStatus.COMPLETED.value,
                "changedAt": now_iso,
                "changedBy": str(request.user.id),
                "changedByName": getattr(request.user, 'name', 'Kỹ thuật viên'),
                "changedByRole": user_role,
                "note": data.get('notes') or data.get('note') or "Hoàn thành ca chăm sóc theo tiêu chuẩn"
            })

        # C. Hoãn công việc (TC-CARE-008, TC-CARE-025, TC-CARE-026)
        elif action == 'delay' or data.get('status') == CareTaskStatus.DELAYED.value:
            reason = str(data.get('delayReason') or data.get('reason') or data.get('note') or '').strip()
            if not reason:
                raise ApiError(400, "Vui lòng nhập lý do hoãn công việc (Bắt buộc giải trình VietGAP).")

            task.status = CareTaskStatus.DELAYED.value
            task.delayedAt = now
            task.delayReason = reason
            task.statusHistory.append({
                "status": CareTaskStatus.DELAYED.value,
                "changedAt": now_iso,
                "changedBy": str(request.user.id),
                "changedByName": getattr(request.user, 'name', 'Kỹ thuật viên'),
                "changedByRole": user_role,
                "note": f"Hoãn công việc: {reason}"
            })

        # D. Chuyển giao công việc (TC-CARE-016, TC-CARE-022, TC-CARE-023)
        elif action == 'delegate' or data.get('targetUserId'):
            target_uid = data.get('targetUserId') or data.get('assignedTo')
            if not target_uid:
                raise ApiError(400, "Vui lòng chọn nhân viên tiếp nhận công việc chuyển giao.")

            target_user = User.objects(id=ObjectId(str(target_uid))).first()
            if not target_user:
                raise ApiError(404, "Không tìm thấy nhân viên được chuyển giao.")

            if getattr(target_user, 'isActive', True) is False or getattr(target_user, 'status', 'active') == 'inactive':
                raise ApiError(400, f"Nhân viên '{target_user.name}' đã ngừng làm việc.")

            # Kiểm tra nhân viên có thuộc nhà kính của công việc không
            gh_id = task.greenhouse.id if task.greenhouse else (task.bed.cage.greenhouse.id if task.bed and task.bed.cage else None)
            if gh_id and not check_user_can_work_in_greenhouse(target_user, gh_id):
                raise ApiError(400, "Nhân viên được chọn không thuộc phạm vi phụ trách của nhà kính này.")

            reason = str(data.get('reason') or data.get('note') or 'Điều phối nhân sự nhà kính').strip()
            old_user_name = task.assignedTo.name if task.assignedTo else "Chưa phân công"

            task.delegationHistory.append({
                "fromUserId": str(task.assignedTo.id) if task.assignedTo else None,
                "fromUserName": old_user_name,
                "toUserId": str(target_user.id),
                "toUserName": target_user.name,
                "transferredBy": str(request.user.id),
                "transferredByName": getattr(request.user, 'name', 'Quản lý'),
                "transferredAt": now_iso,
                "reason": reason
            })

            task.assignedTo = target_user
            task.delegatedAt = now
            task.delegatedBy = request.user.id

            task.statusHistory.append({
                "status": task.status,
                "changedAt": now_iso,
                "changedBy": str(request.user.id),
                "changedByName": getattr(request.user, 'name', 'Quản lý'),
                "changedByRole": user_role,
                "note": f"Chuyển giao từ {old_user_name} sang {target_user.name}. Lý do: {reason}"
            })

            # Gửi thông báo CHỈ cho người mới được giao việc (Staff B)
            send_system_notification(
                title="🔄 Chuyển giao công việc chăm sóc",
                message=f"{request.user.name} đã chuyển giao ca chăm sóc [{task.title}] tại {task.greenhouse.name if task.greenhouse else 'Nhà kính'} cho bạn. Lý do: {reason}",
                notif_type="care",
                severity="info",
                user_id=target_user.id,
                reference_id=str(task.id),
                reference_type="CareTask",
                greenhouse_id=task.greenhouse.id if task.greenhouse else None,
                bed_id=task.bed.id if task.bed else None
            )

        # E. Cập nhật thông tin chung khác
        if 'title' in data:
            task.title = data['title']
        if 'notes' in data:
            task.notes = data['notes']
        if 'amount' in data and data['amount'] is not None:
            task.amount = float(data['amount'])
        if 'unit' in data:
            task.unit = data['unit']
        if 'taskDate' in data:
            task.taskDate = str(data['taskDate'])[:10]
        if 'shift' in data:
            task.shift = data['shift']
        if 'activities' in data and isinstance(data['activities'], list):
            task.activities = data['activities']
        if 'proofImages' in data and isinstance(data['proofImages'], list):
            task.proofImages = data['proofImages']

        task.save()
        serialized = serialize_care_task(task)
        broadcast("care_task_updated", serialized)

        return Response({
            "success": True,
            "message": "Cập nhật hoạt động chăm sóc thành công",
            "data": serialized
        })

    # DELETE: Xóa hoạt động chăm sóc
    if request.method == 'DELETE':
        user_role = getattr(request.user, 'role', '')

        # TC-CARE-027: Nhân viên không được phép xóa công việc được phân công
        if user_role == UserRole.STAFF.value:
            raise ApiError(403, "Nhân viên không có quyền xóa công việc đã được phân công. Vui lòng liên hệ Quản lý.")

        # Không cho phép xóa tùy tiện công việc đã hoàn thành hoặc có lịch sử thực hiện
        if task.status == CareTaskStatus.COMPLETED.value:
            raise ApiError(400, "Không thể xóa công việc chăm sóc đã hoàn thành. Dữ liệu thuộc hồ sơ nhật ký canh tác VietGAP.")

        task_id_str = str(task.id)
        try:
            Notification.objects(referenceId=task_id_str).delete()
        except Exception:
            pass

        task.delete()
        broadcast("care_task_deleted", {"id": task_id_str})

        return Response({
            "success": True,
            "message": "Xóa hoạt động chăm sóc thành công"
        })


@api_view(['POST'])
@permission_classes([IsAuthenticatedMongoUser])
def delegate_care_task(request, id):
    """
    TC-CARE-016, TC-CARE-022, TC-CARE-023:
    Endpoint chuyên dụng cho thao tác chuyển giao công việc từ Staff A sang Staff B
    """
    try:
        task = CareTask.objects(id=ObjectId(id)).first()
    except Exception:
        raise ApiError(400, "ID công việc không hợp lệ.")
    if not task:
        raise ApiError(404, "Không tìm thấy công việc chăm sóc.")

    if check_cycle_blockchain_locked(task.cropCycle):
        raise ApiError(403, "Hồ sơ canh tác này đã được khóa sổ và ghi nhận lên Blockchain. Không thể chỉnh sửa dữ liệu lịch sử.")

    data = request.data
    target_uid = data.get('targetUserId') or data.get('assignedTo')
    if not target_uid:
        raise ApiError(400, "Vui lòng chọn nhân viên tiếp nhận công việc chuyển giao.")

    target_user = User.objects(id=ObjectId(str(target_uid))).first()
    if not target_user:
        raise ApiError(404, "Không tìm thấy nhân viên được chuyển giao.")

    if getattr(target_user, 'isActive', True) is False or getattr(target_user, 'status', 'active') == 'inactive':
        raise ApiError(400, f"Nhân viên '{target_user.name}' đã ngừng làm việc.")

    gh_id = task.greenhouse.id if task.greenhouse else (task.bed.cage.greenhouse.id if task.bed and task.bed.cage else None)
    if gh_id and not check_user_can_work_in_greenhouse(target_user, gh_id):
        raise ApiError(400, "Nhân viên được chọn không thuộc phạm vi phụ trách của nhà kính này.")

    reason = str(data.get('reason') or data.get('note') or 'Điều phối nhân sự').strip()
    old_user_name = task.assignedTo.name if task.assignedTo else "Chưa phân công"
    now = datetime.datetime.utcnow()
    now_iso = now.strftime("%Y-%m-%dT%H:%M:%SZ")

    task.delegationHistory.append({
        "fromUserId": str(task.assignedTo.id) if task.assignedTo else None,
        "fromUserName": old_user_name,
        "toUserId": str(target_user.id),
        "toUserName": target_user.name,
        "transferredBy": str(request.user.id),
        "transferredByName": getattr(request.user, 'name', 'Quản lý'),
        "transferredAt": now_iso,
        "reason": reason
    })

    task.assignedTo = target_user
    task.delegatedAt = now
    task.delegatedBy = request.user.id

    task.statusHistory.append({
        "status": task.status,
        "changedAt": now_iso,
        "changedBy": str(request.user.id),
        "changedByName": getattr(request.user, 'name', 'Quản lý'),
        "changedByRole": getattr(request.user, 'role', ''),
        "note": f"Chuyển giao từ {old_user_name} sang {target_user.name}. Lý do: {reason}"
    })
    task.save()

    send_system_notification(
        title="🔄 Chuyển giao công việc chăm sóc",
        message=f"{request.user.name} đã chuyển giao ca chăm sóc [{task.title}] tại {task.greenhouse.name if task.greenhouse else 'Nhà kính'} cho bạn. Lý do: {reason}",
        notif_type="care",
        severity="info",
        user_id=target_user.id,
        reference_id=str(task.id),
        reference_type="CareTask",
        greenhouse_id=gh_id,
        bed_id=task.bed.id if task.bed else None
    )

    serialized = serialize_care_task(task)
    broadcast("care_task_updated", serialized)

    return Response({
        "success": True,
        "message": f"Đã chuyển giao công việc thành công sang nhân viên '{target_user.name}'.",
        "data": serialized
    })


@api_view(['POST'])
@permission_classes([IsAuthenticatedMongoUser])
def send_shift_reminders(request):
    """
    TC-CARE-015 & TC-CARE-031:
    Nhắc nhở công việc trước ca 30 phút cho đúng người được phân công
    - Ca sáng 07:00 -> nhắc lúc 06:30
    - Ca chiều 13:30 -> nhắc lúc 13:00
    """
    today_vn = get_vietnam_today()
    today_vn_str = today_vn.strftime("%Y-%m-%d")
    now_vn = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=7)))
    curr_hour = now_vn.hour
    curr_minute = now_vn.minute

    # Xác định ca cần nhắc theo khung giờ hiện tại
    target_shift = None
    if curr_hour == 6 or (curr_hour == 7 and curr_minute <= 15):
        target_shift = CareTaskShift.MORNING.value
    elif curr_hour == 13 or (curr_hour == 14 and curr_minute <= 15):
        target_shift = CareTaskShift.AFTERNOON.value

    # Nếu gửi thủ công hoặc chỉ định ca
    req_shift = request.data.get('shift')
    if req_shift in [CareTaskShift.MORNING.value, CareTaskShift.AFTERNOON.value]:
        target_shift = req_shift

    if not target_shift:
        target_shift = CareTaskShift.MORNING.value

    tasks_to_remind = CareTask.objects(
        taskDate=today_vn_str,
        shift=target_shift,
        status__in=[CareTaskStatus.SCHEDULED.value, CareTaskStatus.PENDING.value],
        lastRemindedAt=None,
        assignedTo__ne=None
    )

    sent_count = 0
    now_utc = datetime.datetime.utcnow()

    for t in tasks_to_remind:
        if not t.assignedTo:
            continue

        shift_title = "Ca sáng (07:00)" if t.shift == CareTaskShift.MORNING.value else "Ca chiều (13:30)"
        gh_name = t.greenhouse.name if t.greenhouse else "Nhà kính"
        bed_name = t.bed.name if t.bed else "Luống"

        send_system_notification(
            title=f"⏰ Nhắc nhở {shift_title} sắp bắt đầu",
            message=f"Ca làm việc của bạn [{t.title}] tại {gh_name} - {bed_name} sẽ bắt đầu sau 30 phút. Vui lòng chuẩn bị công cụ và vật tư.",
            notif_type="care",
            severity="warning",
            user_id=t.assignedTo.id,
            reference_id=str(t.id),
            reference_type="CareTask",
            greenhouse_id=t.greenhouse.id if t.greenhouse else None,
            bed_id=t.bed.id if t.bed else None
        )
        t.lastRemindedAt = now_utc
        t.save()
        sent_count += 1

    return Response({
        "success": True,
        "message": f"Đã gửi thành công {sent_count} thông báo nhắc việc trước ca.",
        "remindedCount": sent_count
    })


@api_view(['GET'])
@permission_classes([IsAuthenticatedMongoUser])
def export_care_excel(request):
    """
    TC-CARE-020 & TC-CARE-035:
    Xuất danh sách công việc chăm sóc ra file Excel (.xlsx) chuẩn VietGAP
    """
    import openpyxl
    from openpyxl.styles import Font, PatternFill, Alignment, Border, Side

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Nhat_Ky_Cham_Soc"

    # Tiêu đề
    ws.merge_cells('A1:L1')
    title_cell = ws['A1']
    title_cell.value = "HỆ THỐNG NHÀ KÍNH THÔNG MINH - SỔ NHẬT KÝ CHĂM SÓC CÂY TRỒNG VIETGAP"
    title_cell.font = Font(name="Calibri", size=14, bold=True, color="065F46")
    title_cell.alignment = Alignment(horizontal="center", vertical="center")

    headers = [
        "STT", "Ngày thực hiện", "Ca làm việc", "Nhà kính", "Luống canh tác",
        "Vụ mùa / Cây trồng", "Hoạt động chăm sóc", "Vật tư & Liều lượng",
        "Người phụ trách", "Người thực hiện", "Trạng thái", "Thời gian hoàn thành"
    ]
    ws.append([])
    ws.append(headers)

    header_fill = PatternFill(start_color="10B981", end_color="10B981", fill_type="solid")
    header_font = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
    thin_border = Border(
        left=Side(style='thin', color='CBD5E1'),
        right=Side(style='thin', color='CBD5E1'),
        top=Side(style='thin', color='CBD5E1'),
        bottom=Side(style='thin', color='CBD5E1')
    )

    for col_idx in range(1, len(headers) + 1):
        c = ws.cell(row=3, column=col_idx)
        c.fill = header_fill
        c.font = header_font
        c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)

    today_vn = get_vietnam_today()
    tasks = list(CareTask.objects().order_by('-createdAt').limit(500))

    for idx, t in enumerate(tasks, 1):
        t_date = parse_task_date(t)
        t_date_str = t_date.strftime("%d/%m/%Y") if t_date else "-"
        shift_str = "Ca sáng" if getattr(t, 'shift', '') == 'morning' else "Ca chiều"

        gh_str = t.greenhouse.name if t.greenhouse else "-"
        bed_str = t.bed.name if t.bed else "-"
        crop_str = t.cropCycle.name if t.cropCycle else "-"

        # Hoạt động & Vật tư
        acts = getattr(t, 'activities', None) or []
        if acts:
            act_names = "; ".join([a.get('title', '') for a in acts])
            doses = "; ".join([f"{a.get('amount', '')} {a.get('unit', '')}" for a in acts if a.get('amount')])
        else:
            act_names = t.title or t.taskType
            doses = f"{t.amount} {t.unit}" if t.amount else "-"

        assignee_str = t.assignedTo.name if t.assignedTo else "-"
        performer_str = t.performedBy or "-"

        overdue, _ = is_task_overdue(t, today_vn)
        st = t.status or ''
        if overdue:
            st_str = "Quá hạn"
        elif st == 'completed':
            st_str = "Đã hoàn thành"
        elif st == 'delayed':
            st_str = f"Đã hoãn ({t.delayReason})"
        elif st == 'in_progress':
            st_str = "Đang thực hiện"
        elif st == 'cancelled':
            st_str = "Đã hủy"
        else:
            st_str = "Chờ thực hiện"

        completed_str = t.completedAt.strftime("%H:%M %d/%m/%Y") if t.completedAt else "-"

        row = [
            idx, t_date_str, shift_str, gh_str, bed_str, crop_str,
            act_names, doses, assignee_str, performer_str, st_str, completed_str
        ]
        ws.append(row)

        curr_row = 3 + idx
        for col_idx in range(1, len(headers) + 1):
            cell = ws.cell(row=curr_row, column=col_idx)
            cell.border = thin_border
            cell.font = Font(name="Calibri", size=10)
            if col_idx in [1, 2, 3, 11, 12]:
                cell.alignment = Alignment(horizontal="center", vertical="center")

    # Tự động căn chỉnh độ rộng cột
    for col in ws.columns:
        max_len = 0
        col_letter = col[0].column_letter
        for cell in col:
            if cell.row >= 3 and cell.value:
                max_len = max(max_len, len(str(cell.value)))
        ws.column_dimensions[col_letter].width = max(max_len + 3, 12)

    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)

    filename = f"Nhat_Ky_Cham_Soc_{today_vn.strftime('%Y%m%d')}.xlsx"
    response = HttpResponse(
        buf.getvalue(),
        content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    )
    response['Content-Disposition'] = f'attachment; filename="{filename}"'
    return response
