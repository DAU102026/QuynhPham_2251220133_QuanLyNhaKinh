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
from common.notifications import send_system_notification
from common.enums import AlertType, AlertSeverity, AlertStatus, UserRole
from apps.environment.models import SensorReading, Alert
from apps.greenhouses.models import Greenhouse, GreenhouseCage, Bed

# ----------------- SENSORS -----------------

@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticatedMongoUser])
def sensor_list(request):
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
        if assigned_gh:
            filter_dict['greenhouse'] = ObjectId(assigned_gh)
        elif query.get('greenhouse'):
            try:
                filter_dict['greenhouse'] = ObjectId(query.get('greenhouse'))
            except Exception:
                pass

        if query.get('cage'):
            try:
                filter_dict['cage'] = ObjectId(query.get('cage'))
            except Exception:
                pass
        if query.get('bed'):
            try:
                filter_dict['bed'] = ObjectId(query.get('bed'))
            except Exception:
                pass

        qs = SensorReading.objects(**filter_dict).order_by('-recordedAt')
        total_count = qs.count()

        page = int(query.get('page', 1))
        limit = int(query.get('limit', 20))
        offset = (page - 1) * limit

        items = qs.skip(offset).limit(limit)
        data = [mongo_to_dict(s) for s in items]

        return Response({
            "success": True,
            "data": data,
            "totalCount": total_count
        })

    # POST: Ghi nhận số liệu cảm biến IoT (yêu cầu Kỹ thuật viên trở lên)
    if getattr(request.user, 'role', '') not in ['admin', 'manager', 'staff']:
        raise ApiError(403, "Bạn không có quyền ghi nhận số đo môi trường. Yêu cầu quyền Kỹ thuật viên (Staff) trở lên.")

    data = request.data
    gh_id = data.get('greenhouse')
    if not gh_id:
        raise ApiError(400, "Vui lòng cung cấp ID nhà kính.")

    try:
        gh = Greenhouse.objects(id=ObjectId(gh_id)).first()
    except Exception:
        raise ApiError(400, "ID nhà kính không hợp lệ.")
    if not gh:
        raise ApiError(404, "Không tìm thấy nhà kính.")

    assigned_gh = get_user_assigned_greenhouse_id(request.user)
    if assigned_gh is not None:
        if assigned_gh is False or str(assigned_gh) != str(gh.id):
            raise ApiError(403, "Bạn chỉ có thể ghi nhận số đo cho nhà kính được phân công.")


    cage_obj = None
    if data.get('cage'):
        try:
            cage_obj = GreenhouseCage.objects(id=ObjectId(data.get('cage'))).first()
        except Exception:
            pass

    bed_obj = None
    if data.get('bed'):
        try:
            bed_obj = Bed.objects(id=ObjectId(data.get('bed'))).first()
        except Exception:
            pass

    temp = float(data.get('temperature', 25.0))
    hum = float(data.get('humidity', 70.0))
    soil = float(data.get('soilMoisture', 65.0))
    light = float(data.get('light', 15000))

    reading = SensorReading(
        greenhouse=gh,
        cage=cage_obj,
        bed=bed_obj,
        temperature=temp,
        humidity=hum,
        light=light,
        soilMoisture=soil,
        ph=float(data.get('ph', 6.5)),
        ec=float(data.get('ec', 1.8)),
        co2=float(data.get('co2', 400)),
        recordedAt=datetime.datetime.utcnow()
    )
    reading.save()

    # Tự động kích hoạt cảnh báo nếu vượt ngưỡng an toàn
    alert_created = None
    hum_alert = None
    soil_alert = None
    loc_parts = [gh.name]
    if cage_obj:
        loc_parts.append(cage_obj.name)
    if bed_obj:
        loc_parts.append(bed_obj.name)
    loc_str = " → ".join(loc_parts)

    if temp > 35.0:
        alert_created = Alert(
            type="environment",
            metric="temperature",
            severity="critical",
            title=f"Nhiệt độ quá cao ({temp}°C) tại {loc_str}",
            message=f"Nhiệt độ đo được {temp}°C vượt ngưỡng an toàn 35°C. Cần kích hoạt hệ thống làm mát/phun sương tức thời.",
            greenhouse=gh,
            cage=cage_obj,
            bed=bed_obj,
            status="active"
        )
        alert_created.save()
    elif temp < 15.0:
        alert_created = Alert(
            type="environment",
            metric="temperature",
            severity="warning",
            title=f"Nhiệt độ xuống thấp ({temp}°C) tại {loc_str}",
            message=f"Nhiệt độ đo được {temp}°C dưới ngưỡng 15°C. Cần đóng rèm nhiệt hoặc bật máy sưởi.",
            greenhouse=gh,
            cage=cage_obj,
            bed=bed_obj,
            status="active"
        )
        alert_created.save()

    if hum > 90.0:
        hum_alert = Alert(
            type="environment",
            metric="humidity",
            severity="critical",
            title=f"Độ ẩm không khí quá cao ({hum}%) tại {loc_str}",
            message=f"Độ ẩm đạt {hum}%, nguy cơ cao bùng phát nấm bệnh sương mai/thán thư. Cần bật quạt thông gió.",
            greenhouse=gh,
            cage=cage_obj,
            bed=bed_obj,
            status="active"
        )
        hum_alert.save()
    elif hum < 40.0:
        hum_alert = Alert(
            type="environment",
            metric="humidity",
            severity="warning",
            title=f"Độ ẩm không khí quá khô ({hum}%) tại {loc_str}",
            message=f"Độ ẩm không khí giảm còn {hum}%, cây bị mất nước nhanh. Cần kích hoạt hệ thống phun ẩm.",
            greenhouse=gh,
            cage=cage_obj,
            bed=bed_obj,
            status="active"
        )
        hum_alert.save()

    if soil < 30.0:
        soil_alert = Alert(
            type="irrigation",
            metric="soilMoisture",
            severity="critical",
            title=f"Độ ẩm giá thể rễ khô cằn ({soil}%) tại {loc_str}",
            message=f"Độ ẩm vùng rễ giảm còn {soil}% (dưới ngưỡng 30%). Kích hoạt tưới nhỏ giọt tự động.",
            greenhouse=gh,
            cage=cage_obj,
            bed=bed_obj,
            status="active"
        )
        soil_alert.save()

    serialized = mongo_to_dict(reading)
    broadcast("sensor_data", serialized)
    if alert_created:
        broadcast("new_alert", mongo_to_dict(alert_created))

    active_alerts = [a for a in [alert_created, hum_alert, soil_alert] if a]
    for alt in active_alerts:
        try:
            send_system_notification(
                title=f"♨️ {alt.title}",
                message=alt.message,
                notif_type="sensor_alert",
                severity="danger" if alt.severity == "critical" else "warning",
                reference_id=str(alt.id),
                reference_type="Alert",
                greenhouse_id=gh,
                cage_id=cage_obj,
                bed_id=bed_obj
            )
        except Exception:
            pass

    return Response({
        "success": True,
        "message": "Ghi nhận chỉ số cảm biến thành công",
        "data": serialized
    }, status=status.HTTP_201_CREATED)

