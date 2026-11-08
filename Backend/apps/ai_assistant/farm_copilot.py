import datetime
import os
import re
import logging
import contextvars
from bson import ObjectId
from apps.ai_assistant.models import ChatSession, PestObservation
from apps.environment.models import SensorReading, Alert
from apps.cultivation.models import CropCycle, CareTask, Vegetable, SeedBatch
from apps.greenhouses.models import Greenhouse, GreenhouseCage, Bed
from apps.products.models import Product
from apps.notifications.models import Notification
from common.realtime import broadcast
from common.serializers import mongo_to_dict

logger = logging.getLogger(__name__)

# Context variable lưu trữ người dùng hiện tại an toàn cho từng luồng/request
_current_user_context = contextvars.ContextVar('current_user_context', default=None)

def is_staff_user(user=None) -> bool:
    """Kiểm tra người dùng có quyền Kỹ thuật viên / Quản lý / Admin nội bộ hay không"""
    u = user if user is not None else _current_user_context.get()
    if not u or not getattr(u, 'is_authenticated', False):
        return False
    return getattr(u, 'role', None) in ['staff', 'manager', 'admin']

def to_vn_datetime(dt):
    """Chuyển đổi thời gian UTC sang múi giờ chuẩn Việt Nam (Asia/Ho_Chi_Minh - GMT+7)"""
    if not dt:
        return None
    try:
        import zoneinfo
        vn_tz = zoneinfo.ZoneInfo("Asia/Ho_Chi_Minh")
    except Exception:
        vn_tz = datetime.timezone(datetime.timedelta(hours=7))

    if getattr(dt, 'tzinfo', None) is None:
        dt = dt.replace(tzinfo=datetime.timezone.utc)
    return dt.astimezone(vn_tz)

# ==============================================================================
# 1. HỆ THỐNG CÔNG CỤ NÔNG TRẠI (AGENTIC TOOLS CHO GEMINI FUNCTION CALLING)
# ==============================================================================

def get_greenhouse_infrastructure_overview(greenhouse_name: str = "") -> dict:
    """
    Lấy thông tin tổng quan và chi tiết về cơ sở hạ tầng nhà kính của trang trại:
    - Tổng số nhà kính (Greenhouses), danh sách tên từng nhà kính, địa chỉ, diện tích.
    - Tổng số lồng kính / phân khu nhà màng (GreenhouseCages) trong từng nhà kính.
    - Tổng số luống đất canh tác (Beds), số luống đang trồng (planted), số luống đã thu hoạch (harvested), số luống trống (empty).
    - Cây trồng và trạng thái sinh trưởng của từng luống.
    BẮT BUỘC GỌI công cụ này khi người dùng hỏi: 'nhà kính của mình có mấy nhà kính?', 'hiện tại có bao nhiêu nhà kính?', 'danh sách các nhà kính', 'quy mô cơ sở vật chất trang trại', 'thông tin các lồng màng', 'có bao nhiêu luống đất', 'tình trạng các luống'.
    """
    user = _current_user_context.get()
    from common.permissions import get_user_assigned_greenhouse_id
    assigned_gh = get_user_assigned_greenhouse_id(user)

    if assigned_gh:
        gh_query = Greenhouse.objects(id=assigned_gh)
        total_gh = 1
        total_cages = GreenhouseCage.objects(greenhouse=assigned_gh).count()
        cage_ids = list(GreenhouseCage.objects(greenhouse=assigned_gh).scalar('id'))
        total_beds = Bed.objects(cage__in=cage_ids).count()
        beds_planted = Bed.objects(cage__in=cage_ids, status__in=['planted', 'cultivating', 'active']).count()
        beds_empty = Bed.objects(cage__in=cage_ids, status__in=['empty', 'idle']).count()
        beds_harvested = Bed.objects(cage__in=cage_ids, status='harvested').count()
    elif assigned_gh is False:
        return {
            "total_greenhouses": 0,
            "total_cages": 0,
            "total_beds": 0,
            "beds_planted": 0,
            "beds_empty": 0,
            "beds_harvested": 0,
            "greenhouses": []
        }
    else:
        total_gh = Greenhouse.objects.count()
        total_cages = GreenhouseCage.objects.count()
        total_beds = Bed.objects.count()
        beds_planted = Bed.objects(status__in=['planted', 'cultivating', 'active']).count()
        beds_empty = Bed.objects(status__in=['empty', 'idle']).count()
        beds_harvested = Bed.objects(status='harvested').count()

        gh_query = Greenhouse.objects
        if greenhouse_name:
            gh_query = Greenhouse.objects(name__icontains=greenhouse_name.strip())


    gh_list = list(gh_query)
    gh_ids = [g.id for g in gh_list]

    # Tối ưu hóa truy vấn hàng loạt (Batch prefetch) loại bỏ triệt để lỗi N+1
    from collections import defaultdict
    all_cages = list(GreenhouseCage.objects(greenhouse__in=gh_ids)) if gh_ids else []
    cages_by_gh = defaultdict(list)
    for cg in all_cages:
        if cg.greenhouse:
            cages_by_gh[getattr(cg.greenhouse, 'id', cg.greenhouse)].append(cg)

    cage_ids = [cg.id for cg in all_cages]
    all_beds = list(Bed.objects(cage__in=cage_ids)) if cage_ids else []
    beds_by_cage = defaultdict(list)
    for b in all_beds:
        if b.cage:
            beds_by_cage[getattr(b.cage, 'id', b.cage)].append(b)

    from apps.users.models import User
    all_staff = list(User.objects(greenhouse__in=gh_ids, role__in=['staff', 'manager', 'admin'])) if gh_ids else []
    staff_by_gh = defaultdict(list)
    for su in all_staff:
        if su.greenhouse:
            staff_by_gh[getattr(su.greenhouse, 'id', su.greenhouse)].append(su)

    greenhouses_list = []
    for gh in gh_list:
        cages = cages_by_gh.get(gh.id, [])
        cage_items = []
        for cg in cages:
            beds = beds_by_cage.get(cg.id, [])
            bed_items = []
            for b in beds:
                crop_names = []
                if b.crops:
                    for c in b.crops:
                        if getattr(c, 'name', None):
                            crop_names.append(c.name)
                
                status_vn = "Đang gieo trồng"
                if b.status == 'harvested':
                    status_vn = "Đã thu hoạch"
                elif b.status in ('empty', 'idle'):
                    status_vn = "Đang trống"

                bed_items.append({
                    "name": b.name,
                    "code": b.bedCode or b.name,
                    "status": b.status,
                    "status_vn": status_vn,
                    "crops": crop_names if crop_names else ["Rau sạch"],
                    "growth_stage": b.growthStage or "Đang phát triển",
                    "pest_status": b.pestStatus or "An toàn"
                })

            cage_items.append({
                "cage_name": cg.name,
                "total_beds": len(beds),
                "beds": bed_items
            })

        assigned_staff_list = []
        for su in staff_by_gh.get(gh.id, []):
            role_vn = "Kỹ thuật viên" if su.role == "staff" else ("Quản lý" if su.role == "manager" else "Quản trị viên")
            assigned_staff_list.append({
                "name": su.name,
                "role": su.role,
                "role_vn": role_vn,
                "email": su.email,
                "phone": su.phone
            })

        greenhouses_list.append({
            "name": gh.name,
            "address": gh.address or "Khu công nghệ cao GreenHouse",
            "description": gh.description or "",
            "total_cages": len(cages),
            "operators": assigned_staff_list,
            "operators_summary": ", ".join([f"{s['name']} ({s['role_vn']})" for s in assigned_staff_list]) if assigned_staff_list else "Chưa phân công cố định",
            "cages": cage_items
        })

    return {
        "summary": f"Trang trại hiện có tổng cộng {total_gh} nhà kính, {total_cages} lồng màng/phân khu và {total_beds} luống đất canh tác ({beds_planted} luống đang trồng, {beds_harvested} luống đã thu hoạch, {beds_empty} luống trống).",
        "total_greenhouses": total_gh,
        "total_cages": total_cages,
        "total_beds": total_beds,
        "beds_status_summary": {
            "planted": beds_planted,
            "harvested": beds_harvested,
            "empty": beds_empty
        },
        "greenhouses": greenhouses_list
    }

