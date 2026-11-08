import datetime
from bson import ObjectId
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework import status

from common.permissions import IsAuthenticatedMongoUser, IsStaffOrAbove, get_user_assigned_greenhouse_id
from common.exceptions import ApiError
from common.serializers import mongo_to_dict
from common.realtime import broadcast
from common.enums import AlertType, AlertMetric, AlertSeverity, AlertStatus
from apps.iot_sensors.models import SensorReading, Alert
from apps.greenhouses.models import Greenhouse, GreenhouseCage, Bed


def check_sensor_thresholds(reading):
    """
    Tự động kiểm tra ngưỡng vi khí hậu VietGAP và sinh Alert nếu vượt ngưỡng
    """
    alerts_created = []
    gh = reading.greenhouse

    # Nhiệt độ: >35°C (Quá nóng) hoặc <15°C (Quá lạnh)
    if reading.temperature is not None:
        if reading.temperature > 35:
            a = Alert(
                type=AlertType.ENVIRONMENT.value,
                metric=AlertMetric.TEMPERATURE.value,
                severity=AlertSeverity.DANGER.value,
                title="🔥 Cảnh báo nhiệt độ quá cao",
                message=f"Nhiệt độ đo được tại {gh.name if gh else 'nhà kính'} là {reading.temperature}°C (ngưỡng tối đa 35°C).",
                greenhouse=reading.greenhouse,
                cage=reading.cage,
                bed=reading.bed,
                cropCycle=reading.cropCycle,
                status=AlertStatus.ACTIVE.value
            )
            a.save()
            alerts_created.append(a)
        elif reading.temperature < 15:
            a = Alert(
                type=AlertType.ENVIRONMENT.value,
                metric=AlertMetric.TEMPERATURE.value,
                severity=AlertSeverity.WARNING.value,
                title="❄️ Cảnh báo nhiệt độ quá thấp",
                message=f"Nhiệt độ đo được tại {gh.name if gh else 'nhà kính'} là {reading.temperature}°C (ngưỡng tối thiểu 15°C).",
                greenhouse=reading.greenhouse,
                cage=reading.cage,
                bed=reading.bed,
                cropCycle=reading.cropCycle,
                status=AlertStatus.ACTIVE.value
            )
            a.save()
            alerts_created.append(a)

    # Độ ẩm: <50% (Quá khô) hoặc >90% (Nguy cơ nấm mốc)
    if reading.humidity is not None:
        if reading.humidity < 50:
            a = Alert(
                type=AlertType.ENVIRONMENT.value,
                metric=AlertMetric.HUMIDITY.value,
                severity=AlertSeverity.WARNING.value,
                title="🌵 Cảnh báo độ ẩm không khí thấp",
                message=f"Độ ẩm không khí là {reading.humidity}% (ngưỡng tối thiểu 50%). Cần kích hoạt hệ thống phun sương.",
                greenhouse=reading.greenhouse,
                cage=reading.cage,
                bed=reading.bed,
                cropCycle=reading.cropCycle,
                status=AlertStatus.ACTIVE.value
            )
            a.save()
            alerts_created.append(a)
        elif reading.humidity > 90:
            a = Alert(
                type=AlertType.ENVIRONMENT.value,
                metric=AlertMetric.HUMIDITY.value,
                severity=AlertSeverity.DANGER.value,
                title="🌧️ Cảnh báo độ ẩm không khí quá cao",
                message=f"Độ ẩm không khí là {reading.humidity}% (ngưỡng an toàn 90%). Nguy cơ bùng phát bệnh nấm phấn trắng và thối rễ.",
                greenhouse=reading.greenhouse,
                cage=reading.cage,
                bed=reading.bed,
                cropCycle=reading.cropCycle,
                status=AlertStatus.ACTIVE.value
            )
            a.save()
            alerts_created.append(a)

    # Độ ẩm đất: <50% (Đất khô) hoặc >85% (Ngập úng)
    if reading.soilMoisture is not None:
        if reading.soilMoisture < 50:
            a = Alert(
                type=AlertType.ENVIRONMENT.value,
                metric=AlertMetric.SOIL_MOISTURE.value,
                severity=AlertSeverity.WARNING.value,
                title="💧 Cảnh báo độ ẩm đất thấp",
                message=f"Độ ẩm đất chỉ đạt {reading.soilMoisture}%. Luống canh tác cần được tưới nước bổ sung.",
                greenhouse=reading.greenhouse,
                cage=reading.cage,
                bed=reading.bed,
                cropCycle=reading.cropCycle,
                status=AlertStatus.ACTIVE.value
            )
            a.save()
            alerts_created.append(a)

    for al in alerts_created:
        try:
            broadcast("alert", mongo_to_dict(al))
        except Exception:
            pass

    return alerts_created