@api_view(['GET'])
@permission_classes([AllowAny])
def get_latest_sensor(request):
    """Lấy số liệu cảm biến mới nhất"""
    assigned_gh = get_user_assigned_greenhouse_id(request.user)
    if assigned_gh is False:
        return Response({
            "success": True,
            "data": None
        })

    query = request.GET
    filter_dict = {}
    if assigned_gh:
        filter_dict['greenhouse'] = ObjectId(assigned_gh)
    elif query.get('greenhouse'):
        try:
            filter_dict['greenhouse'] = ObjectId(query.get('greenhouse'))
        except Exception:
            pass
    if query.get('cage'):
        try:
            filter_dict['cage'] = ObjectId(query.get('cage'))
        except Exception:
            pass
    if query.get('bed'):
        try:
            filter_dict['bed'] = ObjectId(query.get('bed'))
        except Exception:
            pass

    latest = SensorReading.objects(**filter_dict).order_by('-recordedAt').first()
    if not latest and (query.get('greenhouse') or assigned_gh):
        gh_key = ObjectId(assigned_gh) if assigned_gh else filter_dict.get('greenhouse')
        latest = SensorReading.objects(greenhouse=gh_key).order_by('-recordedAt').first()
    if not latest and not query.get('greenhouse') and not assigned_gh:
        latest = SensorReading.objects().order_by('-recordedAt').first()

    return Response({
        "success": True,
        "data": mongo_to_dict(latest) if latest else None
    })