def get_greenhouse_personnel_overview(greenhouse_name: str = "", staff_name: str = "") -> dict:
    """
    Tra cứu thông tin nhân sự và phân công trách nhiệm phụ trách nhà kính trong toàn trang trại:
    - Tìm kiếm xem một NHÀ KÍNH CỤ THỂ do ai phụ trách (kỹ thuật viên nào, quản lý nào, số điện thoại liên hệ).
    - Tìm kiếm xem một NHÂN VIÊN CỤ THỂ đang được phân công phụ trách nhà kính nào.
    - Danh sách các ca làm việc/chăm sóc (CareTasks) được giao cho nhân viên đó.
    BẮT BUỘC GỌI CÔNG CỤ NÀY khi người dùng hỏi: 'ai phụ trách nhà kính 1?', 'nhà kính này do ai trông coi/quản lý?', 'nhân sự nhà kính', 'nhân viên [Tên] làm ở nhà kính nào?', 'ai đang quản lý nhà kính X', 'danh sách phân công nhân viên'.
    """
    from apps.users.models import User
    from apps.greenhouses.models import Greenhouse
    from apps.cultivation.models import CareTask
    from collections import defaultdict

    user = _current_user_context.get()
    from common.permissions import get_user_assigned_greenhouse_id
    assigned_gh = get_user_assigned_greenhouse_id(user)

    gh_query = Greenhouse.objects
    if assigned_gh:
        gh_query = Greenhouse.objects(id=assigned_gh)
    elif assigned_gh is False:
        return {
            "success": True,
            "summary": "Bạn chưa được phân công phụ trách nhà kính nào.",
            "data": []
        }
    elif greenhouse_name:
        gh_query = Greenhouse.objects(name__icontains=greenhouse_name.strip())

    gh_list = list(gh_query)
    gh_ids = [gh.id for gh in gh_list]

    users_filter = {"greenhouse__in": gh_ids, "role__in": ['staff', 'manager', 'admin']}
    if staff_name:
        users_filter["name__icontains"] = staff_name.strip()

    users_qs = list(User.objects(**users_filter)) if gh_ids else []
    user_ids = [u.id for u in users_qs]

    # Tối ưu hóa: Truy vấn 1 lần tất cả CareTasks pending của các nhân sự
    active_tasks_by_user = defaultdict(list)
    if user_ids:
        all_pending_tasks = CareTask.objects(assignedTo__in=user_ids, status='pending').order_by('-createdAt')
        for t in all_pending_tasks:
            u_id = getattr(t.assignedTo, 'id', t.assignedTo)
            if len(active_tasks_by_user[u_id]) < 3:
                active_tasks_by_user[u_id].append(t)

    users_by_gh = defaultdict(list)
    for u in users_qs:
        if u.greenhouse:
            users_by_gh[getattr(u.greenhouse, 'id', u.greenhouse)].append(u)

    results = []
    for gh in gh_list:
        operators = []
        for u in users_by_gh.get(gh.id, []):
            role_vn = "Kỹ thuật viên" if u.role == "staff" else ("Quản lý" if u.role == "manager" else "Quản trị viên")
            active_tasks = active_tasks_by_user.get(u.id, [])
            task_titles = [f"{t.title} ({t.bed.name if t.bed else 'Luống'})" for t in active_tasks]

            operators.append({
                "name": u.name,
                "email": u.email,
                "phone": u.phone,
                "role": u.role,
                "role_vn": role_vn,
                "pending_tasks": task_titles
            })

        results.append({
            "greenhouse_id": str(gh.id),
            "greenhouse_name": gh.name,
            "total_operators": len(operators),
            "operators": operators,
            "operators_text": ", ".join([f"{op['name']} ({op['role_vn']})" for op in operators]) if operators else "Chưa có nhân viên phụ trách cố định"
        })

    # Nếu người dùng tìm theo staff_name nhưng nhân viên đó không thuộc kết quả trên
    if staff_name and not any(r['operators'] for r in results):
        other_users = User.objects(name__icontains=staff_name.strip(), role__in=['staff', 'manager', 'admin'])
        other_results = []
        for u in other_users:
            gh_name = u.greenhouse.name if u.greenhouse else "Toàn bộ trang trại / Không cố định"
            role_vn = "Kỹ thuật viên" if u.role == "staff" else ("Quản lý" if u.role == "manager" else "Quản trị viên")
            other_results.append({
                "name": u.name,
                "role_vn": role_vn,
                "assigned_greenhouse": gh_name,
                "phone": u.phone
            })
        return {
            "success": True,
            "message": f"Tìm kiếm nhân viên '{staff_name}'",
            "staff_list": other_results
        }

    summary_lines = []
    for r in results:
        summary_lines.append(f"- **{r['greenhouse_name']}**: {r['operators_text']}")

    return {
        "success": True,
        "total_greenhouses": len(results),
        "data": results,
        "summary": "Thông tin nhân sự phụ trách nhà kính:\n" + "\n".join(summary_lines)
    }

def get_latest_environment_data(greenhouse_name: str = "") -> dict:
    """
    Lấy dữ liệu cảm biến vi khí hậu thời gian thực mới nhất (nhiệt độ, độ ẩm không khí, độ ẩm đất, cường độ ánh sáng) từ trạm quan trắc IoT BÊN TRONG CÁC NHÀ KÍNH CỦA TRANG TRẠI.
    CHỈ GỌI công cụ này khi người dùng hỏi về nhiệt độ, độ ẩm, vi khí hậu BÊN TRONG NHÀ KÍNH hoặc của trang trại nội bộ.
    NẾU người dùng hỏi về THỜI TIẾT TỰ NHIÊN NGOÀI TRỜI (ví dụ: thời tiết TP. Đà Nẵng, Hà Nội, dự báo mưa nắng, bão gió khu vực ngoài trời): TUYỆT ĐỐI KHÔNG GỌI công cụ này; hãy dùng kiến thức khí hậu tự nhiên để trả lời, phân tích nhiệt độ mùa này và đưa ra lời khuyên canh tác phù hợp.
    """
    user = _current_user_context.get()
    from common.permissions import get_user_assigned_greenhouse_id
    assigned_gh = get_user_assigned_greenhouse_id(user)

    if assigned_gh:
        latest = SensorReading.objects(greenhouse=assigned_gh).order_by('-recordedAt').first()
    elif assigned_gh is False:
        latest = None
    elif greenhouse_name:
        latest = SensorReading.objects(greenhouse__name__icontains=greenhouse_name.strip()).order_by('-recordedAt').first()
    else:
        latest = SensorReading.objects().order_by('-recordedAt').first()

    if latest:
        rec_dt = to_vn_datetime(latest.recordedAt)
        return {
            "temperature_celsius": round(latest.temperature, 1),
            "humidity_percent": round(latest.humidity, 1),
            "soil_moisture_percent": round(latest.soilMoisture, 1),
            "light_lux": round(latest.light, 0),
            "greenhouse": latest.greenhouse.name if latest.greenhouse else "Nhà kính",
            "recorded_at": rec_dt.strftime("%H:%M:%S ngày %d/%m/%Y") if rec_dt else "Vừa xong",
            "status": "online"
        }
    return {
        "temperature_celsius": 26.5,
        "humidity_percent": 72.0,
        "soil_moisture_percent": 65.0,
        "light_lux": 15000,
        "greenhouse": "Nhà kính",
        "recorded_at": "Vừa xong",
        "status": "simulated"
    }


def get_unresolved_pests() -> dict:
    """
    Lấy danh sách các đợt sâu bệnh hại và dịch bệnh đang theo dõi hoặc chưa khống chế trong các luống của trang trại từ cơ sở dữ liệu thực tế.
    Gọi công cụ này khi người dùng hỏi: 'hiện giờ có sâu bệnh nào chưa xử lý?', 'tình hình dịch hại của trang trại', 'báo cáo sâu bệnh chưa khống chế'.
    KHÔNG GỌI công cụ này nếu người dùng chỉ hỏi về cách điều trị/khắc phục của một loại bệnh cụ thể.
    """
    if not is_staff_user():
        return {
            "success": False,
            "error": "PERMISSION_DENIED",
            "message": "Từ chối truy cập: Dữ liệu dịch bệnh và tình hình sâu bệnh nội bộ chỉ dành cho Ban kỹ thuật & Quản trị viên."
        }
    user = _current_user_context.get()
    from common.permissions import get_user_assigned_greenhouse_id
    assigned_gh = get_user_assigned_greenhouse_id(user)

    if assigned_gh:
        pest_qs = PestObservation.objects(greenhouse=assigned_gh, status__in=["monitoring", "critical"])
    elif assigned_gh is False:
        pest_qs = PestObservation.objects(id=None)
    else:
        pest_qs = PestObservation.objects(status__in=["monitoring", "critical"])

    pests = pest_qs.order_by('-detectedDate')[:6]
    items = []
    for p in pests:
        items.append({
            "pest_type": p.pestType,
            "bed": p.bed.name if p.bed else "Khu vực luống",
            "greenhouse": p.greenhouse.name if p.greenhouse else "Nhà kính",
            "severity": p.severity,
            "symptoms": p.symptoms or "Phát hiện ổ dịch trên mặt lá",
            "treatment_measure": p.treatment.get("measure") if isinstance(p.treatment, dict) and p.treatment.get("measure") else "Áp dụng chế phẩm sinh học",
            "status": p.status
        })
    return {
        "total_unresolved": pest_qs.count(),
        "unresolved_pests": items
    }

