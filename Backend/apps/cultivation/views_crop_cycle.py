import datetime
import time
import calendar
from bson import ObjectId
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework import status

from common.permissions import IsAuthenticatedMongoUser, get_user_assigned_greenhouse_id
from common.exceptions import ApiError
from common.serializers import mongo_to_dict
from common.realtime import broadcast
from common.notifications import send_system_notification
from common.enums import (
    CropCycleStatus, CropCycleStage, BedStatus, GrowthStatus, GrowthStage,
    BedAllocationStatus, NotificationType, NotificationSeverity, SeedBatchStatus
)
from apps.cultivation.models import CropCycle, Vegetable, SeedBatch, BedAllocation
from apps.greenhouses.models import Greenhouse, GreenhouseCage, Bed
from apps.notifications.models import Notification
from apps.users.models import User


def parse_date(d_val):
    """Chuyển đổi chuỗi ngày hoặc date/datetime sang datetime chuẩn."""
    if not d_val:
        return None
    if isinstance(d_val, datetime.datetime):
        return d_val
    if isinstance(d_val, datetime.date):
        return datetime.datetime.combine(d_val, datetime.time.min)
    try:
        clean_s = str(d_val).split('T')[0]
        parts = [int(p) for p in clean_s.split('-')]
        return datetime.datetime(parts[0], parts[1], parts[2], 0, 0, 0)
    except Exception:
        return None


def add_months_to_date(dt, months):
    """
    TC-CYC-006B: Cộng đúng số tháng theo lịch, xử lý ngày không tồn tại trong tháng đích.
    Ví dụ: 31/01 + 1 tháng -> 28/02.
    """
    total_months = dt.month - 1 + int(months)
    year = dt.year + total_months // 12
    month = total_months % 12 + 1
    day = min(dt.day, calendar.monthrange(year, month)[1])
    return dt.replace(year=year, month=month, day=day)


def calculate_harvest_date(start_dt, harvest_time, unit="ngày"):
    """
    TC-CYC-004, TC-CYC-006, TC-CYC-006A, TC-CYC-006B:
    Tính ngày dự kiến thu hoạch tự động dựa trên ngày bắt đầu và thời gian dự kiến thu hoạch.
    unit: 'ngày' | 'tháng' / 'days' | 'months'
    """
    if not start_dt:
        return None
    if harvest_time is None or float(harvest_time) <= 0:
        return None
    h_time = float(harvest_time)
    u = str(unit).strip().lower()
    if u in ["tháng", "thang", "month", "months"]:
        return add_months_to_date(start_dt, int(round(h_time)))
    else:
        # Mặc định cộng ngày: start + days
        return start_dt + datetime.timedelta(days=int(round(h_time)))


def check_bed_schedule_conflict(bed_id, start_dt, end_dt, exclude_cycle_id=None):
    """
    TC-CYC-028: Kiểm tra luân canh và thời gian sử dụng luống.
    Không cho phép hai vụ mùa sử dụng cùng một luống trong các khoảng thời gian bị chồng lấn.
    Kiểm tra cả vụ PLANNED, ACTIVE, HARVESTING. Bỏ qua CANCELLED.
    Hai khoảng [S1, E1] và [S2, E2] chồng lấn khi: S1 < E2 và E1 > S2.
    """
    if not bed_id or not start_dt:
        return None

    if not end_dt:
        end_dt = start_dt + datetime.timedelta(days=60)

    bed_oid = ObjectId(str(bed_id)) if not isinstance(bed_id, ObjectId) else bed_id

    raw_filter = {
        "$or": [
            {"bed": bed_oid},
            {"allocations.bed": bed_oid}
        ],
        "status": {"$in": [
            CropCycleStatus.PLANNED.value,
            CropCycleStatus.ACTIVE.value,
            CropCycleStatus.HARVESTING.value
        ]}
    }
    if exclude_cycle_id:
        exc_oid = ObjectId(str(exclude_cycle_id)) if not isinstance(exclude_cycle_id, ObjectId) else exclude_cycle_id
        raw_filter["_id"] = {"$ne": exc_oid}

    candidate_cycles = CropCycle.objects(__raw__=raw_filter)

    for c in candidate_cycles:
        c_start = c.actualStartDate or c.plannedStartDate or c.createdAt
        c_end = c.completedAt or c.actualEndDate or c.plannedEndDate
        if not c_end and c_start:
            growth_d = 75
            if c.crop and getattr(c.crop, 'growthDays', None):
                growth_d = c.crop.growthDays
            c_end = c_start + datetime.timedelta(days=growth_d)

        if c_start and c_end:
            if start_dt < c_end and end_dt > c_start:
                return c
    return None


def _append_status_history(obj, new_status, user, note=""):
    """Ghi nhận một mục lịch sử chuyển trạng thái với đầy đủ thông tin người thực hiện."""
    entry = {
        "status": new_status,
        "changedAt": datetime.datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ"),
        "changedBy": str(user.id) if hasattr(user, 'id') else "",
        "changedByName": getattr(user, 'name', ''),
        "changedByRole": getattr(user, 'role', ''),
        "note": note or ""
    }
    if obj.statusHistory is None:
        obj.statusHistory = []
    obj.statusHistory.append(entry)