@api_view(['GET'])
@permission_classes([AllowAny])
def get_sensor_summary(request):
    """Lấy số liệu vi khí hậu mới nhất và thống kê trung bình theo phân cấp: Toàn trại -> Nhà kính -> Lồng -> Luống"""
    assigned_gh = get_user_assigned_greenhouse_id(request.user)
    if assigned_gh is False:
        return Response({
            "success": True,
            "data": None
        })

    query = request.GET
    gh_id = str(assigned_gh) if assigned_gh else query.get('greenhouse')
    cage_id = query.get('cage')
    bed_id = query.get('bed')

    filter_dict = {}
    if gh_id:
        try:
            filter_dict['greenhouse'] = ObjectId(gh_id)
        except Exception:
            pass
    if cage_id:
        try:
            filter_dict['cage'] = ObjectId(cage_id)
        except Exception:
            pass
    if bed_id:
        try:
            filter_dict['bed'] = ObjectId(bed_id)
        except Exception:
            pass

    # 1. Tìm bản ghi mới nhất theo chính xác bộ lọc
    latest = SensorReading.objects(**filter_dict).order_by('-recordedAt').first()
    is_fallback = False

    # 2. Cơ chế Fallback phân cấp thông minh
    if not latest and bed_id and cage_id:
        latest = SensorReading.objects(
            greenhouse=filter_dict.get('greenhouse'),
            cage=filter_dict.get('cage')
        ).order_by('-recordedAt').first()
        if latest:
            is_fallback = True

    if not latest and (bed_id or cage_id) and gh_id:
        latest = SensorReading.objects(greenhouse=filter_dict.get('greenhouse')).order_by('-recordedAt').first()
        if latest:
            is_fallback = True

    if not latest and not gh_id and not assigned_gh:
        latest = SensorReading.objects().order_by('-recordedAt').first()

    if not latest:
        return Response({
            "success": True,
            "data": None
        })

    # 3. Tính toán trung bình của vị trí (50 bản ghi gần nhất)
    avg_filter = {}
    if gh_id and filter_dict.get('greenhouse'):
        avg_filter['greenhouse'] = filter_dict['greenhouse']
    if cage_id and filter_dict.get('cage'):
        avg_filter['cage'] = filter_dict['cage']
    if bed_id and filter_dict.get('bed'):
        avg_filter['bed'] = filter_dict['bed']

    readings = list(SensorReading.objects(**avg_filter).order_by('-recordedAt')[:50])
    if not readings:
        readings = [latest]

    count = len(readings)
    avg_temp = round(sum(r.temperature for r in readings) / count, 1)
    avg_hum = round(sum(r.humidity for r in readings) / count, 1)
    avg_soil = round(sum(r.soilMoisture for r in readings) / count, 1)
    avg_light = round(sum(r.light for r in readings) / count, 0)

    data = mongo_to_dict(latest)
    data['isFallback'] = is_fallback
    data['averages'] = {
        "avgTemperature": avg_temp,
        "avgHumidity": avg_hum,
        "avgSoilMoisture": avg_soil,
        "avgLight": avg_light
    }

    return Response({
        "success": True,
        "data": data
    })

@api_view(['GET'])
def get_average_sensor(request):
    """Tính toán chỉ số trung bình"""
    assigned_gh = get_user_assigned_greenhouse_id(request.user)
    if assigned_gh is False:
        return Response({
            "success": True,
            "data": {
                "avgTemperature": 25.0,
                "avgHumidity": 70.0,
                "avgSoilMoisture": 65.0,
                "avgLight": 15000
            }
        })

    if assigned_gh:
        readings = SensorReading.objects(greenhouse=ObjectId(assigned_gh)).order_by('-recordedAt')[:50]
    else:
        readings = SensorReading.objects().order_by('-recordedAt')[:50]

    if not readings:
        return Response({
            "success": True,
            "data": {
                "avgTemperature": 25.0,
                "avgHumidity": 70.0,
                "avgSoilMoisture": 65.0,
                "avgLight": 15000
            }
        })


    total = len(readings)
    return Response({
        "success": True,
        "data": {
            "avgTemperature": round(sum(r.temperature for r in readings) / total, 1),
            "avgHumidity": round(sum(r.humidity for r in readings) / total, 1),
            "avgSoilMoisture": round(sum(r.soilMoisture for r in readings) / total, 1),
            "avgLight": round(sum(r.light for r in readings) / total, 0)
        }
    })

# ----------------- ALERTS -----------------