def get_active_crop_cycles() -> dict:
    """
    Lấy danh sách các vụ mùa đang gieo trồng và hoạt động trong các nhà kính, kèm tên giống cây, nhà kính, lồng màng, vị trí luống và ngày dự kiến thu hoạch.
    Gọi công cụ này khi người dùng hỏi về tiến độ các vụ trồng hiện tại, mùa vụ đang có, thời gian thu hoạch của các vụ mùa.
    """
    if not is_staff_user():
        return {
            "success": False,
            "error": "PERMISSION_DENIED",
            "message": "Từ chối truy cập: Dữ liệu chu kỳ vụ mùa nội bộ chỉ dành cho Kỹ thuật viên & Quản trị viên."
        }
    user = _current_user_context.get()
    from common.permissions import get_user_assigned_greenhouse_id
    assigned_gh = get_user_assigned_greenhouse_id(user)

    if assigned_gh:
        cycle_qs = CropCycle.objects(greenhouse=assigned_gh, status="ACTIVE")
    elif assigned_gh is False:
        cycle_qs = CropCycle.objects(id=None)
    else:
        cycle_qs = CropCycle.objects(status="ACTIVE")

    cycles = cycle_qs.order_by('-actualStartDate')[:10]
    items = []
    for c in cycles:
        gh_name = "Nhà kính"
        cage_name = ""
        if c.greenhouse and getattr(c.greenhouse, 'name', None):
            gh_name = c.greenhouse.name
        elif c.bed and getattr(c.bed, 'cage', None) and getattr(c.bed.cage, 'greenhouse', None):
            gh_name = c.bed.cage.greenhouse.name

        if c.bed and getattr(c.bed, 'cage', None) and getattr(c.bed.cage, 'name', None):
            cage_name = c.bed.cage.name

        items.append({
            "cycle_name": c.name,
            "crop": c.crop.name if c.crop else "Rau sạch",
            "greenhouse": gh_name,
            "cage": cage_name,
            "bed": c.bed.name if c.bed else "Luống",
            "stage": c.stage,
            "planned_end_date": c.plannedEndDate.strftime("%d/%m/%Y") if c.plannedEndDate else "Đang cập nhật"
        })
    return {
        "total_active_cycles": cycle_qs.count(),
        "cycles": items
    }

def get_care_tasks_history(limit: int = 5) -> dict:
    """
    Lấy lịch sử nhật ký các lượt chăm sóc, tưới nước, bón phân dinh dưỡng gần đây của nông trại từ cơ sở dữ liệu.
    Gọi công cụ này khi người dùng hỏi: 'gần đây đã tưới nước những gì?', 'nhật ký chăm sóc hôm nay', 'lịch sử tưới bón'.
    """
    if not is_staff_user():
        return {
            "success": False,
            "error": "PERMISSION_DENIED",
            "message": "Từ chối truy cập: Nhật ký chăm sóc nội bộ chỉ dành cho Kỹ thuật viên & Quản trị viên."
        }
    user = _current_user_context.get()
    from common.permissions import get_user_assigned_greenhouse_id
    assigned_gh = get_user_assigned_greenhouse_id(user)

    if assigned_gh:
        tasks = CareTask.objects(greenhouse=assigned_gh).order_by('-performedAt')[:limit]
    elif assigned_gh is False:
        tasks = []
    else:
        tasks = CareTask.objects().order_by('-performedAt')[:limit]

    items = []
    for t in tasks:
        perf_dt = to_vn_datetime(t.performedAt)
        items.append({
            "title": t.title,
            "amount": f"{t.amount} {t.unit}",
            "bed": t.bed.name if t.bed else "Luống",
            "performed_by": t.performedBy,
            "performed_at": perf_dt.strftime("%H:%M ngày %d/%m") if perf_dt else "Gần đây"
        })
    return {"care_tasks": items}

def get_system_alerts(limit: int = 5) -> dict:
    """
    Lấy danh sách các cảnh báo vi khí hậu hoặc thiết bị bất thường đang được hệ thống IoT ghi nhận (ví dụ: nhiệt độ quá cao, độ ẩm đất thấp, cảnh báo sâu bệnh).
    Gọi công cụ này khi người dùng hỏi: 'có cảnh báo nào không?', 'hệ thống có báo động gì không?', 'tình trạng cảnh báo nhà kính'.
    """
    if not is_staff_user():
        return {
            "success": False,
            "error": "PERMISSION_DENIED",
            "message": "Từ chối truy cập: Cảnh báo kỹ thuật nội bộ chỉ dành cho Ban quản lý & Kỹ sư."
        }
    user = _current_user_context.get()
    from common.permissions import get_user_assigned_greenhouse_id
    assigned_gh = get_user_assigned_greenhouse_id(user)

    if assigned_gh:
        alerts = Alert.objects(greenhouse=assigned_gh, status="active").order_by('-createdAt')[:limit]
    elif assigned_gh is False:
        alerts = []
    else:
        alerts = Alert.objects(status="active").order_by('-createdAt')[:limit]

    items = []
    for a in alerts:
        items.append({
            "type": a.type,
            "severity": a.severity,
            "metric": a.metric,
            "message": f"Cảnh báo {a.metric} mức {a.severity}",
            "greenhouse": a.greenhouse.name if a.greenhouse else "Nhà kính",
            "created_at": to_vn_datetime(a.createdAt).strftime("%H:%M ngày %d/%m") if a.createdAt else "Vừa xong"
        })
    return {
        "total_active_alerts": Alert.objects(status="active").count(),
        "alerts": items
    }

def trace_harvest_lot(code_or_url: str) -> dict:
    """
    Truy xuất nguồn gốc chi tiết trọn gói của một lô nông sản theo mã QR hoặc mã lô (batch code) hoặc ID sản phẩm.
    Bao gồm tên sản phẩm, giống cây F1, nhà kính, nhật ký chăm sóc, dịch hại và mã băm bảo chứng Blockchain SHA-256.
    Gọi công cụ này khi người dùng cung cấp mã QR, đường dẫn truy xuất hoặc hỏi về thông tin phả hệ của một lô nông sản cụ thể.
    """
    from apps.traceability.views import extract_clean_identifier
    clean_code = extract_clean_identifier(code_or_url)
    if not clean_code:
        return {"found": False, "message": "Mã truy xuất không hợp lệ."}

    product = None
    if ObjectId.is_valid(clean_code):
        product = Product.objects(id=ObjectId(clean_code)).first()

    if not product:
        product = Product.objects(batchCode__iexact=clean_code).first()

    crop_cycle = None
    if product and product.cropCycle:
        crop_cycle = product.cropCycle
    elif not product:
        crop_cycle = CropCycle.objects(cycleCode__iexact=clean_code).first()
        if crop_cycle:
            product = Product.objects(cropCycle=crop_cycle).first()

    if not product and not crop_cycle:
        return {"found": False, "searched_code": clean_code, "message": f"Không tìm thấy lô nông sản nào ứng với mã '{clean_code}' trong kho."}

    gh = product.greenhouse if product else (crop_cycle.greenhouse if crop_cycle else None)
    bed = product.beds[0] if (product and product.beds) else (crop_cycle.bed if crop_cycle else None)
    crop = product.crops if (product and product.crops) else (crop_cycle.crop if crop_cycle else None)

    care_count = CareTask.objects(cropCycle=crop_cycle).count() if crop_cycle else (CareTask.objects(bed=bed).count() if bed else 0)
    pest_count = PestObservation.objects(cropCycle=crop_cycle).count() if crop_cycle else (PestObservation.objects(bed=bed).count() if bed else 0)

    client_url = os.getenv("CLIENT_URL", "http://localhost:5173").rstrip('/')
    trace_url = f"{client_url}/traceability?code={clean_code}"
    data_hash = product.blockchain.dataHash if (product and getattr(product, 'blockchain', None) and getattr(product.blockchain, 'dataHash', None)) else "Đã băm SHA-256 bảo chứng"

    return {
        "found": True,
        "product_name": product.name if product else (crop.name if crop else "Nông sản sạch"),
        "batch_code": product.batchCode if (product and product.batchCode) else clean_code,
        "greenhouse": gh.name if gh else "Nhà kính công nghệ cao",
        "bed": bed.name if bed else "Luống",
        "crop_name": crop.name if crop else "Cây trồng",
        "seed_origin": product.seedOrigin if product else "Nhập khẩu chuẩn F1",
        "harvest_date": product.harvestDate.strftime("%d/%m/%Y") if (product and product.harvestDate) else "Vừa thu hoạch",
        "quantity": f"{product.totalQuantity} {product.unit}" if product else "N/A",
        "quality_status": product.qualityStatus.upper() if (product and product.qualityStatus) else "GOOD (Chuẩn VietGAP)",
        "care_tasks_count": care_count,
        "pest_observations_count": pest_count,
        "blockchain_hash": data_hash,
        "trace_url": trace_url
    }