@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticatedMongoUser])
def crop_cycle_list(request):
    if request.method == 'GET':
        assigned_gh = get_user_assigned_greenhouse_id(request.user)
        if assigned_gh is False:
            return Response({
                "success": True,
                "data": [],
                "totalCount": 0
            })

        query = request.GET
        filter_dict = {}

        if query.get('status'):
            filter_dict['status__iexact'] = query.get('status')
        if assigned_gh:
            filter_dict['greenhouse'] = ObjectId(assigned_gh)
        elif query.get('greenhouse'):
            filter_dict['greenhouse'] = ObjectId(query.get('greenhouse'))

        if query.get('cage'):
            filter_dict['cage'] = ObjectId(query.get('cage'))
        if query.get('bed'):
            filter_dict['bed'] = ObjectId(query.get('bed'))
        if query.get('crop'):
            filter_dict['crop'] = ObjectId(query.get('crop'))
        if query.get('stage'):
            filter_dict['stage'] = query.get('stage')

        search = query.get('search')
        if search:
            qs = CropCycle.objects(__raw__={
                "$or": [
                    {"cycleCode": {"$regex": search, "$options": "i"}},
                    {"name": {"$regex": search, "$options": "i"}},
                    {"variety": {"$regex": search, "$options": "i"}}
                ]
            })
            if filter_dict:
                qs = qs.filter(**filter_dict)
        else:
            qs = CropCycle.objects(**filter_dict)

        # TC-CYC-033: Bộ lọc theo quý (Quý 1, 2, 3, 4) và năm dựa trên start_date
        quarter = query.get('quarter')
        year = query.get('year')
        from mongoengine.queryset.visitor import Q
        if quarter and str(quarter).isdigit():
            q_num = int(quarter)
            if 1 <= q_num <= 4:
                start_month = (q_num - 1) * 3 + 1
                end_month = q_num * 3
                if year and str(year).isdigit():
                    y_num = int(year)
                    last_day = calendar.monthrange(y_num, end_month)[1]
                    dt_start = datetime.datetime(y_num, start_month, 1, 0, 0, 0)
                    dt_end = datetime.datetime(y_num, end_month, last_day, 23, 59, 59)
                    qs = qs.filter(
                        Q(plannedStartDate__gte=dt_start, plannedStartDate__lte=dt_end) |
                        Q(actualStartDate__gte=dt_start, actualStartDate__lte=dt_end)
                    )
                else:
                    qs = qs.filter(__raw__={
                        "$expr": {
                            "$and": [
                                {"$gte": [{"$month": {"$ifNull": ["$actualStartDate", "$plannedStartDate"]}}, start_month]},
                                {"$lte": [{"$month": {"$ifNull": ["$actualStartDate", "$plannedStartDate"]}}, end_month]}
                            ]
                        }
                    })
        elif year and str(year).isdigit():
            y_num = int(year)
            dt_start = datetime.datetime(y_num, 1, 1, 0, 0, 0)
            dt_end = datetime.datetime(y_num, 12, 31, 23, 59, 59)
            qs = qs.filter(
                Q(plannedStartDate__gte=dt_start, plannedStartDate__lte=dt_end) |
                Q(actualStartDate__gte=dt_start, actualStartDate__lte=dt_end)
            )

        total_count = qs.count()
        page = max(1, int(query.get('page', 1)))
        limit = max(1, min(100, int(query.get('limit', 15))))
        offset = (page - 1) * limit
        total_pages = max(1, (total_count + limit - 1) // limit) if limit > 0 else 1

        crop_cycles = qs.exclude('growthLogs').order_by('-createdAt').skip(offset).limit(limit)
        data = [mongo_to_dict(c) for c in crop_cycles]

        return Response({
            "success": True,
            "data": data,
            "totalCount": total_count,
            "total": total_count,
            "totalPages": total_pages,
            "page": page,
            "limit": limit
        })

    # POST: Tạo vụ mùa mới (yêu cầu Kỹ thuật viên trở lên)
    if getattr(request.user, 'role', '') not in ['admin', 'manager', 'staff']:
        raise ApiError(403, "Bạn không có quyền lập kế hoạch vụ trồng. Yêu cầu quyền Kỹ thuật viên (Staff) trở lên.")

    data = request.data
    cycle_code = data.get('cycleCode')
    if not cycle_code:
        cycle_code = f"CYCLE-{int(time.time()):X}"

    if CropCycle.objects(cycleCode=cycle_code.upper()).first():
        raise ApiError(400, "Mã vụ trồng đã tồn tại.")

    name = data.get('name')
    if not name:
        raise ApiError(400, "Vui lòng nhập tên vụ mùa.")

    crop = None
    if data.get('crop'):
        try:
            crop = Vegetable.objects(id=ObjectId(data.get('crop'))).first()
        except Exception:
            raise ApiError(400, "ID giống cây trồng không hợp lệ.")
    if not crop:
        raise ApiError(400, "Vui lòng chọn loại giống cây trồng.")

    # TC-CROP-017A: Không cho phép tạo vụ mùa với giống cây đã ngưng sử dụng
    if getattr(crop, 'status', 'active') == 'inactive' or getattr(crop, 'isActive', True) is False:
        raise ApiError(400, f'Không thể tạo vụ mùa vì giống cây "{crop.name}" đã ngưng sử dụng.')

    allocations_input = data.get('allocations') or []
    allocation_objects = []

    if isinstance(allocations_input, list) and len(allocations_input) > 0:
        for item in allocations_input:
            b_id = item.get('bed') or item.get('bedId')
            if not b_id:
                continue
            try:
                b_obj = Bed.objects(id=ObjectId(b_id)).first()
            except Exception:
                b_obj = None
            if not b_obj:
                continue
            cg_obj = b_obj.cage
            gh_obj = cg_obj.greenhouse if cg_obj else None
            qty = float(item.get('allocatedQuantity') or item.get('quantity') or 0)
            area = float(item.get('areaUsed') or b_obj.size or 0)
            if qty > 0:
                allocation_objects.append(BedAllocation(
                    bed=b_obj,
                    cage=cg_obj,
                    greenhouse=gh_obj,
                    allocatedQuantity=qty,
                    areaUsed=area,
                    status="active"
                ))

    # TC-GH-011: Chặn tạo vụ mùa tại nhà kính đang bảo trì ngay từ đầu nếu có chọn greenhouse
    if data.get('greenhouse'):
        try:
            from apps.greenhouses.models import Greenhouse
            gh_precheck = Greenhouse.objects(id=ObjectId(data.get('greenhouse'))).first()
            if gh_precheck and getattr(gh_precheck, 'status', '').upper() == 'MAINTENANCE':
                raise ApiError(400, "Không thể tạo vụ mùa tại nhà kính đang bảo trì.")
        except ApiError:
            raise
        except Exception:
            pass

    # Nếu không truyền allocations, hỗ trợ tạo từ bed đơn lẻ (Backward Compatibility)
    if not allocation_objects:
        bed_id = data.get('bed')
        if not bed_id:
            raise ApiError(400, "Vui lòng chọn ít nhất 1 luống canh tác hoặc cấu hình phân bổ luống.")
        try:
            b_obj = Bed.objects(id=ObjectId(bed_id)).first()
        except Exception:
            raise ApiError(400, "ID luống không hợp lệ.")
        if not b_obj:
            raise ApiError(404, "Không tìm thấy luống canh tác đã chọn.")
        cg_obj = b_obj.cage
        gh_obj = cg_obj.greenhouse if cg_obj else None
        qty = float(data.get('plantedQuantity') or 0)
        allocation_objects.append(BedAllocation(
            bed=b_obj,
            cage=cg_obj,
            greenhouse=gh_obj,
            allocatedQuantity=qty if qty > 0 else 1,
            areaUsed=float(b_obj.size or 0),
            status="active"
        ))

    primary_alloc = allocation_objects[0]
    gh = primary_alloc.greenhouse
    cage = primary_alloc.cage
    bed = primary_alloc.bed

    # TC-GH-011: Chặn tạo vụ mùa tại nhà kính đang bảo trì
    target_gh = gh
    if not target_gh and data.get('greenhouse'):
        try:
            from apps.greenhouses.models import Greenhouse
            target_gh = Greenhouse.objects(id=ObjectId(data.get('greenhouse'))).first()
        except Exception:
            pass

    if target_gh and getattr(target_gh, 'status', '').upper() == 'MAINTENANCE':
        raise ApiError(400, "Không thể tạo vụ mùa tại nhà kính đang bảo trì.")

    for alloc in allocation_objects:
        if alloc.greenhouse and getattr(alloc.greenhouse, 'status', '').upper() == 'MAINTENANCE':
            raise ApiError(400, "Không thể tạo vụ mùa tại nhà kính đang bảo trì.")

    # TC-CYC-004 & TC-CYC-006: Tính ngày dự kiến thu hoạch và kiểm tra validation mốc thời gian
    planned_start_dt = parse_date(data.get('plannedStartDate')) or datetime.datetime.utcnow()
    harvest_time = data.get('expectedHarvestTime') or data.get('harvestDuration')
    harvest_unit = data.get('harvestTimeUnit') or 'ngày'
    planned_end_dt = None

    if harvest_time is not None and str(harvest_time).strip() != '':
        try:
            h_time_val = float(harvest_time)
            if h_time_val <= 0:
                raise ApiError(400, "Thời gian dự kiến thu hoạch phải là số dương lớn hơn 0.")
            planned_end_dt = calculate_harvest_date(planned_start_dt, h_time_val, harvest_unit)
        except ValueError:
            raise ApiError(400, "Thời gian dự kiến thu hoạch không hợp lệ.")
    elif data.get('plannedEndDate'):
        planned_end_dt = parse_date(data.get('plannedEndDate'))
    elif crop and getattr(crop, 'growthDays', None):
        planned_end_dt = calculate_harvest_date(planned_start_dt, float(crop.growthDays), 'ngày')

    if planned_end_dt:
        if planned_end_dt <= planned_start_dt:
            raise ApiError(400, "Ngày dự kiến thu hoạch phải sau ngày bắt đầu trồng.")
        duration_days = (planned_end_dt - planned_start_dt).days
        if duration_days < 15:
            raise ApiError(400, "Thời gian dự kiến thu hoạch tối thiểu phải từ 15 ngày trở lên.")

    # TC-CYC-028 (Critical): Kiểm tra xung đột luân canh và thời gian sử dụng luống
    # Không cho phép hai vụ mùa sử dụng cùng một luống trong các khoảng thời gian bị chồng lấn
    for alloc in allocation_objects:
        b_target = alloc.bed
        if not b_target:
            continue
        conflict = check_bed_schedule_conflict(b_target.id, planned_start_dt, planned_end_dt)
        if conflict:
            raise ApiError(
                409,
                "Luống này đã được lên kế hoạch cho một vụ mùa khác trong khoảng thời gian đã chọn. Vui lòng chọn luống khác hoặc điều chỉnh thời gian trồng."
            )

    assigned_gh = get_user_assigned_greenhouse_id(request.user)
    if assigned_gh is not None:
        gh_id = getattr(gh, 'id', gh) if gh else None
        if assigned_gh is False or str(assigned_gh) != str(gh_id):
            raise ApiError(403, "Bạn chỉ có thể tạo vụ mùa trong nhà kính được phân công.")

    total_alloc_qty = sum(a.allocatedQuantity for a in allocation_objects)

    planted_quantity = float(data.get('plantedQuantity') or total_alloc_qty)
    if planted_quantity <= 0:
        planted_quantity = total_alloc_qty

    seed_batch = None
    if data.get('seedBatch'):
        try:
            seed_batch = SeedBatch.objects(id=ObjectId(data.get('seedBatch'))).first()
        except Exception:
            raise ApiError(400, "ID lô hạt giống không hợp lệ.")
        if not seed_batch:
            raise ApiError(404, "Không tìm thấy lô hạt giống đã chọn.")

        # TC-CROP-017A: Kiểm tra nếu lô hạt giống đã ngưng sử dụng
        if seed_batch.status == SeedBatchStatus.INACTIVE.value:
            raise ApiError(400, f"Không thể tạo vụ mùa vì lô hạt giống '{seed_batch.batchCode}' đã ngưng sử dụng.")

        # TC-SEED-017: Kiểm tra nếu lô hạt giống đã bị thanh lý/hủy
        if seed_batch.status == SeedBatchStatus.DISPOSED.value:
            raise ApiError(400, f"Lô hạt giống '{seed_batch.batchCode}' đã bị thanh lý/hủy, không thể sử dụng để tạo vụ mùa mới.")

        # TC-SEED-010: Chặn sử dụng lô hạt giống đã hết hạn để tạo vụ mùa
        now_dt = datetime.datetime.utcnow()
        if (seed_batch.expiryDate and seed_batch.expiryDate < now_dt) or seed_batch.status == SeedBatchStatus.EXPIRED.value:
            raise ApiError(400, "Không thể sử dụng lô hạt giống đã hết hạn để tạo vụ mùa. Vui lòng chọn lô hạt giống còn hạn sử dụng.")

        # TC-SEED-006: Kiểm tra tồn kho lô giống
        if seed_batch.status == SeedBatchStatus.DEPLETED.value or seed_batch.quantity <= 0:
            raise ApiError(400, f"Lô hạt giống '{seed_batch.batchCode}' đã hết kho (depleted), không thể sử dụng để tạo vụ mới.")

        if planted_quantity > seed_batch.quantity:
            raise ApiError(400, f"Số lượng gieo trồng ({planted_quantity} {seed_batch.unit}) vượt quá số lượng tồn kho khả dụng của lô giống ({seed_batch.quantity} {seed_batch.unit}). Vui lòng nhập số lượng nhỏ hơn hoặc bằng {seed_batch.quantity} {seed_batch.unit}.")

        # TC-SEED-004: Tự động trừ số lượng tồn kho của lô giống
        seed_batch.quantity = round(seed_batch.quantity - planted_quantity, 2)
        if seed_batch.quantity <= 0:
            seed_batch.quantity = 0
            seed_batch.status = SeedBatchStatus.DEPLETED.value

        seed_batch.save()
        try:
            broadcast("seed_batch_updated", mongo_to_dict(seed_batch))
        except Exception:
            pass

        # Nếu lô giống hết hàng sau khi trừ, gửi cảnh báo hệ thống
        if seed_batch.status == SeedBatchStatus.DEPLETED.value:
            try:
                send_system_notification(
                    title="⚠️ Lô hạt giống đã hết kho",
                    message=f"Lô hạt giống '{seed_batch.variety}' (Mã: {seed_batch.batchCode}) đã hết hàng sau khi gieo trồng vụ '{name}'.",
                    notif_type="seed_batch",
                    severity="warning",
                    reference_id=str(seed_batch.id),
                    reference_type="SeedBatch"
                )
            except Exception:
                pass

    cycle = CropCycle(
        cycleCode=cycle_code.upper(),
        name=name,
        greenhouse=gh,
        cage=cage,
        bed=bed,
        crop=crop,
        variety=data.get('variety', ''),
        seedBatch=seed_batch,
        plannedStartDate=planned_start_dt,
        plannedEndDate=planned_end_dt,
        expectedHarvestTime=float(harvest_time) if harvest_time and str(harvest_time).strip() != '' else None,
        harvestTimeUnit=harvest_unit,
        targetYield=float(data.get('targetYield', 0)),
        yieldUnit=data.get('yieldUnit', 'kg'),
        plantedQuantity=planted_quantity,
        stage=data.get('stage', CropCycleStage.GIEO_UOM.value),
        status=data.get('status', CropCycleStatus.PLANNED.value),
        notes=data.get('notes', ''),
        allocations=allocation_objects
    )

    if cycle.status == CropCycleStatus.ACTIVE.value:
        cycle.actualStartDate = datetime.datetime.utcnow()
        now = datetime.datetime.utcnow()
        for a in cycle.allocations:
            b = a.bed
            if b:
                b.status = BedStatus.PLANTED.value
                b.crops = [crop]
                if b.growthStatus == GrowthStatus.NONE.value:
                    b.growthStatus = GrowthStatus.GOOD.value
                b.growthStage = cycle.stage or GrowthStage.GIEO_UOM.value
                if not b.cropCycle:
                    from apps.greenhouses.models import BedCropCycleInfo
                    b.cropCycle = BedCropCycleInfo(startDate=now)
                else:
                    b.cropCycle.startDate = now
                b.save()
    else:
        # Nếu tạo vụ ở trạng thái PLANNED (kế hoạch), gán trước crop cho các luống phân bổ
        for a in cycle.allocations:
            b = a.bed
            if b and crop:
                if crop not in b.crops:
                    b.crops.append(crop)
                b.save()

    cycle.save()

    # Tạo thông báo hệ thống và phát realtime
    bed_names = [a.bed.name for a in cycle.allocations if a.bed]
    bed_names_str = ", ".join(bed_names) if bed_names else (bed.name if bed else "")
    send_system_notification(
        title="Tạo kế hoạch vụ mùa",
        message=f'Đã lập kế hoạch vụ mùa mới: {cycle.name} (Quy mô: {cycle.plantedQuantity} cây trên {len(bed_names)} luống: {bed_names_str})',
        notif_type="crop_cycle",
        severity="info",
        reference_id=str(cycle.id),
        reference_type="CropCycle",
        greenhouse_id=gh,
        cage_id=cage,
        bed_id=bed
    )

    serialized = mongo_to_dict(cycle)
    broadcast("crop_cycle_created", serialized)

    return Response({
        "success": True,
        "message": "Tạo vụ trồng thành công",
        "data": serialized
    }, status=status.HTTP_201_CREATED)

@api_view(['GET', 'PUT', 'DELETE'])
@permission_classes([IsAuthenticatedMongoUser])
def crop_cycle_detail(request, id):
    try:
        cycle = CropCycle.objects(id=ObjectId(id)).first()
    except Exception:
        raise ApiError(400, "ID vụ mùa không hợp lệ.")

    if not cycle:
        raise ApiError(404, "Không tìm thấy vụ trồng.")

    assigned_gh = get_user_assigned_greenhouse_id(request.user)
    if assigned_gh is not None:
        cycle_gh = getattr(cycle, 'greenhouse', None)
        cycle_gh_id = getattr(cycle_gh, 'id', cycle_gh) if cycle_gh else None
        if assigned_gh is False or str(assigned_gh) != str(cycle_gh_id):
            raise ApiError(403, "Bạn không có quyền truy cập vụ mùa này.")

    if request.method == 'GET':

        return Response({
            "success": True,
            "data": mongo_to_dict(cycle)
        })

    # Cập nhật hoặc xóa yêu cầu Kỹ thuật viên trở lên
    if getattr(request.user, 'role', '') not in ['admin', 'manager', 'staff']:
        raise ApiError(403, "Bạn không có quyền cập nhật hoặc xóa vụ trồng. Yêu cầu quyền Kỹ thuật viên (Staff) trở lên.")

    if request.method == 'PUT':
        data = request.data
        old_status = cycle.status
        old_seed_batch = cycle.seedBatch
        old_planted_qty = float(cycle.plantedQuantity or 0)

        # Cập nhật các trường cơ bản
        if 'name' in data and data['name']:
            cycle.name = data['name']
        if 'variety' in data:
            cycle.variety = data['variety']
        if 'stage' in data:
            cycle.stage = data['stage']
            # Đồng bộ hai chiều sang luống canh tác
            if cycle.allocations:
                for a in cycle.allocations:
                    if a.bed and getattr(a.bed, 'growthStage', None) != data['stage']:
                        a.bed.growthStage = data['stage']
                        a.bed.save()
                        try:
                            broadcast("bed_updated", mongo_to_dict(a.bed))
                        except Exception:
                            pass
            elif cycle.bed and getattr(cycle.bed, 'growthStage', None) != data['stage']:
                cycle.bed.growthStage = data['stage']
                cycle.bed.save()
                try:
                    broadcast("bed_updated", mongo_to_dict(cycle.bed))
                except Exception:
                    pass
        if 'notes' in data:
            cycle.notes = data['notes']
        if 'targetYield' in data and data['targetYield'] is not None:
            cycle.targetYield = float(data['targetYield'])
        if 'yieldUnit' in data and data['yieldUnit']:
            cycle.yieldUnit = data['yieldUnit']

        new_planted_qty = float(data['plantedQuantity']) if ('plantedQuantity' in data and data['plantedQuantity'] is not None) else old_planted_qty
        cycle.plantedQuantity = new_planted_qty

        if 'deadQuantity' in data and data['deadQuantity'] is not None:
            cycle.deadQuantity = float(data['deadQuantity'])

        # TC-CYC-004 & TC-CYC-006: Cập nhật ngày bắt đầu, thời gian dự kiến thu hoạch và tự động tính lại ngày thu hoạch
        if 'plannedStartDate' in data and data['plannedStartDate']:
            parsed_s = parse_date(data['plannedStartDate'])
            if parsed_s:
                cycle.plannedStartDate = parsed_s

        start_for_calc = cycle.plannedStartDate or datetime.datetime.utcnow()
        if 'expectedHarvestTime' in data and data['expectedHarvestTime'] is not None and str(data['expectedHarvestTime']).strip() != '':
            try:
                ht_val = float(data['expectedHarvestTime'])
                if ht_val <= 0:
                    raise ApiError(400, "Thời gian dự kiến thu hoạch phải là số dương lớn hơn 0.")
                cycle.expectedHarvestTime = ht_val
                if 'harvestTimeUnit' in data and data['harvestTimeUnit']:
                    cycle.harvestTimeUnit = data['harvestTimeUnit']
                cycle.plannedEndDate = calculate_harvest_date(start_for_calc, ht_val, cycle.harvestTimeUnit or 'ngày')
            except ValueError:
                raise ApiError(400, "Thời gian dự kiến thu hoạch không hợp lệ.")
        elif 'plannedEndDate' in data and data['plannedEndDate']:
            parsed_e = parse_date(data['plannedEndDate'])
            if parsed_e:
                cycle.plannedEndDate = parsed_e

        if cycle.plannedEndDate and cycle.plannedStartDate:
            if cycle.plannedEndDate <= cycle.plannedStartDate:
                raise ApiError(400, "Ngày dự kiến thu hoạch phải sau ngày bắt đầu trồng.")
            if (cycle.plannedEndDate - cycle.plannedStartDate).days < 15:
                raise ApiError(400, "Thời gian dự kiến thu hoạch tối thiểu phải từ 15 ngày trở lên.")

        # Cập nhật sản lượng thực tế và đánh giá thu hoạch (TC-CYC-009, TC-CYC-024)
        if 'actualYield' in data and data['actualYield'] is not None and str(data['actualYield']).strip() != '':
            try:
                ay_val = float(data['actualYield'])
                if ay_val <= 0:
                    raise ApiError(400, "Sản lượng thu hoạch thực tế phải lớn hơn 0.")
                cycle.actualYield = ay_val
            except ValueError:
                raise ApiError(400, "Sản lượng thu hoạch thực tế không hợp lệ.")
        if 'actualYieldDetails' in data and isinstance(data['actualYieldDetails'], list):
            cycle.actualYieldDetails = data['actualYieldDetails']
        if 'harvestRating' in data:
            cycle.harvestRating = str(data['harvestRating']).strip()
        if 'actualHarvestDate' in data and data['actualHarvestDate']:
            cycle.actualHarvestDate = parse_date(data['actualHarvestDate'])
        if 'growthStageImages' in data and isinstance(data['growthStageImages'], list):
            cycle.growthStageImages = data['growthStageImages']
        if 'growthLogs' in data and isinstance(data['growthLogs'], list):
            cycle.growthLogs = data['growthLogs']

        # Cập nhật liên kết thực thể nếu có
        if 'crop' in data and data['crop']:
            c_obj = Vegetable.objects(id=ObjectId(data['crop'])).first()
            if c_obj:
                if str(cycle.crop.id if cycle.crop else '') != str(c_obj.id):
                    if getattr(c_obj, 'status', 'active') == 'inactive' or getattr(c_obj, 'isActive', True) is False:
                        raise ApiError(400, f'Không thể cập nhật vụ mùa sang giống cây "{c_obj.name}" vì giống này đã ngưng sử dụng.')
                cycle.crop = c_obj

        # Xử lý khấu trừ/hoàn trả tồn kho lô hạt giống F1
        new_sb_obj = None
        if 'seedBatch' in data and data['seedBatch']:
            try:
                new_sb_obj = SeedBatch.objects(id=ObjectId(data['seedBatch'])).first()
            except Exception:
                new_sb_obj = None
            if not new_sb_obj:
                raise ApiError(404, "Không tìm thấy lô hạt giống đã chọn.")
        else:
            new_sb_obj = old_seed_batch

        if new_sb_obj:
            is_same_batch = old_seed_batch and (str(old_seed_batch.id) == str(new_sb_obj.id))
            if not is_same_batch:
                if new_sb_obj.status == SeedBatchStatus.INACTIVE.value:
                    raise ApiError(400, f"Không thể chọn lô hạt giống '{new_sb_obj.batchCode}' vì lô này đã ngưng sử dụng.")
                if new_sb_obj.status == SeedBatchStatus.DISPOSED.value:
                    raise ApiError(400, f"Lô hạt giống '{new_sb_obj.batchCode}' đã bị thanh lý/hủy, không thể sử dụng.")
                now_dt = datetime.datetime.utcnow()
                if (new_sb_obj.expiryDate and new_sb_obj.expiryDate < now_dt) or new_sb_obj.status == SeedBatchStatus.EXPIRED.value:
                    raise ApiError(400, "Không thể sử dụng lô hạt giống đã hết hạn để tạo vụ mùa. Vui lòng chọn lô hạt giống còn hạn sử dụng.")
            if is_same_batch:
                qty_diff = round(new_planted_qty - old_planted_qty, 2)
                if qty_diff > 0:
                    # Trồng thêm số lượng hạt -> Trừ thêm kho
                    if new_sb_obj.quantity < qty_diff:
                        raise ApiError(400, f"Số lượng gieo trồng tăng thêm ({qty_diff} {new_sb_obj.unit}) vượt quá tồn kho khả dụng ({new_sb_obj.quantity} {new_sb_obj.unit}) của lô '{new_sb_obj.batchCode}'.")
                    new_sb_obj.quantity = round(new_sb_obj.quantity - qty_diff, 2)
                    if new_sb_obj.quantity <= 0:
                        new_sb_obj.quantity = 0
                        new_sb_obj.status = SeedBatchStatus.DEPLETED.value
                    new_sb_obj.save()
                    try:
                        broadcast("seed_batch_updated", mongo_to_dict(new_sb_obj))
                    except Exception:
                        pass
                elif qty_diff < 0:
                    # Giảm bớt số lượng hạt -> Hoàn trả lại kho
                    refund_qty = abs(qty_diff)
                    new_sb_obj.quantity = round(new_sb_obj.quantity + refund_qty, 2)
                    if new_sb_obj.quantity > 0 and new_sb_obj.status == SeedBatchStatus.DEPLETED.value:
                        new_sb_obj.status = SeedBatchStatus.AVAILABLE.value
                    new_sb_obj.save()
                    try:
                        broadcast("seed_batch_updated", mongo_to_dict(new_sb_obj))
                    except Exception:
                        pass
            else:
                # Đổi sang lô giống khác: Hoàn lại lô cũ, trừ từ lô mới
                if new_sb_obj.quantity < new_planted_qty:
                    raise ApiError(400, f"Số lượng gieo trồng ({new_planted_qty} {new_sb_obj.unit}) vượt quá tồn kho khả dụng ({new_sb_obj.quantity} {new_sb_obj.unit}) của lô giống mới '{new_sb_obj.batchCode}'.")
                
                # Hoàn trả lô cũ
                if old_seed_batch:
                    old_seed_batch.quantity = round(old_seed_batch.quantity + old_planted_qty, 2)
                    if old_seed_batch.quantity > 0 and old_seed_batch.status == SeedBatchStatus.DEPLETED.value:
                        old_seed_batch.status = SeedBatchStatus.AVAILABLE.value
                    old_seed_batch.save()
                    try:
                        broadcast("seed_batch_updated", mongo_to_dict(old_seed_batch))
                    except Exception:
                        pass

                # Trừ lô mới
                new_sb_obj.quantity = round(new_sb_obj.quantity - new_planted_qty, 2)
                if new_sb_obj.quantity <= 0:
                    new_sb_obj.quantity = 0
                    new_sb_obj.status = SeedBatchStatus.DEPLETED.value
                new_sb_obj.save()
                try:
                    broadcast("seed_batch_updated", mongo_to_dict(new_sb_obj))
                except Exception:
                    pass

            cycle.seedBatch = new_sb_obj

        if 'greenhouse' in data and data['greenhouse']:
            gh_obj = Greenhouse.objects(id=ObjectId(data['greenhouse'])).first()
            if gh_obj:
                cycle.greenhouse = gh_obj
        if 'cage' in data and data['cage']:
            cg_obj = GreenhouseCage.objects(id=ObjectId(data['cage'])).first()
            if cg_obj:
                cycle.cage = cg_obj
        if 'bed' in data and data['bed']:
            b_obj = Bed.objects(id=ObjectId(data['bed'])).first()
            if b_obj:
                cycle.bed = b_obj

        if 'allocations' in data and isinstance(data['allocations'], list):
            new_allocs = []
            for item in data['allocations']:
                b_id = item.get('bed') or item.get('bedId')
                if not b_id:
                    continue
                try:
                    b_obj = Bed.objects(id=ObjectId(b_id)).first()
                except Exception:
                    b_obj = None
                if not b_obj:
                    continue
                cg_obj = b_obj.cage
                gh_obj = cg_obj.greenhouse if cg_obj else None
                qty = float(item.get('allocatedQuantity') or item.get('quantity') or 0)
                area = float(item.get('areaUsed') or b_obj.size or 0)
                if qty > 0:
                    new_allocs.append(BedAllocation(
                        bed=b_obj,
                        cage=cg_obj,
                        greenhouse=gh_obj,
                        allocatedQuantity=qty,
                        areaUsed=area,
                        status="active"
                    ))
            if new_allocs:
                cycle.allocations = new_allocs

        if 'cancellationReason' in data:
            cycle.cancellationReason = str(data['cancellationReason']).strip()
        elif 'reason' in data:
            cycle.cancellationReason = str(data['reason']).strip()

        # TC-CYC-028: Kiểm tra xung đột luân canh và thời gian sử dụng luống
        target_status = data.get('status')
        check_beds = []
        if 'allocations' in data and isinstance(data['allocations'], list):
            for item in data['allocations']:
                b_id = item.get('bed') or item.get('bedId')
                if b_id:
                    try:
                        b_obj = Bed.objects(id=ObjectId(b_id)).first()
                        if b_obj:
                            check_beds.append(b_obj)
                    except Exception:
                        pass
        elif 'bed' in data and data['bed']:
            try:
                b_obj = Bed.objects(id=ObjectId(data['bed'])).first()
                if b_obj:
                    check_beds.append(b_obj)
            except Exception:
                pass
        elif 'plannedStartDate' in data or 'plannedEndDate' in data or 'expectedHarvestTime' in data or target_status in [CropCycleStatus.ACTIVE.value, CropCycleStatus.HARVESTING.value]:
            check_beds = [a.bed for a in cycle.allocations if a.bed] if cycle.allocations else ([cycle.bed] if cycle.bed else [])

        for b_chk in check_beds:
            if not b_chk:
                continue
            conflict = check_bed_schedule_conflict(
                b_chk.id,
                cycle.plannedStartDate or datetime.datetime.utcnow(),
                cycle.plannedEndDate,
                exclude_cycle_id=cycle.id
            )
            if conflict:
                raise ApiError(
                    409,
                    "Luống này đã được lên kế hoạch cho một vụ mùa khác trong khoảng thời gian đã chọn. Vui lòng chọn luống khác hoặc điều chỉnh thời gian trồng."
                )

        # Xử lý chuyển đổi trạng thái vòng đời — ghi lịch sử đầy đủ
        if 'status' in data and data['status']:
            new_st = data['status']
            old_st = cycle.status
            if new_st != old_st:
                note_content = (
                    data.get('statusNote') or
                    data.get('cancellationReason') or
                    data.get('reason') or
                    data.get('note', '')
                )
                _append_status_history(
                    cycle, new_st, request.user,
                    note=note_content
                )
            cycle.status = new_st
            now = datetime.datetime.utcnow()

            bed_map_unique = {}
            if cycle.allocations:
                for a in cycle.allocations:
                    if a.bed and str(a.bed.id) not in bed_map_unique:
                        bed_map_unique[str(a.bed.id)] = a.bed
            if cycle.bed and str(cycle.bed.id) not in bed_map_unique:
                bed_map_unique[str(cycle.bed.id)] = cycle.bed
            beds_to_update = list(bed_map_unique.values())

            if new_st == CropCycleStatus.ACTIVE.value:
                if not cycle.actualStartDate:
                    cycle.actualStartDate = now
                for b in beds_to_update:
                    b.status = BedStatus.PLANTED.value
                    if cycle.crop:
                        b.crops = [cycle.crop]
                    if b.growthStatus == GrowthStatus.NONE.value:
                        b.growthStatus = GrowthStatus.GOOD.value
                    if not b.cropCycle:
                        from apps.greenhouses.models import BedCropCycleInfo
                        b.cropCycle = BedCropCycleInfo(startDate=now)
                    else:
                        b.cropCycle.startDate = now
                    b.save()
                    try:
                        broadcast("bed_updated", mongo_to_dict(b))
                    except Exception:
                        pass
                if old_st != CropCycleStatus.ACTIVE.value:
                    bed_names_str = ", ".join([b.name for b in beds_to_update])
                    send_system_notification(
                        title="Bắt đầu gieo trồng vụ mùa",
                        message=f'Vụ mùa "{cycle.name}" ({cycle.cycleCode}) đã chính thức bắt đầu canh tác tại các luống: {bed_names_str}.',
                        notif_type="crop_cycle",
                        severity="info",
                        reference_id=str(cycle.id),
                        reference_type="CropCycle",
                        greenhouse_id=cycle.greenhouse,
                        cage_id=cycle.cage,
                        bed_id=cycle.bed
                    )

            elif new_st == CropCycleStatus.HARVESTING.value:
                if not cycle.harvestedAt:
                    cycle.harvestedAt = now
                for b in beds_to_update:
                    b.status = BedStatus.PLANTED.value
                    if not b.cropCycle:
                        from apps.greenhouses.models import BedCropCycleInfo
                        b.cropCycle = BedCropCycleInfo(harvestDate=now)
                    else:
                        b.cropCycle.harvestDate = now
                    b.save()
                    try:
                        broadcast("bed_updated", mongo_to_dict(b))
                    except Exception:
                        pass
                if old_st != CropCycleStatus.HARVESTING.value:
                    bed_names_str = ", ".join([b.name for b in beds_to_update])
                    send_system_notification(
                        title="Bắt đầu thu hoạch vụ mùa",
                        message=f'Vụ mùa "{cycle.name}" ({cycle.cycleCode}) tại {bed_names_str} đã bước vào giai đoạn thu hoạch.',
                        notif_type="harvest",
                        severity="success",
                        reference_id=str(cycle.id),
                        reference_type="CropCycle",
                        greenhouse_id=cycle.greenhouse,
                        cage_id=cycle.cage,
                        bed_id=cycle.bed
                    )

            elif new_st == CropCycleStatus.COMPLETED.value:
                # TC-CYC-009 & TC-CYC-009A: Yêu cầu ghi nhận sản lượng thực tế trước khi hoàn tất vụ mùa
                ay_input = data.get('actualYield')
                if ay_input is not None and str(ay_input).strip() != '':
                    try:
                        ay_val = float(ay_input)
                        if ay_val <= 0:
                            raise ApiError(400, "Sản lượng thu hoạch thực tế phải là số dương lớn hơn 0.")
                        cycle.actualYield = ay_val
                    except ValueError:
                        raise ApiError(400, "Sản lượng thu hoạch thực tế không hợp lệ.")
                elif cycle.actualYield is None or cycle.actualYield <= 0:
                    raise ApiError(400, "Vui lòng nhập sản lượng thu hoạch thực tế trước khi hoàn thành vụ mùa.")

                if 'actualYieldDetails' in data and isinstance(data['actualYieldDetails'], list):
                    cycle.actualYieldDetails = data['actualYieldDetails']
                if 'harvestRating' in data:
                    cycle.harvestRating = str(data['harvestRating']).strip()
                if not cycle.actualHarvestDate:
                    cycle.actualHarvestDate = parse_date(data.get('harvestDate')) or now

                if not cycle.actualEndDate:
                    cycle.actualEndDate = now
                if not cycle.completedAt:
                    cycle.completedAt = now
                for b in beds_to_update:
                    b.status = BedStatus.HARVESTED.value
                    b.growthStatus = GrowthStatus.NONE.value
                    b.cropCycle = None
                    if not b.historyLogs:
                        b.historyLogs = []
                    b.historyLogs.append({
                        "crops": [str(c.id) for c in b.crops] if b.crops else ([str(cycle.crop.id)] if cycle.crop else []),
                        "cropCycle": {
                            "startDate": cycle.actualStartDate.isoformat() if cycle.actualStartDate else (cycle.plannedStartDate.isoformat() if cycle.plannedStartDate else now.isoformat()),
                            "harvestDate": now.isoformat()
                        },
                        "status": "harvested",
                        "note": data.get('statusNote', f"Hoàn thành vụ trồng {cycle.name} ({cycle.cycleCode}). Sản lượng thực tế: {cycle.actualYield or 0} {cycle.yieldUnit or 'kg'}."),
                        "createdAt": now.isoformat()
                    })
                    b.crops = []
                    b.save()
                    try:
                        broadcast("bed_updated", mongo_to_dict(b))
                    except Exception:
                        pass
                if old_st != CropCycleStatus.COMPLETED.value:
                    send_system_notification(
                        title="Hoàn thành thu hoạch vụ mùa",
                        message=f'Vụ mùa "{cycle.name}" ({cycle.cycleCode}) đã thu hoạch hoàn tất đạt {cycle.actualYield or 0} {cycle.yieldUnit or "kg"}.',
                        notif_type="harvest",
                        severity="success",
                        reference_id=str(cycle.id),
                        reference_type="CropCycle",
                        greenhouse_id=cycle.greenhouse,
                        cage_id=cycle.cage,
                        bed_id=cycle.bed
                    )

            elif new_st == CropCycleStatus.CANCELLED.value:
                if not cycle.cancelledAt:
                    cycle.cancelledAt = now
                cancellation_reason = (
                    data.get('cancellationReason') or
                    data.get('reason') or
                    data.get('statusNote') or
                    cycle.cancellationReason or
                    "Hủy vụ trồng do sự cố bất khả kháng."
                ).strip()
                cycle.cancellationReason = cancellation_reason

                # TC-SEED-015: Hoàn trả tồn kho khi hủy vụ mùa chưa gieo trồng (ở trạng thái PLANNED)
                # TC-SEED-015B: Chống hoàn trả trùng lặp nếu đã hoàn trả trước đó
                if old_st == CropCycleStatus.PLANNED.value and not getattr(cycle, 'stockRefunded', False):
                    if cycle.seedBatch and cycle.plantedQuantity and cycle.plantedQuantity > 0:
                        sb = cycle.seedBatch
                        sb.quantity = round(sb.quantity + float(cycle.plantedQuantity), 2)
                        if sb.quantity > 0 and sb.status == SeedBatchStatus.DEPLETED.value:
                            sb.status = SeedBatchStatus.AVAILABLE.value
                        sb.save()
                        cycle.stockRefunded = True
                        cycle.seedQuantityRefunded = float(cycle.plantedQuantity)
                        cycle.refundedAt = now
                        try:
                            broadcast("seed_batch_updated", mongo_to_dict(sb))
                        except Exception:
                            pass
                        try:
                            send_system_notification(
                                title="Hoàn trả kho hạt giống",
                                message=f"Đã hoàn trả {cycle.plantedQuantity} {sb.unit} vào lô giống '{sb.batchCode}' do hủy kế hoạch vụ mùa '{cycle.name}'.",
                                notif_type="seed_batch",
                                severity="info",
                                reference_id=str(sb.id),
                                reference_type="SeedBatch"
                            )
                        except Exception:
                            pass

                for b in beds_to_update:
                    # TC-CYC-005: Tự động giải phóng luống về trạng thái "đang cải tạo"
                    b.status = BedStatus.UNDER_RENOVATION.value
                    b.growthStatus = GrowthStatus.NONE.value
                    b.growthStage = GrowthStage.NONE.value
                    b.currentPlantCount = 0
                    b.cropCycle = None
                    if not b.historyLogs:
                        b.historyLogs = []
                    b.historyLogs.append({
                        "crops": [str(c.id) for c in b.crops] if b.crops else ([str(cycle.crop.id)] if cycle.crop else []),
                        "cropCycle": {
                            "startDate": cycle.actualStartDate.isoformat() if cycle.actualStartDate else (cycle.plannedStartDate.isoformat() if cycle.plannedStartDate else now.isoformat()),
                            "harvestDate": now.isoformat(),
                            "cancelledDate": now.isoformat()
                        },
                        "status": BedStatus.UNDER_RENOVATION.value,
                        "note": f"Hủy vụ trồng {cycle.name} ({cycle.cycleCode}). Lý do: {cancellation_reason}",
                        "createdAt": now.isoformat()
                    })
                    b.crops = []
                    b.save()
                    try:
                        broadcast("bed_updated", mongo_to_dict(b))
                    except Exception:
                        pass
                if old_st != CropCycleStatus.CANCELLED.value:
                    send_system_notification(
                        title="Hủy vụ mùa (Bất khả kháng)",
                        message=f'Vụ mùa "{cycle.name}" ({cycle.cycleCode}) đã bị hủy. Lý do: {cancellation_reason}. Luống canh tác đã tự động chuyển sang trạng thái đang cải tạo.',
                        notif_type="crop_cycle",
                        severity="danger",
                        reference_id=str(cycle.id),
                        reference_type="CropCycle",
                        greenhouse_id=cycle.greenhouse,
                        cage_id=cycle.cage,
                        bed_id=cycle.bed
                    )

        # Kiểm tra cảnh báo tỷ lệ hao hụt cây trồng
        if cycle.deadQuantity and cycle.plantedQuantity and cycle.plantedQuantity > 0:
            loss_rate = (cycle.deadQuantity / cycle.plantedQuantity) * 100
            if loss_rate >= 15:
                from apps.environment.models import Alert
                Alert(
                    type="crop",
                    severity="critical" if loss_rate >= 30 else "warning",
                    title=f"Cảnh báo tỷ lệ hao hụt cao tại vụ {cycle.name}",
                    message=f"Vụ trồng {cycle.cycleCode} có {cycle.deadQuantity}/{cycle.plantedQuantity} cây chết ({loss_rate:.1f}%). Cần kiểm tra sâu bệnh và dinh dưỡng.",
                    greenhouse=cycle.greenhouse
                ).save()
                send_system_notification(
                    title=f"Cảnh báo tỷ lệ hao hụt cao tại vụ {cycle.name}",
                    message=f"Vụ trồng {cycle.cycleCode} có {cycle.deadQuantity}/{cycle.plantedQuantity} cây chết ({loss_rate:.1f}%). Cần kiểm tra sâu bệnh và dinh dưỡng.",
                    notif_type="crop_cycle",
                    severity="warning" if loss_rate < 30 else "danger",
                    reference_id=str(cycle.id),
                    reference_type="CropCycle",
                    greenhouse_id=cycle.greenhouse
                )

        # Đồng bộ số lượng cây đang trồng trên luống thực tế
        if cycle.status in [CropCycleStatus.ACTIVE.value, CropCycleStatus.HARVESTING.value]:
            if cycle.allocations:
                for a in cycle.allocations:
                    if a.bed:
                        try:
                            a.bed.currentPlantCount = int(a.allocatedQuantity or cycle.plantedQuantity or 0)
                            a.bed.save()
                            broadcast("bed_updated", mongo_to_dict(a.bed))
                        except Exception:
                            pass
            elif cycle.bed:
                try:
                    cycle.bed.currentPlantCount = int(cycle.plantedQuantity or 0)
                    cycle.bed.save()
                    broadcast("bed_updated", mongo_to_dict(cycle.bed))
                except Exception:
                    pass

        cycle.save()
        serialized = mongo_to_dict(cycle)
        broadcast("crop_cycle_updated", serialized)

        return Response({
            "success": True,
            "message": "Cập nhật vụ trồng thành công",
            "data": serialized,
            "cropCycle": serialized
        })

    if request.method == 'DELETE':
        # Nếu vụ ở trạng thái PLANNED (chưa gieo thực tế) và chưa hoàn trả kho, hoàn trả lại số hạt vào kho giống
        if cycle.seedBatch and cycle.status == CropCycleStatus.PLANNED.value and not getattr(cycle, 'stockRefunded', False) and cycle.plantedQuantity and cycle.plantedQuantity > 0:
            try:
                sb = cycle.seedBatch
                sb.quantity = round(sb.quantity + float(cycle.plantedQuantity), 2)
                if sb.quantity > 0 and sb.status == SeedBatchStatus.DEPLETED.value:
                    sb.status = SeedBatchStatus.AVAILABLE.value
                sb.save()
                cycle.stockRefunded = True
                broadcast("seed_batch_updated", mongo_to_dict(sb))
            except Exception:
                pass

        cycle.delete()
        broadcast("crop_cycle_deleted", {"id": id})
        return Response({
            "success": True,
            "message": "Xóa vụ trồng thành công"
        })

@api_view(['GET'])
@permission_classes([IsAuthenticatedMongoUser])
def suggest_allocation(request):
    """
    API gợi ý phân bổ luống đất thông minh dựa trên:
    - Loại cây trồng (mật độ cây/m²)
    - Số lượng cây dự kiến trồng (ví dụ: 1000 cây)
    - Nhà kính / Lồng kính ưu tiên (nếu có)
    """
    quantity = float(request.GET.get('quantity', 0))
    if quantity <= 0:
        raise ApiError(400, "Vui lòng nhập số lượng cây cần phân bổ hợp lệ (> 0).")

    crop_id = request.GET.get('crop') or request.GET.get('cropId')
    crop_obj = None
    if crop_id:
        try:
            crop_obj = Vegetable.objects(id=ObjectId(crop_id)).first()
        except Exception:
            pass

    # Mật độ trồng khuyến nghị theo loại cây (cây / m²)
    density = 6.0
    if crop_obj:
        name_lower = crop_obj.name.lower()
        if 'cà chua' in name_lower or 'ớt' in name_lower:
            density = 4.0
        elif 'dưa' in name_lower or 'bầu' in name_lower or 'bí' in name_lower:
            density = 3.0
        elif 'dâu' in name_lower:
            density = 10.0
        elif 'xà lách' in name_lower:
            density = 12.0
        elif 'bắp' in name_lower or 'ngô' in name_lower:
            density = 5.0

    min_area_needed = round(quantity / density, 1)

    assigned_gh = get_user_assigned_greenhouse_id(request.user)
    if assigned_gh is False:
        return Response({
            "success": True,
            "data": {
                "suggestedAllocations": [],
                "allocatedBedsCount": 0,
                "totalAllocatedQuantity": 0,
                "remainingUnallocated": quantity,
                "recommendedDensity": density,
                "minAreaNeeded": min_area_needed
            }
        })

    gh_id = str(assigned_gh) if assigned_gh else request.GET.get('greenhouse')
    cage_id = request.GET.get('cage')

    query_filter = {"status": "empty"}
    if cage_id:
        try:
            query_filter["cage"] = ObjectId(cage_id)
        except Exception:
            pass

    empty_beds = list(Bed.objects(**query_filter))

    if gh_id and not cage_id:
        try:
            gh_obj_id = ObjectId(gh_id)
            empty_beds = [b for b in empty_beds if b.cage and b.cage.greenhouse and b.cage.greenhouse.id == gh_obj_id]
        except Exception:
            pass

    # Nếu các luống trống trong phạm vi chọn chưa đủ, tìm thêm ở các nhà kính khác (chỉ dành cho Admin/Manager)
    all_other_empty_beds = []
    total_available_capacity = sum(round((b.size or 20.0) * density) for b in empty_beds)

    if total_available_capacity < quantity and not assigned_gh:
        all_beds_all_gh = Bed.objects(status="empty")
        existing_ids = {str(b.id) for b in empty_beds}
        all_other_empty_beds = [b for b in all_beds_all_gh if str(b.id) not in existing_ids]

    suggested = []
    remaining_quantity = quantity

    beds_pool = empty_beds + all_other_empty_beds

    for b in beds_pool:
        if remaining_quantity <= 0:
            break
        bed_size = float(b.size or 20.0)
        max_cap = int(bed_size * density)
        if max_cap <= 0:
            max_cap = 50

        alloc_qty = min(remaining_quantity, max_cap)
        remaining_quantity -= alloc_qty

        cg = b.cage
        gh = cg.greenhouse if cg else None

        suggested.append({
            "bed": str(b.id),
            "bedName": b.name,
            "bedSize": bed_size,
            "cage": str(cg.id) if cg else None,
            "cageName": cg.name if cg else "",
            "greenhouse": str(gh.id) if gh else None,
            "greenhouseName": gh.name if gh else "",
            "density": density,
            "maxCapacity": max_cap,
            "suggestedQuantity": alloc_qty,
            "areaUsed": round(alloc_qty / density, 1)
        })

    is_sufficient = (remaining_quantity <= 0)

    return Response({
        "success": True,
        "quantity": quantity,
        "cropName": crop_obj.name if crop_obj else "Cây trồng",
        "recommendedDensity": density,
        "minAreaNeeded": min_area_needed,
        "isSufficient": is_sufficient,
        "unallocatedQuantity": max(0, remaining_quantity),
        "suggestedAllocations": suggested,
        "totalAllocated": quantity - max(0, remaining_quantity),
        "availableBedsCount": len(beds_pool)
    })


@api_view(['POST'])
@permission_classes([IsAuthenticatedMongoUser])
def record_harvest(request, id):
    """
    TC-CYC-009, TC-CYC-009A, TC-CYC-024:
    Ghi nhận sản lượng thu hoạch thực tế, đánh giá kết quả và hoàn thành vụ mùa.
    """
    if getattr(request.user, 'role', '') not in ['admin', 'manager', 'staff']:
        raise ApiError(403, "Yêu cầu quyền Kỹ thuật viên trở lên.")

    try:
        cycle = CropCycle.objects(id=ObjectId(id)).first()
    except Exception:
        raise ApiError(400, "ID vụ mùa không hợp lệ.")

    if not cycle:
        raise ApiError(404, "Không tìm thấy vụ trồng.")

    data = request.data
    actual_yield = data.get('actualYield')
    if actual_yield is None or str(actual_yield).strip() == '':
        raise ApiError(400, "Vui lòng nhập sản lượng thu hoạch thực tế trước khi hoàn thành vụ mùa.")

    try:
        ay_val = float(actual_yield)
        if ay_val <= 0:
            raise ApiError(400, "Sản lượng thu hoạch thực tế phải là số dương lớn hơn 0.")
    except ValueError:
        raise ApiError(400, "Sản lượng thu hoạch thực tế không hợp lệ.")

    now = datetime.datetime.utcnow()
    old_status = cycle.status
    cycle.actualYield = ay_val
    cycle.actualYieldDetails = data.get('actualYieldDetails') or []
    cycle.harvestRating = str(data.get('harvestRating', '')).strip()
    cycle.actualHarvestDate = parse_date(data.get('harvestDate')) or now
    cycle.actualEndDate = now
    cycle.completedAt = now
    cycle.status = CropCycleStatus.COMPLETED.value

    status_note = data.get('notes') or data.get('statusNote') or f"Hoàn thành thu hoạch: {ay_val} {cycle.yieldUnit or 'kg'}"
    _append_status_history(cycle, CropCycleStatus.COMPLETED.value, request.user, note=status_note)

    # Giải phóng và cập nhật trạng thái luống canh tác
    bed_map_unique = {}
    if cycle.allocations:
        for a in cycle.allocations:
            if a.bed and str(a.bed.id) not in bed_map_unique:
                bed_map_unique[str(a.bed.id)] = a.bed
    if cycle.bed and str(cycle.bed.id) not in bed_map_unique:
        bed_map_unique[str(cycle.bed.id)] = cycle.bed
    beds_to_update = list(bed_map_unique.values())

    for b in beds_to_update:
        b.status = BedStatus.HARVESTED.value
        b.growthStatus = GrowthStatus.NONE.value
        b.cropCycle = None
        if not b.historyLogs:
            b.historyLogs = []
        b.historyLogs.append({
            "crops": [str(c.id) for c in b.crops] if b.crops else ([str(cycle.crop.id)] if cycle.crop else []),
            "cropCycle": {
                "startDate": cycle.actualStartDate.isoformat() if cycle.actualStartDate else (cycle.plannedStartDate.isoformat() if cycle.plannedStartDate else now.isoformat()),
                "harvestDate": now.isoformat()
            },
            "status": "harvested",
            "note": f"Hoàn thành vụ trồng {cycle.name} ({cycle.cycleCode}). Sản lượng thực tế: {ay_val} {cycle.yieldUnit or 'kg'}.",
            "createdAt": now.isoformat()
        })
        b.crops = []
        b.save()
        try:
            broadcast("bed_updated", mongo_to_dict(b))
        except Exception:
            pass

    cycle.save()
    serialized = mongo_to_dict(cycle)

    target_y = float(cycle.targetYield or 0)
    completion_rate = round((ay_val / target_y) * 100, 1) if target_y > 0 else None
    diff_yield = round(ay_val - target_y, 2) if target_y > 0 else None
    serialized['completionRate'] = completion_rate
    serialized['diffYield'] = diff_yield

    broadcast("crop_cycle_updated", serialized)

    send_system_notification(
        title="Hoàn thành thu hoạch vụ mùa",
        message=f'Vụ mùa "{cycle.name}" ({cycle.cycleCode}) đã thu hoạch hoàn tất đạt {ay_val} {cycle.yieldUnit or "kg"}.',
        notif_type="harvest",
        severity="success",
        reference_id=str(cycle.id),
        reference_type="CropCycle",
        greenhouse_id=cycle.greenhouse,
        cage_id=cycle.cage,
        bed_id=cycle.bed
    )

    return Response({
        "success": True,
        "message": "Hoàn thành vụ mùa thành công.",
        "data": serialized,
        "completionRate": completion_rate,
        "diffYield": diff_yield
    })


@api_view(['POST'])
@permission_classes([IsAuthenticatedMongoUser])
def record_harvest_batch(request, id):
    """
    TC-HARV-005, TC-HARV-006, TC-HARV-008, TC-HARV-009, TC-HARV-013, TC-HARV-014, TC-HARV-015, TC-HARV-019, TC-HARV-020, TC-HARV-021, TC-HARV-022, TC-HARV-027:
    Ghi nhận một đợt thu hoạch nông sản cho vụ mùa (hỗ trợ nhiều đợt, tính hao hụt, cảnh báo >10%, phân loại A/B/C, ảnh minh chứng, nhân sự).
    """
    if getattr(request.user, 'role', '') not in ['admin', 'manager', 'staff']:
        raise ApiError(403, "Yêu cầu quyền Kỹ thuật viên trở lên.")

    try:
        cycle = CropCycle.objects(id=ObjectId(id)).first()
    except Exception:
        raise ApiError(400, "ID vụ mùa không hợp lệ.")
    if not cycle:
        raise ApiError(404, "Không tìm thấy vụ trồng.")

    data = request.data

    # 1. Validate ngày thu hoạch (TC-HARV-013)
    raw_date = data.get('harvestDate')
    if not raw_date:
        harvest_date = datetime.date.today()
    else:
        parsed_dt = parse_date(raw_date)
        if not parsed_dt:
            raise ApiError(400, "Ngày thu hoạch không hợp lệ.")
        harvest_date = parsed_dt.date() if isinstance(parsed_dt, datetime.datetime) else parsed_dt

    today = datetime.date.today()
    if harvest_date > today:
        raise ApiError(400, "Ngày thu hoạch thực tế không thể lớn hơn ngày hiện tại.")

    # 2. Validate khối lượng tổng trước hao hụt (TC-HARV-014)
    raw_total_yield = data.get('totalYield', data.get('total_yield_kg', data.get('actualYield')))
    if raw_total_yield is None or str(raw_total_yield).strip() == '':
        raise ApiError(400, "Sản lượng thu hoạch phải là số dương lớn hơn 0 kg.")
    try:
        total_yield = float(raw_total_yield)
        if total_yield <= 0:
            raise ApiError(400, "Sản lượng thu hoạch phải là số dương lớn hơn 0 kg.")
    except (ValueError, TypeError):
        raise ApiError(400, "Sản lượng thu hoạch phải là số dương lớn hơn 0 kg.")

    # 3. Validate khối lượng hao hụt & tính tỷ lệ (TC-HARV-005)
    raw_waste = data.get('wasteYield', data.get('waste_kg', 0))
    try:
        waste_yield = float(raw_waste or 0)
        if waste_yield < 0:
            raise ApiError(400, "Khối lượng hao hụt không được là số âm.")
        if waste_yield > total_yield:
            raise ApiError(400, "Khối lượng hao hụt không được lớn hơn tổng sản lượng thu hoạch.")
    except (ValueError, TypeError):
        raise ApiError(400, "Khối lượng hao hụt không hợp lệ.")

    waste_rate = round((waste_yield / total_yield) * 100, 1)
    net_yield = round(total_yield - waste_yield, 2)

    # 4. Phân loại phẩm cấp A/B/C (TC-HARV-006, TC-HARV-022)
    is_graded = bool(data.get('isGraded', False))
    grade_a = float(data.get('gradeA', data.get('grade_a_kg', 0)) or 0)
    grade_b = float(data.get('gradeB', data.get('grade_b_kg', 0)) or 0)
    grade_c = float(data.get('gradeC', data.get('grade_c_kg', 0)) or 0)

    if is_graded:
        if grade_a < 0 or grade_b < 0 or grade_c < 0:
            raise ApiError(400, "Khối lượng từng phẩm cấp phải lớn hơn hoặc bằng 0.")
        graded_total = grade_a + grade_b + grade_c
        if abs(graded_total - net_yield) > 0.05:
            raise ApiError(400, f"Tổng khối lượng các phẩm cấp ({round(graded_total, 2)} kg) phải khớp với khối lượng thành phẩm sau hao hụt ({net_yield} kg).")

    # 5. Kiểm tra quan hệ luống và nhà kính (TC-HARV-021, TC-HARV-019)
    bed_id = data.get('bed') or data.get('bedId')
    bed_obj = None
    if bed_id:
        try:
            bed_obj = Bed.objects(id=ObjectId(bed_id)).first()
        except Exception:
            pass
        if not bed_obj:
            raise ApiError(400, "Không tìm thấy luống canh tác được chỉ định.")

        valid_bed_ids = set()
        if cycle.bed:
            valid_bed_ids.add(str(cycle.bed.id))
        if cycle.allocations:
            for alloc in cycle.allocations:
                if alloc.bed:
                    valid_bed_ids.add(str(alloc.bed.id))

        if valid_bed_ids and str(bed_obj.id) not in valid_bed_ids:
            raise ApiError(400, "Luống thu hoạch không thuộc vụ mùa đã chọn.")
    else:
        bed_obj = cycle.bed

    gh_obj = cycle.greenhouse
    if bed_obj and bed_obj.cage and getattr(bed_obj.cage, 'greenhouse', None):
        gh_obj = bed_obj.cage.greenhouse

    # 6. Người phụ trách, người giám sát & đội nhân công (TC-HARV-009, TC-HARV-020)
    responsible_staff = None
    if gh_obj and getattr(gh_obj, 'operator', None):
        op = gh_obj.operator
        if isinstance(op, (list, tuple)) or hasattr(op, '__iter__'):
            responsible_staff = op[0] if len(op) > 0 else None
        else:
            responsible_staff = op

    supervisor_id = data.get('supervisorId') or data.get('supervisor')
    supervisor_user = None
    if supervisor_id:
        try:
            supervisor_user = User.objects(id=ObjectId(supervisor_id)).first()
        except Exception:
            pass
    if not supervisor_user:
        supervisor_user = request.user

    harvest_team = data.get('harvestTeam', [])
    if isinstance(harvest_team, str):
        harvest_team = [x.strip() for x in harvest_team.split(',') if x.strip()]

    proof_images = data.get('proofImages', [])
    if isinstance(proof_images, str):
        proof_images = [proof_images]

    now = datetime.datetime.utcnow()
    batches = cycle.harvestBatches or []
    batch_idx = len(batches) + 1
    batch_code = f"HARV-{cycle.cycleCode}-{batch_idx:02d}"

    new_batch = {
        "batchId": batch_code,
        "harvestDate": harvest_date.isoformat(),
        "totalYield": total_yield,
        "wasteYield": waste_yield,
        "wasteRate": waste_rate,
        "netYield": net_yield,
        "isGraded": is_graded,
        "gradeA": grade_a if is_graded else net_yield,
        "gradeB": grade_b if is_graded else 0.0,
        "gradeC": grade_c if is_graded else 0.0,
        "bedId": str(bed_obj.id) if bed_obj else None,
        "bedName": bed_obj.name if bed_obj else "Luống chung",
        "greenhouseId": str(gh_obj.id) if gh_obj else None,
        "greenhouseName": gh_obj.name if gh_obj else "Nhà kính",
        "responsibleStaffId": str(responsible_staff.id) if (responsible_staff and hasattr(responsible_staff, 'id')) else None,
        "responsibleStaffName": getattr(responsible_staff, 'name', None) or getattr(responsible_staff, 'fullName', None) or "Chưa được phân công",
        "supervisorId": str(supervisor_user.id) if supervisor_user else None,
        "supervisorName": supervisor_user.name if supervisor_user else getattr(request.user, 'name', 'Quản lý'),
        "harvestTeam": harvest_team,
        "proofImages": proof_images,
        "notes": data.get('notes', ''),
        "harvestRating": data.get('harvestRating', 'Tốt'),
        "containersCount": int(data.get('containersCount', 0) or 0),
        "tareWeight": float(data.get('tareWeight', 0) or 0),
        "status": "VALID",
        "cancelledAt": None,
        "cancelledBy": None,
        "cancelledByName": None,
        "cancellationReason": None,
        "packagedQuantity": 0.0,
        "createdAt": now.isoformat(),
    }

    if not cycle.harvestBatches:
        cycle.harvestBatches = []
    cycle.harvestBatches.append(new_batch)

    valid_batches = [b for b in cycle.harvestBatches if b.get('status') == 'VALID']
    total_accumulated_net = sum(float(b.get('netYield', 0)) for b in valid_batches)
    cycle.actualYield = round(total_accumulated_net, 2)
    cycle.actualHarvestDate = datetime.datetime.combine(harvest_date, datetime.time.min)

    if cycle.status == CropCycleStatus.ACTIVE.value:
        cycle.status = CropCycleStatus.HARVESTING.value
        cycle.harvestedAt = now
        cycle.stage = CropCycleStage.THU_HOACH.value

    cycle.save()

    target_y = float(cycle.targetYield or 0)
    completion_rate = round((total_accumulated_net / target_y) * 100, 1) if target_y > 0 else 100.0
    diff_yield = round(total_accumulated_net - target_y, 2) if target_y > 0 else 0.0

    serialized = mongo_to_dict(cycle)
    serialized['completionRate'] = completion_rate
    serialized['diffYield'] = diff_yield

    broadcast("crop_cycle_updated", serialized)

    return Response({
        "success": True,
        "message": f"Ghi nhận đợt thu hoạch {batch_code} ({net_yield} kg) thành công!",
        "data": new_batch,
        "cycle": serialized,
        "completionRate": completion_rate,
        "diffYield": diff_yield,
        "wasteRate": waste_rate,
        "isWasteExceeded": waste_rate > 10.0
    })


@api_view(['POST'])
@permission_classes([IsAuthenticatedMongoUser])
def cancel_harvest_batch(request, id, batch_id):
    """
    TC-HARV-016, TC-HARV-023:
    Hủy đợt thu hoạch ghi nhầm số cân kèm lý do bắt buộc và hoàn tác sản lượng vụ mùa.
    """
    if getattr(request.user, 'role', '') not in ['admin', 'manager', 'staff']:
        raise ApiError(403, "Yêu cầu quyền Kỹ thuật viên trở lên.")

    try:
        cycle = CropCycle.objects(id=ObjectId(id)).first()
    except Exception:
        raise ApiError(400, "ID vụ mùa không hợp lệ.")
    if not cycle:
        raise ApiError(404, "Không tìm thấy vụ trồng.")

    reason = request.data.get('reason', '').strip()
    if not reason:
        raise ApiError(400, "Vui lòng nhập lý do hủy đợt thu hoạch.")

    batches = cycle.harvestBatches or []
    target_batch = None
    for b in batches:
        if b.get('batchId') == batch_id:
            target_batch = b
            break

    if not target_batch:
        raise ApiError(404, f"Không tìm thấy đợt thu hoạch {batch_id}.")

    if target_batch.get('status') == 'CANCELLED':
        raise ApiError(400, "Đợt thu hoạch này đã bị hủy trước đó.")

    if float(target_batch.get('packagedQuantity', 0)) > 0:
        raise ApiError(400, "Đợt thu hoạch này đã được chuyển một phần sang đóng gói sản phẩm trong kho. Không thể hủy.")

    now = datetime.datetime.utcnow()
    target_batch['status'] = 'CANCELLED'
    target_batch['cancelledAt'] = now.isoformat()
    target_batch['cancelledBy'] = str(request.user.id)
    target_batch['cancelledByName'] = getattr(request.user, 'name', 'Quản lý')
    target_batch['cancellationReason'] = reason

    valid_batches = [b for b in batches if b.get('status') == 'VALID']
    total_accumulated_net = sum(float(b.get('netYield', 0)) for b in valid_batches)
    cycle.actualYield = round(total_accumulated_net, 2)
    cycle.harvestBatches = batches
    cycle.save()

    target_y = float(cycle.targetYield or 0)
    completion_rate = round((total_accumulated_net / target_y) * 100, 1) if target_y > 0 else 100.0
    diff_yield = round(total_accumulated_net - target_y, 2) if target_y > 0 else 0.0

    serialized = mongo_to_dict(cycle)
    serialized['completionRate'] = completion_rate
    serialized['diffYield'] = diff_yield

    broadcast("crop_cycle_updated", serialized)

    return Response({
        "success": True,
        "message": f"Đã hủy đợt thu hoạch {batch_id} thành công và hoàn tác sản lượng vụ mùa.",
        "data": target_batch,
        "cycle": serialized,
        "completionRate": completion_rate,
        "diffYield": diff_yield
    })


@api_view(['GET'])
@permission_classes([IsAuthenticatedMongoUser])
def get_harvest_handover(request, id, batch_id):
    """
    TC-HARV-017:
    Lấy thông tin biên bản bàn giao nông sản từ vườn vào kho chuẩn VietGAP.
    """
    try:
        cycle = CropCycle.objects(id=ObjectId(id)).first()
    except Exception:
        raise ApiError(400, "ID vụ mùa không hợp lệ.")
    if not cycle:
        raise ApiError(404, "Không tìm thấy vụ trồng.")

    batches = cycle.harvestBatches or []
    target_batch = None
    for b in batches:
        if b.get('batchId') == batch_id:
            target_batch = b
            break

    if not target_batch:
        raise ApiError(404, f"Không tìm thấy đợt thu hoạch {batch_id}.")

    handover_data = {
        "farmName": "Nông trại GHGreenhouseFarm",
        "batchId": target_batch.get('batchId'),
        "cropName": cycle.crop.name if cycle.crop else "Nông sản",
        "variety": cycle.variety or "F1",
        "cycleCode": cycle.cycleCode,
        "cycleName": cycle.name,
        "greenhouseName": target_batch.get('greenhouseName', 'Nhà kính'),
        "bedName": target_batch.get('bedName', 'Luống canh tác'),
        "harvestDate": target_batch.get('harvestDate'),
        "handoverTime": target_batch.get('createdAt'),
        "containersCount": target_batch.get('containersCount', 0),
        "totalYield": target_batch.get('totalYield', 0),
        "tareWeight": target_batch.get('tareWeight', 0),
        "netYield": target_batch.get('netYield', 0),
        "wasteYield": target_batch.get('wasteYield', 0),
        "wasteRate": target_batch.get('wasteRate', 0),
        "grades": {
            "isGraded": target_batch.get('isGraded', False),
            "gradeA": target_batch.get('gradeA', 0),
            "gradeB": target_batch.get('gradeB', 0),
            "gradeC": target_batch.get('gradeC', 0),
        },
        "deliveredBy": target_batch.get('supervisorName') or getattr(request.user, 'name', 'Kỹ thuật viên vườn'),
        "receivedBy": getattr(request.user, 'name', 'Thủ kho tiếp nhận'),
        "notes": target_batch.get('notes', ''),
        "status": target_batch.get('status', 'VALID')
    }

    return Response({
        "success": True,
        "data": handover_data
    })


@api_view(['POST'])
@permission_classes([IsAuthenticatedMongoUser])
def add_growth_log(request, id):
    """
    TC-CYC-025 / Growth Log: Thêm ghi chép nhật ký sinh trưởng thực tế cho vụ mùa.
    """
    try:
        cycle = CropCycle.objects(id=ObjectId(id)).first()
    except Exception:
        raise ApiError(400, "ID vụ mùa không hợp lệ.")
    if not cycle:
        raise ApiError(404, "Không tìm thấy vụ trồng.")

    data = request.data
    stage_name = data.get('stageName') or "Giai đoạn sinh trưởng"
    condition = data.get('condition') or data.get('description') or ""
    image_url = data.get('imageUrl') or ""
    now = datetime.datetime.utcnow()

    start_dt = cycle.actualStartDate or cycle.plannedStartDate or cycle.createdAt
    days_since_start = max(0, (now - start_dt).days) if start_dt else 0

    log_entry = {
        "id": f"log_{int(now.timestamp())}_{int(time.time() * 1000) % 1000}",
        "loggedAt": now.isoformat(),
        "stageName": stage_name,
        "daysSinceStart": days_since_start,
        "condition": condition,
        "imageUrl": image_url,
        "loggedBy": str(request.user.id) if hasattr(request.user, 'id') else "",
        "loggedByName": getattr(request.user, 'name', 'Kỹ thuật viên'),
        "notes": data.get('notes', '')
    }
    if cycle.growthLogs is None:
        cycle.growthLogs = []
    cycle.growthLogs.append(log_entry)
    cycle.save()

    serialized = mongo_to_dict(cycle)
    broadcast("crop_cycle_updated", serialized)
    return Response({
        "success": True,
        "message": "Đã thêm nhật ký sinh trưởng thành công.",
        "data": log_entry
    }, status=status.HTTP_201_CREATED)


@api_view(['POST', 'PUT'])
@permission_classes([IsAuthenticatedMongoUser])
def update_growth_stage_images(request, id):
    """
    TC-CYC-027: Lưu và cập nhật hình ảnh minh họa cho các giai đoạn phát triển của vụ mùa.
    """
    try:
        cycle = CropCycle.objects(id=ObjectId(id)).first()
    except Exception:
        raise ApiError(400, "ID vụ mùa không hợp lệ.")
    if not cycle:
        raise ApiError(404, "Không tìm thấy vụ trồng.")

    data = request.data
    stage_idx = int(data.get('stageIndex', 1))
    stage_name = data.get('stageName') or f"Giai đoạn {stage_idx}"
    image_url = data.get('imageUrl')
    note = data.get('note', '')
    now = datetime.datetime.utcnow().isoformat()

    current_images = cycle.growthStageImages or []
    updated = False
    new_images = []
    for img in current_images:
        if img.get('stageIndex') == stage_idx:
            new_images.append({
                "stageIndex": stage_idx,
                "stageName": stage_name,
                "imageUrl": image_url or img.get('imageUrl'),
                "note": note or img.get('note'),
                "uploadedAt": now
            })
            updated = True
        else:
            new_images.append(img)

    if not updated:
        new_images.append({
            "stageIndex": stage_idx,
            "stageName": stage_name,
            "imageUrl": image_url,
            "note": note,
            "uploadedAt": now
        })

    cycle.growthStageImages = new_images
    cycle.save()

    serialized = mongo_to_dict(cycle)
    broadcast("crop_cycle_updated", serialized)
    return Response({
        "success": True,
        "message": "Cập nhật ảnh giai đoạn phát triển thành công.",
        "data": cycle.growthStageImages
    })