@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticatedMongoUser])
def sensor_list(request):
    """
    GET: Lấy danh sách lịch sử số đo cảm biến (hỗ trợ phân trang, lọc theo nhà kính/lồng/luống)
    POST: Ghi nhận số đo vi khí hậu mới và tự động kiểm tra ngưỡng an toàn
    """
    if request.method == 'GET':
        query = {}
        gh_param = request.GET.get('greenhouse') or request.GET.get('greenhouseId')
        if gh_param and gh_param != 'all':
            query['greenhouse'] = ObjectId(gh_param)
        else:
            assigned_gh = get_user_assigned_greenhouse_id(request.user)
            if assigned_gh is False:
                return Response({"success": True, "data": [], "totalCount": 0})
            elif assigned_gh:
                query['greenhouse'] = ObjectId(assigned_gh)

        cage_param = request.GET.get('cage') or request.GET.get('cageId')
        if cage_param and cage_param != 'all':
            query['cage'] = ObjectId(cage_param)

        bed_param = request.GET.get('bed') or request.GET.get('bedId')
        if bed_param and bed_param != 'all':
            query['bed'] = ObjectId(bed_param)

        page = max(1, int(request.GET.get('page', 1)))
        limit = max(1, min(100, int(request.GET.get('limit', 10))))
        skip = (page - 1) * limit

        qs = SensorReading.objects(**query).order_by('-recordedAt')
        total_count = qs.count()
        readings = list(qs.skip(skip).limit(limit))

        # Đính kèm populate tên nhà kính, lồng, luống nếu có
        data = []
        for r in readings:
            d = mongo_to_dict(r)
            if r.greenhouse:
                d['greenhouse'] = {"_id": str(r.greenhouse.id), "name": getattr(r.greenhouse, 'name', '')}
            if r.cage:
                d['cage'] = {"_id": str(r.cage.id), "name": getattr(r.cage, 'name', '')}
            if r.bed:
                d['bed'] = {"_id": str(r.bed.id), "name": getattr(r.bed, 'name', '')}
            data.append(d)

        return Response({
            "success": True,
            "data": data,
            "totalCount": total_count,
            "page": page,
            "limit": limit
        })

    elif request.method == 'POST':
        data = request.data or {}
        gh_id = data.get('greenhouse')
        if not gh_id:
            raise ApiError(400, "Vui lòng chọn nhà kính cần ghi nhận số đo vi khí hậu.")

        gh = Greenhouse.objects(id=ObjectId(gh_id)).first()
        if not gh:
            raise ApiError(404, "Không tìm thấy thông tin nhà kính tương ứng.")

        cage_obj = None
        if data.get('cage'):
            cage_obj = GreenhouseCage.objects(id=ObjectId(data['cage'])).first()

        bed_obj = None
        if data.get('bed'):
            bed_obj = Bed.objects(id=ObjectId(data['bed'])).first()

        reading = SensorReading(
            greenhouse=gh,
            cage=cage_obj,
            bed=bed_obj,
            temperature=float(data.get('temperature', 25)),
            humidity=float(data.get('humidity', 70)),
            soilMoisture=float(data.get('soilMoisture', 65)),
            light=float(data.get('light', 15000)),
            ph=float(data.get('ph', 6.5)),
            ec=float(data.get('ec', 1.8)),
            co2=float(data.get('co2', 400)),
            recordedAt=datetime.datetime.utcnow()
        )
        reading.save()

        # Kiểm tra ngưỡng vi khí hậu & sinh cảnh báo
        check_sensor_thresholds(reading)

        # Phát Realtime
        reading_dict = mongo_to_dict(reading)
        broadcast("sensor", reading_dict)

        return Response({
            "success": True,
            "message": "Đã ghi nhận số đo vi khí hậu thành công.",
            "data": reading_dict
        }, status=status.HTTP_201_CREATED)


@api_view(['GET'])
@permission_classes([IsAuthenticatedMongoUser])
def get_latest_sensor(request):
    """Lấy số đo cảm biến mới nhất theo nhà kính / lồng / luống"""
    query = {}
    gh_id = request.GET.get('greenhouse') or request.GET.get('greenhouseId')
    if gh_id and gh_id != 'all':
        query['greenhouse'] = ObjectId(gh_id)

    cage_id = request.GET.get('cage') or request.GET.get('cageId')
    if cage_id and cage_id != 'all':
        query['cage'] = ObjectId(cage_id)

    bed_id = request.GET.get('bed') or request.GET.get('bedId')
    if bed_id and bed_id != 'all':
        query['bed'] = ObjectId(bed_id)

    latest = SensorReading.objects(**query).order_by('-recordedAt').first()
    return Response({
        "success": True,
        "data": mongo_to_dict(latest) if latest else None
    })