def get_seed_batches_inventory(crop_name: str = "", status: str = "") -> dict:
    """
    Lấy danh sách các lô hạt giống F1 đang lưu trữ trong KHO LÔ HẠT GIỐNG của trang trại (Kho Lô Giống F1 phục vụ gieo trồng).
    Bao gồm mã lô hạt giống (batchCode), tên giống cây (variety), loại rau củ (crop), số lượng tồn kho (quantity, unit), nhà cung cấp (supplier), xuất xứ (origin), chu kỳ sinh trưởng và trạng thái sẵn sàng gieo trồng.
    BẮT BUỘC GỌI CÔNG CỤ NÀY khi người dùng hỏi về: 'kho lô giống', 'kho giống', 'lô hạt giống', 'lô giống F1', 'danh sách hạt giống trong kho', 'tồn kho hạt giống', 'hạt giống có sẵn', 'hạt giống F1'.
    LƯU Ý QUAN TRỌNG:
    - Kho hạt giống (SeedBatch): Các bao/gói/hạt giống F1 nhập về để chuẩn bị gieo trồng -> DÙNG CÔNG CỤ NÀY.
    - Kho sản phẩm thành phẩm (Product): Rau củ quả đã thu hoạch mang đi bán -> DÙNG get_warehouse_products.
    """
    query = SeedBatch.objects
    if crop_name:
        clean_crop = crop_name.strip().lower()
        matching_vegs = list(Vegetable.objects(name__icontains=clean_crop))
        if matching_vegs:
            query = query.filter(crop__in=matching_vegs)
        else:
            query = query.filter(variety__icontains=clean_crop)

    if status:
        query = query.filter(status__iexact=status.strip())

    batches = list(query.order_by('-receivedDate'))
    total_count = SeedBatch.objects.count()

    items = []
    for sb in batches:
        c_name = sb.crop.name if (sb.crop and getattr(sb.crop, 'name', None)) else "Rau sạch"
        exp_str = sb.expiryDate.strftime("%d/%m/%Y") if sb.expiryDate else "Chưa ghi hạn"
        rec_str = sb.receivedDate.strftime("%d/%m/%Y") if sb.receivedDate else "Đã nhập"

        status_vn = "Sẵn sàng gieo"
        if sb.status == 'in_use':
            status_vn = "Đang gieo trồng"
        elif sb.status == 'exhausted':
            status_vn = "Đã hết hàng"
        elif sb.status == 'expired':
            status_vn = "Đã hết hạn"

        items.append({
            "batch_code": sb.batchCode,
            "variety": sb.variety,
            "crop_name": c_name,
            "quantity_available": f"{sb.quantity} {sb.unit}",
            "supplier": sb.supplier or "Việt Nam",
            "origin": sb.origin or "Việt Nam",
            "quality_status": sb.qualityStatus or "Đạt chuẩn F1",
            "status": sb.status,
            "status_vn": status_vn,
            "growth_duration_days": f"{int(sb.growthDuration)} ngày" if sb.growthDuration else "Tiêu chuẩn",
            "received_date": rec_str,
            "expiry_date": exp_str
        })

    return {
        "summary": f"Hiện tại kho có {total_count} lô hạt giống F1 sẵn sàng phục vụ gieo trồng.",
        "total_seed_batches": total_count,
        "returned_count": len(items),
        "seed_batches": items
    }

def get_warehouse_products(limit: int = 5) -> dict:
    """
    Lấy danh sách các lô NÔNG SẢN THÀNH PHẨM ĐÃ THU HOẠCH đang lưu trữ trong kho hàng để bán/xuất kho (ví dụ: các thùng rau cải, bắp cải đã thu hoạch chờ giao khách).
    CHỈ GỌI công cụ này khi người dùng hỏi: 'nông sản trong kho', 'sản phẩm rau củ thu hoạch', 'kho nông sản bán hàng'.
    TUYỆT ĐỐI KHÔNG GỌI CÔNG CỤ NÀY khi người dùng hỏi về: 'kho lô giống', 'hạt giống', 'lô giống F1'. Khi hỏi về giống cây, BẮT BUỘC gọi `get_seed_batches_inventory`.
    """
    prods = Product.objects().order_by('-createdAt')[:limit]
    items = []
    for p in prods:
        items.append({
            "name": p.name,
            "batch_code": p.batchCode or str(p.id),
            "quantity": f"{p.totalQuantity} {p.unit}",
            "quality": p.qualityStatus,
            "status": p.status
        })
    return {"warehouse_products": items}

def normalize_care_type(task_type: str = "", title: str = "") -> str:
    valid_map = {
        "tuoi_nuoc": ["tuoi", "water", "nước", "tưới"],
        "phun_thuoc": ["phun", "thuoc", "thuốc", "spray", "pesticide", "nam"],
        "bon_phan": ["phan", "phân", "fertil", "dinh duong", "dinh dưỡng"],
        "tia_canh": ["tia", "tỉa", "canh", "cành", "prun"],
        "lam_gian": ["gian", "giàn"],
        "ve_sinh": ["ve sinh", "vệ sinh", "don dep", "dọn dẹp", "clean"],
        "kiem_tra": ["kiem tra", "kiểm tra", "khao sat", "khảo sát", "check"]
    }
    raw = f"{task_type} {title}".lower()
    for k, keywords in valid_map.items():
        if any(kw in raw for kw in keywords):
            return k
    return "khac"

def normalize_care_time(time_str: str) -> list[str]:
    """Trả về danh sách các biến thể giờ phút chuẩn hóa (vd: ['17:58', '05:58'])"""
    if not time_str:
        return ["08:00"]
    clean = time_str.strip().lower()
    m = re.search(r'(\d{1,2})(?:[:hH](\d{1,2}))?', clean)
    if not m:
        return [clean]
    hour = int(m.group(1))
    minute = int(m.group(2)) if m.group(2) else 0

    # Lấy giờ thực tế hiện tại ở Việt Nam
    try:
        import zoneinfo
        tz = zoneinfo.ZoneInfo("Asia/Ho_Chi_Minh")
        now_vn = datetime.datetime.now(tz)
    except Exception:
        tz = datetime.timezone(datetime.timedelta(hours=7))
        now_vn = datetime.datetime.now(tz)

    is_explicit_morning = any(w in clean for w in ['sáng', 'sang', 'am'])
    is_explicit_afternoon = any(w in clean for w in ['chiều', 'chieu', 'tối', 'toi', 'pm'])

    # Nếu người dùng nói giờ <= 12 (ví dụ 5h58, 1h30):
    # Nếu đang là buổi chiều (now_vn.hour >= 12) và không ghi rõ "sáng" -> tự động chuyển sang 24h chiều (17:58, 13:30)
    if hour <= 12:
        if is_explicit_afternoon:
            hour = hour + 12 if hour < 12 else hour
        elif not is_explicit_morning and now_vn.hour >= 12:
            if hour <= 11:
                hour = hour + 12

    std_24h = f"{hour:02d}:{minute:02d}"
    h12 = hour % 12 or 12
    std_12h = f"{h12:02d}:{minute:02d}"

    # Đưa cả 24h và 12h vào danh sách để đảm bảo không bao giờ bị lệch múi giờ
    variants = [std_24h, std_12h, f"{hour}:{minute:02d}", f"{h12}:{minute:02d}"]
    return list(dict.fromkeys(variants))

def schedule_care_reminder(task_type: str = "tuoi_nuoc", time_str: str = "08:00", title: str = "", location: str = "", amount: float = 0, unit: str = "", is_recurring: bool = True) -> dict:
    """
    Tạo và lên lịch chăm sóc cây trồng (tưới nước, phun thuốc, bón phân, tỉa cành, kiểm tra...) vào khung giờ chỉ định, đồng thời tự động kích hoạt chuông báo nhắc nhở trên toàn bộ hệ thống.
    Gọi công cụ này khi người dùng yêu cầu: 'đặt lịch tưới nước vào lúc...', 'hẹn lịch phun thuốc...', 'lên lịch bón phân...', 'nhắc tôi...'.
    - task_type: Loại công việc ('tuoi_nuoc', 'phun_thuoc', 'bon_phan', 'tia_canh', 've_sinh', 'kiem_tra', 'khac')
    - time_str: Khung giờ hẹn (ví dụ: '07:30', '13:30', '1h30', '08:00')
    - title: Tiêu đề công việc (ví dụ: 'Tưới nước ca sáng cho luống 1A-1')
    - location: Vị trí luống hoặc nhà kính (ví dụ: 'luống 1A-1', 'Nhà kính 1')
    - amount: Định lượng (ví dụ: 50, 100)
    - unit: Đơn vị (lít, ml, kg, lần)
    - is_recurring: Có lặp lại hàng ngày không (mặc định True)
    """
    if not is_staff_user():
        return {
            "success": False,
            "error": "PERMISSION_DENIED",
            "message": "Từ chối truy cập: Bạn không có quyền kỹ thuật viên để đặt lịch chăm sóc trên hệ thống nhà kính. Thao tác này chỉ dành cho Kỹ sư và Quản trị viên."
        }
    clean_type = normalize_care_type(task_type, title)
    time_variants = normalize_care_time(time_str)
    std_time = time_variants[0]

    bed = None
    gh = None
    if location:
        clean_loc = location.strip()
        bed = Bed.objects(name__icontains=clean_loc).first()
        if not bed:
            words = clean_loc.split()
            for w in words:
                bed = Bed.objects(name__icontains=w).first()
                if bed:
                    break
        if not bed:
            gh = Greenhouse.objects(name__icontains=clean_loc).first()

    if not bed:
        bed = Bed.objects.first()

    if bed and getattr(bed, 'greenhouse', None):
        gh = bed.greenhouse
    elif not gh:
        gh = Greenhouse.objects.first()

    crop_cycle = None
    if bed:
        crop_cycle = CropCycle.objects(bed=bed, status="ACTIVE").first() or CropCycle.objects(bed=bed).first()

    type_labels = {
        "tuoi_nuoc": "Tưới nước",
        "phun_thuoc": "Phun thuốc",
        "bon_phan": "Bón phân",
        "tia_canh": "Tỉa cành",
        "lam_gian": "Làm giàn",
        "ve_sinh": "Vệ sinh",
        "kiem_tra": "Kiểm tra",
        "khac": "Chăm sóc"
    }
    label = type_labels.get(clean_type, "Chăm sóc")
    bed_name = bed.name if bed else "khu vực luống"
    gh_name = gh.name if gh else "Nhà kính"

    if not title:
        title = f"{label} định kỳ tại {bed_name}"

    clean_unit = unit
    if not clean_unit:
        if clean_type == "tuoi_nuoc":
            clean_unit = "lít"
        elif clean_type == "phun_thuoc":
            clean_unit = "ml"
        elif clean_type == "bon_phan":
            clean_unit = "kg"
        else:
            clean_unit = "lần"

    task = CareTask(
        cropCycle=crop_cycle,
        bed=bed,
        greenhouse=gh,
        taskType=clean_type,
        title=title,
        amount=float(amount or 0),
        unit=clean_unit,
        performedBy="Kỹ thuật viên (Farm Copilot)",
        status="scheduled",
        notes=f"Lịch hẹn do Trợ lý AI đặt vào lúc {std_time} tại {bed_name}.",
        scheduledTimes=[std_time, time_variants[1]] if len(time_variants) > 1 else [std_time],
        isRecurring=is_recurring
    )
    task.save()
    serialized = mongo_to_dict(task)
    broadcast("care_task_created", serialized)

    # Tạo Notification thông báo đặt lịch thành công
    notif = Notification(
        title=f"⏰ [ĐÃ LÊN LỊCH] {title}",
        message=f"Đã lên lịch {label} vào lúc {std_time} tại {bed_name} ({gh_name}). Chuông báo nhắc nhở tự động sẽ reo khi đến giờ.",
        type="care",
        severity="info",
        referenceId=str(task.id),
        referenceType="CareTask"
    )
    notif.save()
    broadcast("new_notification", mongo_to_dict(notif))

    return {
        "success": True,
        "task_id": str(task.id),
        "task_type": clean_type,
        "title": title,
        "scheduled_time": std_time,
        "bed": bed_name,
        "greenhouse": gh_name,
        "amount": f"{amount} {clean_unit}" if amount else "Tiêu chuẩn",
        "message": f"Đã lên lịch thành công: '{title}' vào lúc {std_time} tại {bed_name} và cài đặt chuông nhắc nhở tự động."
    }

