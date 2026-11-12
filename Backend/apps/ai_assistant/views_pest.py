import datetime
from bson import ObjectId
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework import status

from common.permissions import IsAuthenticatedMongoUser, IsStaffOrAbove, get_user_assigned_greenhouse_id
from common.exceptions import ApiError
from common.serializers import mongo_to_dict
from common.upload import upload_image_to_cloudinary
from common.realtime import broadcast
from apps.ai_assistant.models import PestObservation
from apps.greenhouses.models import Greenhouse, GreenhouseCage, Bed
from apps.cultivation.models import CropCycle

@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticatedMongoUser])
def pest_list(request):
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
            filter_dict['greenhouse'] = ObjectId(query.get('greenhouse'))

        if query.get('bed'):
            filter_dict['bed'] = ObjectId(query.get('bed'))

        search = query.get('search')
        if search:
            qs = PestObservation.objects(pestType__icontains=search, **filter_dict).order_by('-detectedDate')
        else:
            qs = PestObservation.objects(**filter_dict).order_by('-detectedDate')

        total_count = qs.count()
        page = max(1, int(query.get('page', 1)))
        limit = max(1, min(100, int(query.get('limit', 20))))
        offset = (page - 1) * limit
        total_pages = max(1, (total_count + limit - 1) // limit) if limit > 0 else 1

        pests = qs.skip(offset).limit(limit)
        data = [mongo_to_dict(p) for p in pests]

        return Response({
            "success": True,
            "data": data,
            "totalCount": total_count,
            "total": total_count,
            "totalPages": total_pages,
            "page": page,
            "limit": limit
        })

    # POST: Ghi nhận sâu bệnh hại mới (yêu cầu Staff trở lên)
    if getattr(request.user, 'role', '') not in ['admin', 'manager', 'staff']:
        raise ApiError(403, "Bạn không có quyền báo cáo hoặc ghi nhận sâu bệnh. Yêu cầu quyền Kỹ thuật viên (Staff) trở lên.")

    data = request.data
    pest_type = data.get('pestType', '').strip()
    if not pest_type:
        raise ApiError(400, "Vui lòng nhập tên loại sâu bệnh hại.")

    image_url = None
    if 'image' in request.FILES:
        image_url = upload_image_to_cloudinary(request.FILES['image'])

    gh = Greenhouse.objects(id=ObjectId(data['greenhouse'])).first() if data.get('greenhouse') else None
    bed = Bed.objects(id=ObjectId(data['bed'])).first() if data.get('bed') else None
    cycle = CropCycle.objects(id=ObjectId(data['cropCycle'])).first() if data.get('cropCycle') else None

    assigned_gh = get_user_assigned_greenhouse_id(request.user)
    if assigned_gh is not None:
        target_gh_id = getattr(gh, 'id', gh) if gh else None
        if assigned_gh is False or str(assigned_gh) != str(target_gh_id):
            raise ApiError(403, "Bạn chỉ có thể báo cáo sâu bệnh hại cho nhà kính được phân công.")


    pest = PestObservation(
        pestType=pest_type,
        severity=data.get('severity', 'low'),
        symptoms=data.get('symptoms', ''),
        status=data.get('status', 'monitoring'),
        image=image_url,
        greenhouse=gh,
        bed=bed,
        cropCycle=cycle,
        treatment={
            "measure": data.get('treatmentMeasure', 'Áp dụng biện pháp sinh học'),
            "method": data.get('treatmentMethod', 'biological'),
            "operator": data.get('operator', 'Kỹ thuật viên'),
            "result": "pending"
        }
    )
    pest.save()

    # Cập nhật trạng thái luống nếu có
    if bed:
        bed.pestStatus = pest.severity
        bed.save()

    # Bắn thông báo hệ thống khi phát hiện sâu bệnh mới
    try:
        from apps.notifications.models import Notification
        level_str = pest.severity
        bed_name = bed.name if bed else "khu vực trồng"
        notif = Notification(
            title="Báo cáo sâu bệnh",
            message=f"Phát hiện sâu bệnh {pest.pestType} mức độ {level_str} tại {bed_name}",
            type="pest",
            severity="danger" if level_str in ("high", "Cao", "critical") else "warning",
            referenceId=str(pest.id),
            referenceType="PestObservation"
        )
        notif.save()
        broadcast("new_notification", mongo_to_dict(notif))
    except Exception:
        pass

    serialized = mongo_to_dict(pest)
    broadcast("pest_created", serialized)
    broadcast("pest_observation_created", serialized)

    return Response({
        "success": True,
        "message": "Ghi nhận ca sâu bệnh thành công",
        "data": serialized
    }, status=status.HTTP_201_CREATED)

@api_view(['GET', 'PUT', 'DELETE'])
@permission_classes([IsAuthenticatedMongoUser])
def pest_detail(request, id):
    try:
        pest = PestObservation.objects(id=ObjectId(id)).first()
    except Exception:
        raise ApiError(400, "ID không hợp lệ.")

    if not pest:
        raise ApiError(404, "Không tìm thấy ghi nhận sâu bệnh.")

    assigned_gh = get_user_assigned_greenhouse_id(request.user)
    if assigned_gh is not None:
        pest_gh = getattr(pest, 'greenhouse', None)
        pest_gh_id = getattr(pest_gh, 'id', pest_gh) if pest_gh else None
        if assigned_gh is False or str(assigned_gh) != str(pest_gh_id):
            raise ApiError(403, "Bạn không có quyền truy cập thông tin sâu bệnh của nhà kính này.")

    if request.method == 'GET':

        return Response({
            "success": True,
            "data": mongo_to_dict(pest)
        })

    # Cập nhật hoặc xóa yêu cầu quyền Staff trở lên
    if getattr(request.user, 'role', '') not in ['admin', 'manager', 'staff']:
        raise ApiError(403, "Bạn không có quyền cập nhật hoặc xóa bản ghi sâu bệnh. Yêu cầu quyền Kỹ thuật viên (Staff) trở lên.")

    if request.method == 'PUT':
        data = request.data
        if 'pestType' in data:
            pest.pestType = data['pestType']
        if 'severity' in data:
            pest.severity = data['severity']
        if 'status' in data:
            pest.status = data['status']
        if 'symptoms' in data:
            pest.symptoms = data['symptoms']
        if 'treatment' in data and isinstance(data['treatment'], dict):
            if not pest.treatment:
                pest.treatment = {}
            pest.treatment.update(data['treatment'])
        if 'image' in request.FILES:
            url = upload_image_to_cloudinary(request.FILES['image'])
            if url:
                pest.image = url

        # Đánh dấu đã xử lý & giải phóng trạng thái luống
        is_resolved = (data.get('status') == 'resolved') or (isinstance(data.get('treatment'), dict) and data['treatment'].get('result') == 'resolved')
        if is_resolved:
            pest.status = 'resolved'
            if not pest.treatment:
                pest.treatment = {}
            pest.treatment['result'] = 'resolved'
            if pest.bed:
                pest.bed.pestStatus = 'none'
                pest.bed.save()

        pest.save()
        serialized = mongo_to_dict(pest)
        broadcast("pest_updated", serialized)
        broadcast("pest_observation_updated", serialized)

        return Response({
            "success": True,
            "message": "Cập nhật thành công",
            "data": serialized
        })

    if request.method == 'DELETE':
        pest_id_str = str(pest.id)
        # Dọn dẹp thông báo cảnh báo sâu bệnh liên kết
        try:
            from apps.notifications.models import Notification
            Notification.objects(referenceId=pest_id_str).delete()
        except Exception:
            pass

        pest.delete()
        broadcast("pest_deleted", {"id": pest_id_str})
        broadcast("pest_observation_deleted", {"id": pest_id_str})
        return Response({
            "success": True,
            "message": "Xóa bản ghi sâu bệnh thành công"
        })