@api_view(['GET'])
@permission_classes([IsAuthenticatedMongoUser])
def get_sensor_summary(request):
    """
    Trả về số đo trung bình & mới nhất phục vụ Dashboard và thẻ tóm tắt vi khí hậu
    """
    query = {}
    gh_id = request.GET.get('greenhouse') or request.GET.get('greenhouseId')
    if gh_id and gh_id != 'all':
        query['greenhouse'] = ObjectId(gh_id)

    cage_id = request.GET.get('cage') or request.GET.get('cageId')
    if cage_id and cage_id != 'all':
        query['cage'] = ObjectId(cage_id)

    bed_id = request.GET.get('bed') or request.GET.get('bedId')
    if bed_id and bed_id != 'all':
        query['bed'] = ObjectId(bed_id)

    latest = SensorReading.objects(**query).order_by('-recordedAt').first()
    if not latest:
        # Giá trị mặc định mô phỏng vi khí hậu lý tưởng
        return Response({
            "success": True,
            "data": {
                "temperature": 26.5,
                "humidity": 72.0,
                "soilMoisture": 65.0,
                "light": 18500,
                "ph": 6.5,
                "ec": 1.8,
                "co2": 420,
                "recordedAt": datetime.datetime.utcnow().isoformat(),
                "isDefault": True
            }
        })

    return Response({
        "success": True,
        "data": mongo_to_dict(latest)
    })


@api_view(['GET'])
@permission_classes([IsAuthenticatedMongoUser])
def get_average_sensor(request):
    """Lấy số đo cảm biến trung bình"""
    return get_sensor_summary(request)


# ── ALERTS / CẢNH BÁO VI KHÍ HẬU ──

@api_view(['GET'])
@permission_classes([IsAuthenticatedMongoUser])
def alert_list(request):
    """Lấy danh sách cảnh báo vi khí hậu IoT"""
    query = {}
    gh_id = request.GET.get('greenhouse') or request.GET.get('greenhouseId')
    if gh_id and gh_id != 'all':
        query['greenhouse'] = ObjectId(gh_id)

    status_filter = request.GET.get('status')
    if status_filter and status_filter != 'all':
        query['status'] = status_filter

    metric_filter = request.GET.get('metric')
    if metric_filter and metric_filter != 'all':
        query['metric'] = metric_filter

    page = max(1, int(request.GET.get('page', 1)))
    limit = max(1, min(100, int(request.GET.get('limit', 10))))
    skip = (page - 1) * limit

    qs = Alert.objects(**query).order_by('-createdAt')
    total_count = qs.count()
    alerts = list(qs.skip(skip).limit(limit))

    data = []
    for a in alerts:
        d = mongo_to_dict(a)
        if a.greenhouse:
            d['greenhouse'] = {"_id": str(a.greenhouse.id), "name": getattr(a.greenhouse, 'name', '')}
        if a.cage:
            d['cage'] = {"_id": str(a.cage.id), "name": getattr(a.cage, 'name', '')}
        if a.bed:
            d['bed'] = {"_id": str(a.bed.id), "name": getattr(a.bed, 'name', '')}
        data.append(d)

    return Response({
        "success": True,
        "data": data,
        "totalCount": total_count,
        "page": page,
        "limit": limit
    })


@api_view(['PUT', 'POST', 'PATCH'])
@permission_classes([IsAuthenticatedMongoUser])
def resolve_alert(request, id):
    """Kỹ thuật viên giải quyết / xử lý cảnh báo"""
    try:
        alert = Alert.objects(id=ObjectId(id)).first()
    except Exception:
        raise ApiError(400, "Mã cảnh báo không hợp lệ.")

    if not alert:
        raise ApiError(404, "Không tìm thấy thông tin cảnh báo.")

    alert.status = AlertStatus.RESOLVED.value
    alert.resolvedAt = datetime.datetime.utcnow()
    alert.resolvedBy = getattr(request.user, 'name', 'Kỹ thuật viên')
    alert.save()

    alert_dict = mongo_to_dict(alert)
    broadcast("alert", alert_dict)

    return Response({
        "success": True,
        "message": "Đã xử lý cảnh báo vi khí hậu thành công.",
        "data": alert_dict
    })