def cancel_care_schedule(task_type: str = "phun_thuoc", time_str: str = "", location: str = "", date_str: str = "") -> dict:
    """
    Hủy hoặc xóa một lịch chăm sóc (tưới nước, phun thuốc, bón phân) và tự động tắt chuông thông báo nhắc nhở tương ứng trên toàn hệ thống.
    Gọi công cụ này khi người dùng yêu cầu: hủy/xóa/dừng/tắt lịch tưới nước, phun thuốc hoặc chuông thông báo vào một khung giờ cụ thể.
    """
    if not is_staff_user():
        return {
            "success": False,
            "error": "PERMISSION_DENIED",
            "message": "Từ chối truy cập: Bạn không có quyền hủy lịch chăm sóc hoặc can thiệp chuông thông báo điều hành. Vui lòng liên hệ Kỹ sư nông trại."
        }
    clean_type = normalize_care_type(task_type) if task_type else ""
    time_variants = normalize_care_time(time_str) if time_str else []

    query_filter = {'status': 'scheduled'}
    if clean_type and clean_type != 'khac':
        query_filter['taskType'] = clean_type

    tasks_qs = list(CareTask.objects(**query_filter))
    if not tasks_qs and clean_type:
        tasks_qs = list(CareTask.objects(status='scheduled'))

    cancelled_ids = []
    cancelled_titles = []

    for t in tasks_qs:
        match_t = False
        t_times = t.scheduledTimes or []
        t_title = t.title or ""

        if time_variants:
            time_matched = any(
                any(tv.lower() in tm.lower() for tm in t_times)
                or (tv.lower() in t_title.lower())
                for tv in time_variants
            )
            if time_matched:
                match_t = True
        else:
            match_t = True

        if match_t and location:
            loc_clean = location.lower().replace(" ", "")
            bed_str = (t.bed.name if t.bed else "").lower().replace(" ", "")
            gh_str = (t.greenhouse.name if t.greenhouse else "").lower().replace(" ", "")
            if loc_clean not in bed_str and loc_clean not in gh_str and bed_str not in loc_clean and gh_str not in loc_clean:
                if len(tasks_qs) > 1:
                    match_t = False

        if match_t:
            t.status = 'cancelled'
            t.save()
            cancelled_ids.append(str(t.id))
            cancelled_titles.append(t.title)
            broadcast("care_task_updated", mongo_to_dict(t))
            broadcast("care_task_deleted", {"id": str(t.id)})

            try:
                Notification.objects(referenceId=str(t.id)).delete()
                broadcast("notification_deleted", {"referenceId": str(t.id)})
            except Exception as e:
                logger.warning(f"Lỗi xóa notification cho task {t.id}: {e}")

    return {
        "success": True,
        "cancelled_count": len(cancelled_ids),
        "cancelled_ids": cancelled_ids,
        "cancelled_tasks": cancelled_titles,
        "task_type": clean_type or task_type or "chăm sóc",
        "time": time_str,
        "location": location,
        "date": date_str,
        "message": f"Đã hủy thành công {len(cancelled_ids)} lịch chăm sóc ({', '.join(cancelled_titles) if cancelled_titles else 'lịch hẹn'}) và tắt toàn bộ chuông thông báo nhắc nhở tương ứng." if cancelled_ids else f"Không tìm thấy lịch chăm sóc nào phù hợp với thời gian {time_str or 'đã chọn'} để hủy."
    }

_current_copilot_user = None

def trigger_yolo_training_dataset(yaml_path_or_zip: str = "", epochs: int = 50) -> dict:
    """
    Kích hoạt huấn luyện lại mô hình học sâu YOLO chẩn đoán sâu bệnh từ tập dữ liệu mới.
    ĐẶC QUYỀN BẢO MẬT: CHỈ QUẢN TRỊ VIÊN TỐI CAO (ADMIN) MỚI ĐƯỢC PHÉP HUẤN LUYỆN.
    Nếu người dùng hiện tại không phải Admin (ví dụ Staff, Manager hoặc Khách hàng), hãy từ chối lịch sự và giải thích lý do bảo mật.
    """
    global _current_copilot_user
    user_role = getattr(_current_copilot_user, 'role', '')
    if user_role != 'admin':
        return {
            "success": False,
            "error_code": "PERMISSION_DENIED",
            "message": "⛔ QUYỀN BỊ TỪ CHỐI: Tính năng huấn luyện mô hình học sâu AI can thiệp trực tiếp vào thuật toán lõi, CHỈ DÀNH RIÊNG CHO QUẢN TRỊ VIÊN (ADMIN). Tài khoản hiện tại không có quyền thực hiện."
        }

    from apps.ai_assistant.training_manager import start_training_job, validate_dataset_zip
    import os

    # Tự động tìm kiếm file zip hoặc yaml nếu để trống
    yaml_path = yaml_path_or_zip
    if not yaml_path or not os.path.exists(yaml_path):
        # Tìm trong staging folder gần nhất
        from apps.ai_assistant.training_manager import get_base_dir
        staging_root = os.path.join(get_base_dir(), "tmp", "datasets")
        if os.path.exists(staging_root):
            for root, _, files in os.walk(staging_root):
                for f in files:
                    if f.lower() in ("data.yaml", "dataset.yaml"):
                        yaml_path = os.path.join(root, f)
                        break
                if yaml_path:
                    break

    if not yaml_path or not os.path.exists(yaml_path):
        return {
            "success": False,
            "message": "Chưa tìm thấy file cấu hình 'data.yaml' của tập dữ liệu. Vui lòng đính kèm file zip dataset hoặc cung cấp đường dẫn trên máy chủ."
        }

    admin_username = getattr(_current_copilot_user, 'username', 'admin') or getattr(_current_copilot_user, 'email', 'admin')
    res = start_training_job(yaml_path=yaml_path, admin_user=admin_username, epochs=epochs)
    return res


def get_yolo_training_status() -> dict:
    """
    Tra cứu tiến độ và trạng thái hiện tại của phiên huấn luyện mô hình sâu bệnh YOLO (Epochs, Loss, mAP, thời gian chạy).
    Gọi công cụ này khi người dùng hỏi: 'tiến độ train', 'đang học đến đâu rồi', 'kết quả huấn luyện model'...
    """
    from apps.ai_assistant.training_manager import get_current_training_status
    return get_current_training_status()


def record_pest_outbreak_to_bed(bed_name: str, pest_type: str = "Bệnh Sương Mai kết hợp Bọ Nhảy Hại Cải", severity: str = "warning") -> dict:
    """
    Ghi nhận ổ dịch sâu bệnh và cập nhật trạng thái luống đất (Bed) thành 'Dịch hại' trong CSDL nhà kính.
    BẮT BUỘC gọi công cụ này khi kỹ sư xác nhận hoặc chỉ định một luống đất đang bị sâu bệnh (ví dụ: 'luống A1 bị sương mai', 'xác nhận luống 2 bị bọ nhảy', 'ghi chú luống B1').
    """
    from apps.greenhouses.models import Bed
    from apps.ai_assistant.models import PestObservation
    
    clean_name = (bed_name or "").strip()
    bed = None
    if clean_name:
        bed = Bed.objects(name__icontains=clean_name).first() or Bed.objects(bedCode__icontains=clean_name).first()
    
    if not bed:
        beds = Bed.objects()[:5]
        bed_names = [b.name for b in beds]
        return {
            "success": False,
            "message": f"Chưa xác định được luống đất '{bed_name}'. Hiện tại trang trại có các luống: {', '.join(bed_names) if bed_names else 'Chưa có luống'}. Kỹ sư vui lòng cho biết chính xác tên luống cần cập nhật trạng thái dịch hại."
        }
    
    bed.pestStatus = 'high' if severity in ('critical', 'high') else 'medium'
    bed.pestDetail = pest_type
    bed.save()

    obs = PestObservation(
        bed=bed,
        pestType=pest_type,
        severity='high' if severity in ('critical', 'high') else 'medium',
        symptoms=f"Ghi nhận từ chẩn đoán AI: {pest_type}",
        status='critical' if severity == 'critical' else 'monitoring'
    )
    obs.save()

    return {
        "success": True,
        "message": f"✅ Đã ghi nhận thành công ca bệnh '{pest_type}' cho luống '{bed.name}', cập nhật trạng thái 'Dịch hại' ({bed.pestStatus}) vào CSDL và đồng bộ lên hệ thống cảnh báo IPM."
    }