@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticatedMongoUser])
def alert_list(request):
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
            filter_dict['status'] = query.get('status')
        if query.get('severity'):
            filter_dict['severity'] = query.get('severity')
        if assigned_gh:
            filter_dict['greenhouse'] = ObjectId(assigned_gh)
        elif query.get('greenhouse'):
            try:
                filter_dict['greenhouse'] = ObjectId(query.get('greenhouse'))
            except Exception:
                pass
        if query.get('cage'):
            try:
                filter_dict['cage'] = ObjectId(query.get('cage'))
            except Exception:
                pass
        if query.get('bed'):
            try:
                filter_dict['bed'] = ObjectId(query.get('bed'))
            except Exception:
                pass

        qs = Alert.objects(**filter_dict).order_by('-createdAt')
        total_count = qs.count()

        page = int(query.get('page', 1))
        limit = int(query.get('limit', 20))
        offset = (page - 1) * limit

        alerts = qs.skip(offset).limit(limit)
        data = [mongo_to_dict(a) for a in alerts]

        return Response({
            "success": True,
            "data": data,
            "totalCount": total_count
        })

    # POST: Tạo cảnh báo thủ công (yêu cầu Kỹ thuật viên trở lên)
    if getattr(request.user, 'role', '') not in [UserRole.ADMIN.value, UserRole.MANAGER.value, UserRole.STAFF.value]:
        raise ApiError(403, "Bạn không có quyền tạo cảnh báo thủ công. Yêu cầu quyền Kỹ thuật viên (Staff) trở lên.")

    data = request.data
    alert_type = data.get('type', AlertType.ENVIRONMENT.value)
    if alert_type and not AlertType.has_value(alert_type):
        raise ApiError(400, f"Loại cảnh báo không hợp lệ. Cho phép: {AlertType.values}")

    severity = data.get('severity', AlertSeverity.WARNING.value)
    if severity and not AlertSeverity.has_value(severity):
        raise ApiError(400, f"Mức độ cảnh báo không hợp lệ. Cho phép: {AlertSeverity.values}")

    assigned_gh = get_user_assigned_greenhouse_id(request.user)
    if assigned_gh is not None:
        target_gh = data.get('greenhouse')
        if assigned_gh is False or (target_gh and str(assigned_gh) != str(target_gh)):
            raise ApiError(403, "Bạn chỉ có thể tạo cảnh báo cho nhà kính được phân công.")

    alert = Alert(
        title=data.get('title', 'Cảnh báo hệ thống'),
        message=data.get('message', ''),
        type=alert_type,
        severity=severity,
        status=AlertStatus.ACTIVE.value
    )
    if assigned_gh:
        alert.greenhouse = Greenhouse.objects(id=ObjectId(assigned_gh)).first()
    elif data.get('greenhouse'):
        alert.greenhouse = Greenhouse.objects(id=ObjectId(data['greenhouse'])).first()
    alert.save()

    serialized = mongo_to_dict(alert)
    broadcast("new_alert", serialized)

    try:
        send_system_notification(
            title=f"♨️ Cảnh báo: {alert.title}",
            message=alert.message,
            notif_type="sensor_alert",
            severity="danger" if alert.severity == "critical" else "warning",
            reference_id=str(alert.id),
            reference_type="Alert",
            greenhouse_id=alert.greenhouse
        )
    except Exception:
        pass

    return Response({
        "success": True,
        "message": "Tạo cảnh báo thành công",
        "data": serialized
    }, status=status.HTTP_201_CREATED)

@api_view(['PUT'])
@permission_classes([IsAuthenticatedMongoUser])
def resolve_alert(request, id):
    try:
        alert = Alert.objects(id=ObjectId(id)).first()
    except Exception:
        raise ApiError(400, "ID cảnh báo không hợp lệ.")

    if not alert:
        raise ApiError(404, "Không tìm thấy cảnh báo.")

    # Xử lý cảnh báo yêu cầu Kỹ thuật viên trở lên
    if getattr(request.user, 'role', '') not in [UserRole.ADMIN.value, UserRole.MANAGER.value, UserRole.STAFF.value]:
        raise ApiError(403, "Bạn không có quyền xử lý cảnh báo. Yêu cầu quyền Kỹ thuật viên (Staff) trở lên.")

    assigned_gh = get_user_assigned_greenhouse_id(request.user)
    if assigned_gh is not None:
        alert_gh = getattr(alert, 'greenhouse', None)
        alert_gh_id = getattr(alert_gh, 'id', alert_gh) if alert_gh else None
        if assigned_gh is False or str(assigned_gh) != str(alert_gh_id):
            raise ApiError(403, "Bạn không có quyền xử lý cảnh báo của nhà kính này.")


    alert.status = AlertStatus.RESOLVED.value
    alert.resolvedAt = datetime.datetime.utcnow()
    alert.resolvedBy = request.user.name if request.user and getattr(request.user, 'is_authenticated', False) else 'Quản trị viên'
    alert.save()

    return Response({
        "success": True,
        "message": "Đã xử lý cảnh báo thành công",
        "data": mongo_to_dict(alert)
    })