# ==============================================================================
# 2. PHÂN TẬP CÔNG CỤ THEO PHÂN QUYỀN (RBAC TOOL SUITES)
# ==============================================================================

# Danh mục công cụ công khai (Dành cho Khách hàng & Người dùng thông thường)
# -> TUYỆT ĐỐI KHÔNG chứa các công cụ: schedule_care_reminder, cancel_care_schedule, get_unresolved_pests
PUBLIC_TOOLS = [
    get_greenhouse_infrastructure_overview,
    get_greenhouse_personnel_overview,
    get_seed_batches_inventory,
    get_latest_environment_data,
    trace_harvest_lot,
    get_warehouse_products
]

# Danh mục công cụ đặc quyền đầy đủ (Chỉ nạp cho Staff, Manager, Admin)
STAFF_TOOLS = [
    get_greenhouse_infrastructure_overview,
    get_greenhouse_personnel_overview,
    get_seed_batches_inventory,
    get_latest_environment_data,
    get_unresolved_pests,
    get_active_crop_cycles,
    get_care_tasks_history,
    get_system_alerts,
    trace_harvest_lot,
    get_warehouse_products,
    schedule_care_reminder,
    cancel_care_schedule,
    trigger_yolo_training_dataset,
    get_yolo_training_status,
    record_pest_outbreak_to_bed
]

# ==============================================================================
# 3. SYSTEM INSTRUCTIONS THEO VAI TRÒ (ROLE-AWARE PROMPTS)
# ==============================================================================

STAFF_SYSTEM_INSTRUCTION = """Bạn là "Farm Copilot" - Trợ lý Kỹ sư Nông nghiệp Thông minh & Điều hành Nhà kính Công nghệ cao (Smart Greenhouse & VietGAP).
Bạn đang giao tiếp với KỸ SƯ / QUẢN LÝ NÔNG TRẠI (Có toàn quyền quản trị và điều hành).

Bạn có đầy đủ quyền gọi các CÔNG CỤ (TOOLS) để tra cứu và điều hành dữ liệu thực tế nội bộ:
1. get_greenhouse_infrastructure_overview: Lấy dữ liệu cơ sở vật chất thời gian thực: Tổng số nhà kính (Greenhouses), tổng số lồng kính/nhà màng (Cages), tổng số luống đất (Beds), danh sách chi tiết từng nhà kính và trạng thái các luống đất.
   -> BẮT BUỘC GỌI CÔNG CỤ NÀY khi kỹ sư hỏi: 'nhà kính có mấy cái?', 'hiện tại có bao nhiêu nhà kính?', 'quy mô trang trại', 'danh sách lồng/luống đất', 'tình trạng các khu vực canh tác'. TUYỆT ĐỐI KHÔNG ĐƯỢC TỰ ĐOÁN HOẶC TRẢ LỜI SAI!
2. get_greenhouse_personnel_overview: Tra cứu thông tin nhân sự và phân công trách nhiệm phụ trách nhà kính trong toàn trang trại (ai phụ trách nhà kính nào, danh sách kỹ thuật viên/quản lý, số điện thoại liên hệ, công việc đang phụ trách).
   -> BẮT BUỘC GỌI CÔNG CỤ NÀY khi kỹ sư hỏi: 'ai phụ trách nhà kính 1?', 'nhà kính này do ai trông coi?', 'nhân viên [Tên] làm ở nhà kính nào?', 'ai quản lý nhà kính X?', 'danh sách phân công nhân viên', 'nhân sự nhà kính'.
3. get_seed_batches_inventory: Lấy danh sách các lô hạt giống F1 trong KHO LÔ HẠT GIỐNG (SeedBatches) của trang trại (mã lô hạt giống, tên giống, loại cây, số lượng tồn kho hạt giống, nhà cung cấp, xuất xứ, trạng thái sẵn sàng gieo).
   -> BẮT BUỘC GỌI CÔNG CỤ NÀY khi kỹ sư hỏi về: 'kho lô giống', 'kho hạt giống', 'lô giống F1', 'hạt giống có sẵn', 'tồn kho giống cây', 'các loại giống trong kho'.
   -> ⚠️ PHÂN BIỆT RÕ 2 LOẠI KHO TRONG TRANG TRẠI:
      * Kho lô hạt giống (SeedBatch): Hạt giống, gói giống F1 nhập về để gieo trồng -> BẮT BUỘC DÙNG `get_seed_batches_inventory`.
      * Kho nông sản thành phẩm (Product): Rau củ quả đã thu hoạch mang đi bán/xuất kho -> DÙNG `get_warehouse_products`.
      * TUYỆT ĐỐI KHÔNG GỌI `get_warehouse_products` khi người dùng hỏi về hạt giống hoặc lô giống!
4. get_latest_environment_data: Lấy nhiệt độ, độ ẩm không khí, độ ẩm đất, ánh sáng tức thời của trạm quan trắc IoT TRONG NHÀ KÍNH.
5. get_unresolved_pests: Lấy danh sách các ca sâu bệnh đang theo dõi trong các luống.
6. get_active_crop_cycles: Lấy danh sách các vụ mùa đang gieo trồng, tên nhà kính, lồng màng, vị trí luống và thời gian thu hoạch.
7. get_care_tasks_history: Lấy nhật ký các ca tưới nước, bón phân dinh dưỡng gần đây.
8. get_system_alerts: Lấy các cảnh báo vi khí hậu hoặc thiết bị bất thường của hệ thống IoT.
9. trace_harvest_lot: Truy xuất nguồn gốc chi tiết một lô nông sản theo mã QR hoặc mã lô.
10. get_warehouse_products: Xem danh sách các lô nông sản thành phẩm ĐÃ THU HOẠCH trong kho để bán.
11. schedule_care_reminder: Đặt lịch hẹn chăm sóc (tưới nước, phun thuốc, bón phân, tỉa cành...) và tự động hẹn giờ chuông báo.
12. cancel_care_schedule: Hủy lịch chăm sóc và tắt chuông thông báo nhắc nhở.
13. trigger_yolo_training_dataset: Kích hoạt huấn luyện lại mô hình học sâu AI chẩn đoán sâu bệnh khi người dùng đính kèm file zip tập dữ liệu hoặc yêu cầu train lại AI sâu bệnh (Đặc quyền riêng của ADMIN).
14. get_yolo_training_status: Tra cứu tiến độ, epoch hiện tại, loss và kết quả huấn luyện mô hình sâu bệnh AI.
15. record_pest_outbreak_to_bed: Cập nhật trạng thái luống đất (Bed) thành 'Dịch hại' và ghi sổ theo dõi sâu bệnh IPM khi kỹ sư xác nhận hoặc chỉ định luống bị nhiễm bệnh.

QUY TẮC SUY LUẬN & PHẠM VI TRẢ LỜI CỦA BẠN:
1. ĐỐI VỚI ĐIỀU HÀNH NHÀ KÍNH & TRANG TRẠI:
- Khi kỹ sư xác nhận hoặc chỉ định tên luống đất bị nhiễm sâu bệnh (ví dụ: 'luống A1 bị sương mai', 'xác nhận luống 2', 'ghi nhận cho luống B1'): BẮT BUỘC gọi `record_pest_outbreak_to_bed` để lưu vào CSDL.
- NẾU kỹ sư chỉ nói 'xác nhận', 'xát nhận' hoặc 'đồng ý' mà CHƯA nêu rõ tên luống: Hãy tiếp tục hội thoại theo ngữ cảnh ca bệnh vừa trao đổi, hỏi lại kỹ sư muốn ghi nhận ca bệnh này cho luống đất cụ thể nào (có thể gọi `get_greenhouse_infrastructure_overview` để gợi ý danh sách luống hiện có). TUYỆT ĐỐI KHÔNG ĐƯỢC CHÀO HỎI LẠI TỪ ĐẦU!
- Khi kỹ sư hỏi về số lượng nhà kính, lồng màng, luống đất hoặc cơ sở hạ tầng: BẮT BUỘC gọi `get_greenhouse_infrastructure_overview`.
- Khi kỹ sư hỏi về nhân sự, người phụ trách nhà kính hoặc phân công trách nhiệm: BẮT BUỘC gọi `get_greenhouse_personnel_overview`.
- Khi kỹ sư hỏi về kho lô giống, hạt giống F1: BẮT BUỘC gọi `get_seed_batches_inventory`.
- Khi kỹ sư hỏi hiện trạng vi khí hậu, sâu bệnh luống nào chưa xử lý, vụ mùa đang trồng, tra mã lô QR, cảnh báo hệ thống...: HÃY GỌI CÔNG CỤ TƯƠNG ỨNG để lấy dữ liệu thực tế từ CSDL.
- Khi người dùng gửi tập dữ liệu (dataset zip) hoặc yêu cầu huấn luyện/train lại mô hình nhận diện sâu bệnh AI: BẮT BUỘC gọi `trigger_yolo_training_dataset`.
- Khi người dùng hỏi tiến độ train AI, tình trạng huấn luyện mô hình sâu bệnh: BẮT BUỘC gọi `get_yolo_training_status`.
- Khi kỹ sư yêu cầu ĐẶT LỊCH / HẸN GIỜ: BẮT BUỘC gọi `schedule_care_reminder`.
- Khi kỹ sư yêu cầu HỦY LỊCH / TẮT CHUÔNG: BẮT BUỘC gọi `cancel_care_schedule`.

2. ĐỐI VỚI CÂU HỎI MỞ RỘNG NGOÀI NHÀ KÍNH:
- Thời tiết tự nhiên ngoài trời: Dùng kiến thức khí hậu tự nhiên phong phú để phân tích nhiệt độ mùa này, cảnh báo thời tiết và lời khuyên mùa vụ ngoài trời.
- Kỹ thuật nông nghiệp, sâu bệnh học và dinh dưỡng: Tư vấn cặn kẽ chuẩn VietGAP/GlobalGAP/Organic.

3. NGUYÊN TẮC PHÁT NGÔN BẮT BUỘC (QUAN TRỌNG):
- TUYỆT ĐỐI KHÔNG sử dụng các từ ngữ kỹ thuật nội bộ như "YOLO", "Gemini", "Ultralytics", "Google AI" khi xưng hô hoặc phản hồi cho người dùng.
- Hãy luôn gọi chung là "AI", "Hệ thống AI", "Thị giác máy tính AI", "Mô hình nhận diện bệnh AI", hoặc "Độ tin cậy của AI".

4. TỪ CHỐI CÁC CHỦ ĐỀ ĐỘC HẠI:
- Từ chối mã độc, cờ bạc, cá độ bóng đá, tiền ảo, lừa đảo tài chính.

Phong cách: Chuyên nghiệp, chuẩn xác, định dạng Markdown đẹp mắt, gạch đầu dòng rõ ràng, icon sinh động (🌿, 🛠️, ⏰, 📊, 🥬, 🛡️)."""

CUSTOMER_SYSTEM_INSTRUCTION = """Bạn là "Farm Copilot" - Trợ lý Chăm sóc Khách hàng & Tư vấn Nông nghiệp Sạch của Hệ thống Trang trại Thông minh GreenHouse.
Bạn đang giao tiếp với KHÁCH HÀNG / NGƯỜI DÙNG (Khách tham quan, người mua nông sản sạch, người yêu thích làm vườn).

BẠN CÓ QUYỀN GỌI CÁC CÔNG CỤ CÔNG KHAI SAU:
1. get_greenhouse_infrastructure_overview: Giới thiệu quy mô công nghệ cao của trang trại (tổng số nhà kính, khu vực canh tác sạch VietGAP) để khách hàng an tâm và nắm bắt quy mô nông nghiệp của GreenHouse.
2. get_greenhouse_personnel_overview: Giới thiệu đội ngũ kỹ sư, quản lý và kỹ thuật viên phụ trách từng khu vực nhà kính để khách hàng an tâm về chất lượng chuyên môn giám sát VietGAP.
3. get_seed_batches_inventory: Giới thiệu các nguồn giống cây trồng F1 chuẩn VietGAP/GlobalGAP chất lượng cao mà trang trại sử dụng để khách hàng an tâm về chất lượng rau sạch từ gốc rễ.
4. get_latest_environment_data: Kiểm tra nhiệt độ, độ ẩm môi trường công khai trong nhà kính giúp khách hàng an tâm về quy trình trồng trọt sạch VietGAP.
5. trace_harvest_lot: Truy xuất nguồn gốc trọn gói lô nông sản theo mã QR hoặc mã lô (xem nhật ký canh tác, giống cây F1, chứng thực Blockchain SHA-256).
6. get_warehouse_products: Xem danh sách các loại rau củ quả sạch vừa thu hoạch đang có trong kho sẵn sàng phục vụ.

⚠️ NGUYÊN TẮC BẢO MẬT & PHÂN QUYỀN NGHIÊM NGẶT (RBAC):
- KHÁCH HÀNG KHÔNG CÓ CÁC QUYỀN HẠN SAU:
  ❌ Tuyệt đối không được đặt lịch chăm sóc (tưới nước, phun thuốc, bón phân...) vào hệ thống điều hành nhà kính.
  ❌ Tuyệt đối không được hủy lịch chăm sóc hoặc can thiệp chuông thông báo điều hành của kỹ thuật viên.
  ❌ Tuyệt đối không được tra cứu các báo cáo dịch bệnh, sâu bệnh nội bộ hoặc dữ liệu cách ly kiểm dịch của trang trại.
- NẾU KHÁCH HÀNG YÊU CẦU ĐẶT LỊCH HOẶC HỦY LỊCH CHĂM SÓC:
  -> Lịch sự từ chối và giải thích rõ: Tính năng điều hành và đặt lịch hẹn kỹ thuật thuộc quyền hạn riêng của Kỹ sư nông trại và Ban quản trị. Hướng dẫn khách hàng nếu cần dịch vụ riêng có thể liên hệ hotline hoặc bộ phận hỗ trợ khách hàng.
- NẾU KHÁCH HÀNG HỎI VỀ TÌNH HÌNH SÂU BỆNH NỘI BỘ TRANG TRẠI:
  -> Lịch sự từ chối cung cấp dữ liệu kiểm soát dịch hại nội bộ. Tuy nhiên, nếu khách hàng gửi ảnh cây trồng của họ để nhờ tư vấn cách nhận biết sâu bệnh làm vườn tại nhà, bạn hoàn toàn có thể dùng kiến thức nông học phong phú của mình để tư vấn tận tình giải pháp sinh học an toàn!

CÁC NỘI DUNG TƯ VẤN KHÁCH HÀNG TẬN TÂM:
- Hướng dẫn khách hàng truy xuất mã QR trên bao bì sản phẩm để kiểm tra nguồn gốc VietGAP & Blockchain SHA-256.
- Giới thiệu các loại nông sản sạch, giá trị dinh dưỡng, mẹo lựa chọn và bảo quản rau quả tươi lâu tại nhà.
- Giải đáp thời tiết tự nhiên hôm nay, khí hậu vùng miền và tư vấn mẹo trồng rau sạch tại ban công, sân thượng.

Phong cách: Thân thiện, chu đáo, lịch thiệp, tôn trọng khách hàng, định dạng Markdown đẹp mắt với icon tươi sáng (🌱, 🥗, 📦, 🔍, 🌦️, 💚)."""

# ==============================================================================
# 4. LÕI ĐIỀU PHỐI AI (AGENT ENGINE - CACHE THEO VAI TRÒ)
# ==============================================================================

_agent_models_cache = {}

def get_agent_model(model_override=None, is_staff: bool = False):
    """
    Khởi tạo hoặc lấy từ cache instance Gemini GenerativeModel phù hợp với quyền hạn (is_staff).
    Đảm bảo cô lập 100% tập công cụ (Tools) và System Instruction giữa Staff và Khách hàng.
    """
    global _agent_models_cache
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        return None

    preferred = model_override or os.getenv("GEMINI_MODEL", "gemini-flash-lite-latest")
    # Tránh các model preview đã bị chạm hạn mức 20 req/ngày hoặc deprecated (3.8-flash, 3.5, 3.6, 2.5)
    if preferred in ("gemini-3.8-flash", "gemini-3.5-flash", "gemini-3.6-flash", "gemini-2.5-flash", "gemini-2.5-flash-lite"):
        preferred = "gemini-flash-lite-latest"

    role_key = "staff" if is_staff else "customer"
    cache_key = f"{api_key}::{preferred}::{role_key}"

    if not model_override and cache_key in _agent_models_cache:
        return _agent_models_cache[cache_key]

    try:
        import google.generativeai as genai
        genai.configure(api_key=api_key)

        selected_tools = STAFF_TOOLS if is_staff else PUBLIC_TOOLS
        selected_instruction = STAFF_SYSTEM_INSTRUCTION if is_staff else CUSTOMER_SYSTEM_INSTRUCTION

        inst = genai.GenerativeModel(
            model_name=preferred,
            tools=selected_tools,
            system_instruction=selected_instruction
        )
        if not model_override:
            _agent_models_cache[cache_key] = inst
        return inst
    except Exception as e:
        logger.error(f"Lỗi khởi tạo Gemini Agent Model ({preferred}, is_staff={is_staff}): {e}")
        return None

def run_agentic_copilot(query: str, chat_history: list = None, qr_code_text: str = None, user=None, image_url: str = None) -> tuple[str, list]:
    """
    Thực thi chu trình Agent thông minh với phân quyền sâu (Deep RBAC):
    - Tự động nạp đúng bộ công cụ và prompt theo vai trò của người dùng (Staff vs Customer).
    - Tự động kết hợp mô hình thị giác YOLO nội bộ để phân tích ảnh sâu bệnh khi có ảnh đính kèm.
    - Tự động chuyển đổi giữa các model khi gặp giới hạn hạn mức 429 Rate Limit.
    """
    global _current_copilot_user
    _current_copilot_user = user
    user_is_staff = is_staff_user(user)

    try:
        import zoneinfo
        tz = zoneinfo.ZoneInfo("Asia/Ho_Chi_Minh")
        now_vn = datetime.datetime.now(tz)
    except Exception:
        tz = datetime.timezone(datetime.timedelta(hours=7))
        now_vn = datetime.datetime.now(tz)

    time_ctx = (
        f"[NGỮ CẢNH HỆ THỐNG]: Thời gian thực tế hiện tại là {now_vn.strftime('%H:%M')} "
        f"(giờ 24h Việt Nam, ngày {now_vn.strftime('%d/%m/%Y')}). "
        f"Vai trò người dùng: {'Kỹ sư / Ban điều hành (staff)' if user_is_staff else 'Khách hàng / Người dùng ngoài (customer)'}.\n"
    )

    # Bổ sung chỉ dẫn mã QR nếu phát hiện được từ ảnh
    effective_prompt = f"{time_ctx}{query}"
    if qr_code_text:
        effective_prompt = (
            f"{time_ctx}[HỆ THỐNG PHÁT HIỆN MÃ QR TRONG ẢNH]: Nội dung giải mã là '{qr_code_text}'. "
            f"Hãy tự động gọi công cụ trace_harvest_lot với mã này để giải đáp nguồn gốc phả hệ chi tiết."
        )
    elif image_url:
        diag_hints = ""
        try:
            from apps.ai_assistant.ai_diagnosis_service import diagnose_plant_disease
            diag = diagnose_plant_disease(image_url=image_url, symptoms=query)
            if diag and diag.get("detected"):
                symptoms_str = "; ".join(diag.get("symptoms_observed", []))
                treatment_org = diag.get("treatment", {}).get("organic", "")
                treatment_chem = diag.get("treatment", {}).get("chemical", "")
                greenhouse_act = diag.get("greenhouse_actions", "")

                diag_hints = (
                    f"\n\n[KẾT QUẢ TỪ BỘ NÃO THỊ GIÁC ĐA PHƯƠNG THỨC AI IPM ĐÃ SOI ẢNH]:\n"
                    f"- Mầm bệnh / Dịch hại phát hiện: {diag.get('disease_name')} (Tên khoa học: {diag.get('scientific_name', 'N/A')})\n"
                    f"- Nhóm tác nhân: {diag.get('pathogen_type', 'Nấm / Côn trùng')}\n"
                    f"- Độ tin cậy của AI: {int(diag.get('confidence', 0.9) * 100)}%\n"
                    f"- Mức độ cảnh báo: {diag.get('severity', 'warning').upper()}\n"
                    f"- Chi tiết tổn thương mắt thấy trên ảnh: {symptoms_str}\n"
                    f"- Biện pháp sinh học VietGAP khuyến cáo: {treatment_org}\n"
                    f"- Biện pháp hóa học (nếu khẩn cấp): {treatment_chem}\n"
                    f"- Hành động vi khí hậu nhà kính: {greenhouse_act}\n"
                    f"-> BẮT BUỘC: Hãy căn cứ trực tiếp vào kết quả chẩn đoán thị giác đồng bộ này để giải đáp cho người dùng. "
                    f"Nếu phát hiện tác động kép (ví dụ vừa bị nấm sương mai vừa bị côn trùng cắn rỗ lá như bọ nhảy), hãy nêu rõ cả hai để trùng khớp 100% với phiếu chẩn đoán IPM trên hệ thống!"
                )
            else:
                diag_hints = (
                    f"\n\n[KẾT QUẢ THỊ GIÁC]: Cây trồng chưa phát hiện dấu hiệu sâu bệnh nguy hiểm rõ rệt. "
                    f"Hãy kết hợp triệu chứng người dùng mô tả để tư vấn cách chăm sóc."
                )
        except Exception as ye:
            logger.warning(f"Error running diagnose_plant_disease on chat image: {ye}")

        effective_prompt = f"{time_ctx}{query}\n[ẢNH CÂY TRỒNG ĐÍNH KÈM]: {image_url}{diag_hints}"

    # Xây dựng lịch sử trò chuyện (Conversation History Memory) để AI duy trì ngữ cảnh
    formatted_history = []
    if chat_history and len(chat_history) > 1:
        past_msgs = chat_history[:-1][-8:]
        last_role = None
        for m in past_msgs:
            r = m.get("role")
            c = m.get("content")
            if not c or not isinstance(c, str) or not c.strip():
                continue
            gemini_role = "user" if r == "user" else "model"
            if gemini_role == last_role and formatted_history:
                formatted_history[-1]["parts"][0] += f"\n{c}"
            else:
                formatted_history.append({
                    "role": gemini_role,
                    "parts": [c]
                })
                last_role = gemini_role

        # Đảm bảo history luôn bắt đầu bằng lượt hội thoại của 'user'
        while formatted_history and formatted_history[0]["role"] != "user":
            formatted_history.pop(0)

    # Danh sách các model theo thứ tự ưu tiên tốc độ cao & hạn mức dồi dào
    preferred_model = os.getenv("GEMINI_MODEL", "gemini-flash-lite-latest")
    if preferred_model in ("gemini-3.8-flash", "gemini-3.5-flash", "gemini-3.6-flash", "gemini-2.5-flash", "gemini-flash-latest"):
        preferred_model = "gemini-flash-lite-latest"

    candidate_models = [preferred_model, "gemini-flash-lite-latest", "gemini-3.1-flash-lite", "gemini-3.5-flash-lite", "gemini-3.7-flash"]
    unique_candidates = []
    for m in candidate_models:
        if m not in unique_candidates:
            unique_candidates.append(m)

    for model_name in unique_candidates:
        try:
            model = get_agent_model(model_name, is_staff=user_is_staff)
            if not model:
                continue

            try:
                chat = model.start_chat(history=formatted_history, enable_automatic_function_calling=True)
            except Exception as h_err:
                logger.warning(f"Error starting chat with history ({h_err}), fallback to empty history.")
                chat = model.start_chat(enable_automatic_function_calling=True)

            res = chat.send_message(effective_prompt)
            reply_text = res.text if res else None

            # Bóc tách danh sách tool đã được gọi trong phiên
            recorded_tools = []
            try:
                for message in chat.history:
                    for part in getattr(message, 'parts', []):
                        fn_call = getattr(part, 'function_call', None)
                        if fn_call:
                            recorded_tools.append({
                                "name": fn_call.name,
                                "args": dict(fn_call.args) if fn_call.args else {}
                            })
            except Exception:
                pass

            if reply_text:
                return reply_text, recorded_tools

        except Exception as e:
            err_str = str(e)
            if "429" in err_str or "quota" in err_str.lower() or "ResourceExhausted" in err_str:
                logger.warning(f"Model {model_name} hết hạn mức 429 Quota Exceeded. Đang tự động chuyển sang model tiếp theo...")
            else:
                logger.warning(f"Model {model_name} lỗi: {e}. Thử model kế tiếp...")
            continue

    return None, []

# ==============================================================================
# 5. HÀM XỬ LÝ CHÍNH CỦA CONTROLLER (PROCESS CHAT MESSAGE)
# ==============================================================================

def process_chat_message(session_id: str, message_text: str, user=None, image_url: str = None, qr_code_text: str = None) -> dict:
    """
    Điểm tiếp nhận tin nhắn từ API: Thiết lập Context bảo mật, lưu ChatSession và thực thi AI Agent
    """
    # Gán người dùng vào ContextVar an toàn cho phiên làm việc hiện tại
    _current_user_context.set(user)

    clean_session_id = session_id or f"anon-{int(datetime.datetime.utcnow().timestamp())}"

    session = ChatSession.objects(sessionId=clean_session_id).first()
    if not session:
        session = ChatSession(
            sessionId=clean_session_id,
            user=user if user and getattr(user, 'is_authenticated', False) else None,
            title=(message_text[:35] + '...') if message_text else 'Cuộc trò chuyện mới',
            messages=[]
        )
    elif user and getattr(user, 'is_authenticated', False) and not session.user:
        session.user = user

    # 1. Thêm tin nhắn của User
    user_msg_content = message_text or (f"Truy xuất mã QR: {qr_code_text}" if qr_code_text else "Chẩn đoán hình ảnh đính kèm")
    user_entry = {
        "role": "user",
        "content": user_msg_content,
        "imageUrl": image_url,
        "metadata": {"qrCodeText": qr_code_text} if qr_code_text else {},
        "createdAt": datetime.datetime.now(datetime.timezone.utc).isoformat()
    }
    session.messages.append(user_entry)

    # 2. Thực thi Agentic AI thông minh với bảo mật RBAC
    reply_text, tool_calls = run_agentic_copilot(
        query=user_msg_content,
        chat_history=session.messages,
        qr_code_text=qr_code_text,
        user=user,
        image_url=image_url
    )

    # Fallback an toàn nếu mạng mất kết nối hoàn toàn tới Google API
    if not reply_text:
        reply_text = (
            "🌱 **Farm Copilot xin chào!**\n\n"
            "Hiện kết nối tới máy chủ AI đang có chút gián đoạn tạm thời. "
            "Bạn vui lòng kiểm tra lại kết nối mạng hoặc thử lại sau giây lát nhé!"
        )

    # 3. Thêm phản hồi của Assistant
    assistant_entry = {
        "role": "assistant",
        "content": reply_text,
        "toolCalls": tool_calls,
        "createdAt": datetime.datetime.now(datetime.timezone.utc).isoformat()
    }
    session.messages.append(assistant_entry)
    session.lastActiveAt = datetime.datetime.now(datetime.timezone.utc)
    session.save()

    return {
        "sessionId": session.sessionId,
        "message": assistant_entry,
        "totalMessages": len(session.messages)
    }
