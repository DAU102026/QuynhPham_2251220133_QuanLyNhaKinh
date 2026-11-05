from bson import ObjectId
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework import status

from common.permissions import IsAuthenticatedMongoUser, IsManagerOrAdmin, get_user_assigned_greenhouse_id
from common.exceptions import ApiError
from common.serializers import mongo_to_dict
from common.upload import upload_image_to_cloudinary
from common.realtime import broadcast
from apps.greenhouses.models import Greenhouse, GreenhouseCage, Bed
from apps.greenhouses.notifications import notify_greenhouse_change

@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticatedMongoUser])
def greenhouse_list(request):
    if request.method == 'GET':
        assigned_gh = get_user_assigned_greenhouse_id(request.user)
        if assigned_gh is False:
            return Response({
                "success": True,
                "data": [],
                "totalCount": 0
            })

        name = request.GET.get('name')
        if assigned_gh:
            qs = Greenhouse.objects(id=ObjectId(assigned_gh))
            if name:
                qs = qs.filter(name__icontains=name)
        elif name:
            qs = Greenhouse.objects(name__icontains=name)
        else:
            qs = Greenhouse.objects()

        page = int(request.GET.get('page', 1))
        limit = int(request.GET.get('limit', 10))
        offset = (page - 1) * limit

        total_count = qs.count()
        greenhouses = qs.skip(offset).limit(limit)

        data = [mongo_to_dict(gh) for gh in greenhouses]
        return Response({
            "success": True,
            "data": data,
            "totalCount": total_count
        })


    # POST: Tạo nhà kính (yêu cầu quyền Admin hoặc Manager)
    if not request.user or not getattr(request.user, 'is_authenticated', False) or request.user.role not in ['admin', 'manager']:
        raise ApiError(403, "Bạn không có quyền thực hiện thao tác này.")

    data = request.data
    name = data.get('name', '').strip()
    if not name:
        raise ApiError(400, "Vui lòng nhập tên nhà kính.")

    # 1. Ngăn tạo nhà kính trùng tên
    if Greenhouse.objects(name__iexact=name).first():
        raise ApiError(400, f'Nhà kính "{name}" đã được tạo rồi.')

    image_url = None
    if 'image' in request.FILES:
        image_url = upload_image_to_cloudinary(request.FILES['image'])

    address = data.get('address', 'Thôn Đa Quý, Xã Xuân Thọ, TP. Đà Lạt, Lâm Đồng')
    try:
        latitude = float(data.get('latitude', 11.9404))
    except (TypeError, ValueError):
        latitude = 11.9404
    try:
        longitude = float(data.get('longitude', 108.4583))
    except (TypeError, ValueError):
        longitude = 108.4583
    phone = data.get('phone', '0988 123 456')
    description = data.get('description', '')

    # 2. Quy tắc kiểm tra diện tích (số dương lớn hơn 0 và không vượt quá 100.000 m²)
    area_raw = data.get('area')
    if area_raw is None or str(area_raw).strip() == '':
        raise ApiError(400, "Diện tích nhà kính phải là số dương lớn hơn 0 và không vượt quá 100.000 m².")
    try:
        area = float(area_raw)
    except (TypeError, ValueError):
        raise ApiError(400, "Diện tích nhà kính phải là số dương lớn hơn 0 và không vượt quá 100.000 m².")
    import math
    if area <= 0 or area > 100000 or not math.isfinite(area):
        raise ApiError(400, "Diện tích nhà kính phải là số dương lớn hơn 0 và không vượt quá 100.000 m².")

    # 3. Trạng thái nhà kính (ACTIVE / MAINTENANCE)
    status_val = str(data.get('status', 'ACTIVE')).strip().upper()
    if status_val not in ['ACTIVE', 'MAINTENANCE']:
        status_val = 'ACTIVE'
    maintenance_reason = str(data.get('maintenanceReason', '')).strip()

    # 4. Người phụ trách chính (Supervisor / Operator)
    supervisor_id = data.get('supervisor') or data.get('operator')
    if isinstance(supervisor_id, list):
        supervisor_id = supervisor_id[0] if supervisor_id else None
    if isinstance(supervisor_id, dict):
        supervisor_id = supervisor_id.get('_id') or supervisor_id.get('id')

    supervisor_user = None
    operators = []
    if supervisor_id:
        try:
            from apps.users.models import User
            supervisor_user = User.objects(id=ObjectId(supervisor_id)).first()
            if supervisor_user:
                operators = [supervisor_user]
        except Exception:
            supervisor_user = None

    gh = Greenhouse(
        name=name,
        image=image_url,
        address=address,
        latitude=latitude,
        longitude=longitude,
        phone=phone,
        description=description,
        area=area,
        status=status_val,
        maintenanceReason=maintenance_reason,
        supervisor=supervisor_user,
        operator=operators
    )
    gh.save()

    if supervisor_user:
        try:
            from apps.users.models import User
            User.objects(id=supervisor_user.id).update(set__greenhouse=gh)
        except Exception:
            pass

    from common.serializers import invalidate_serializer_cache
    invalidate_serializer_cache()

    data_dict = mongo_to_dict(gh)
    broadcast("greenhouse_created", data_dict)
    notify_greenhouse_change("create", gh, request.user)

    return Response({
        "success": True,
        "message": "Tạo nhà kính thành công.",
        "data": data_dict
    }, status=status.HTTP_201_CREATED)

@api_view(['GET', 'PUT', 'DELETE'])
@permission_classes([IsAuthenticatedMongoUser])
def greenhouse_detail(request, grid):
    try:
        gh = Greenhouse.objects(id=ObjectId(grid)).first()
    except Exception:
        raise ApiError(400, "Mã nhà kính không hợp lệ.")

    if not gh:
        raise ApiError(404, "Không tìm thấy nhà kính.")

    if request.method == 'GET':
        assigned_gh = get_user_assigned_greenhouse_id(request.user)
        if assigned_gh is not None:
            if assigned_gh is False or str(assigned_gh) != str(gh.id):
                raise ApiError(403, "Bạn không có quyền truy cập dữ liệu của nhà kính này.")
        return Response({
            "success": True,
            "data": mongo_to_dict(gh)
        })


    # PUT/DELETE: Cần phân quyền Admin/Manager
    if not request.user or not getattr(request.user, 'is_authenticated', False) or request.user.role not in ['admin', 'manager']:
        raise ApiError(403, "Bạn không có quyền thực hiện thao tác này.")

    if request.method == 'PUT':
        data = request.data
        if 'name' in data and data['name']:
            new_name = data['name'].strip()
            if new_name != gh.name:
                dup = Greenhouse.objects(name__iexact=new_name).first()
                if dup and str(dup.id) != str(gh.id):
                    raise ApiError(400, f'Nhà kính "{new_name}" đã được tạo rồi.')
                gh.name = new_name

        if 'address' in data:
            gh.address = data['address'].strip()
        if 'latitude' in data:
            try:
                gh.latitude = float(data['latitude'])
            except (TypeError, ValueError):
                pass
        if 'longitude' in data:
            try:
                gh.longitude = float(data['longitude'])
            except (TypeError, ValueError):
                pass
        if 'phone' in data:
            gh.phone = data['phone'].strip()
        if 'description' in data:
            gh.description = data['description'].strip()

        if 'area' in data:
            area_raw = data['area']
            if area_raw is None or str(area_raw).strip() == '':
                raise ApiError(400, "Diện tích nhà kính phải là số dương lớn hơn 0 và không vượt quá 100.000 m².")
            try:
                area_val = float(area_raw)
            except (TypeError, ValueError):
                raise ApiError(400, "Diện tích nhà kính phải là số dương lớn hơn 0 và không vượt quá 100.000 m².")
            import math
            if area_val <= 0 or area_val > 100000 or not math.isfinite(area_val):
                raise ApiError(400, "Diện tích nhà kính phải là số dương lớn hơn 0 và không vượt quá 100.000 m².")
            gh.area = area_val

        # Cập nhật trạng thái nhà kính & lý do bảo trì
        if 'status' in data:
            st = str(data['status']).strip().upper()
            if st in ['ACTIVE', 'MAINTENANCE']:
                gh.status = st
        if 'maintenanceReason' in data:
            gh.maintenanceReason = str(data['maintenanceReason']).strip()

        # Cập nhật người phụ trách
        if 'supervisor' in data or 'operator' in data:
            sup_id = data.get('supervisor') or data.get('operator')
            if isinstance(sup_id, list):
                sup_id = sup_id[0] if sup_id else None
            if isinstance(sup_id, dict):
                sup_id = sup_id.get('_id') or sup_id.get('id')
            if sup_id:
                try:
                    from apps.users.models import User
                    sup_user = User.objects(id=ObjectId(sup_id)).first()
                    gh.supervisor = sup_user
                    gh.operator = [sup_user] if sup_user else []
                    if sup_user:
                        User.objects(id=sup_user.id).update(set__greenhouse=gh)
                except Exception:
                    pass
            else:
                if gh.supervisor:
                    try:
                        from apps.users.models import User
                        User.objects(id=gh.supervisor.id).update(set__greenhouse=None)
                    except Exception:
                        pass
                gh.supervisor = None
                gh.operator = []

        if 'image' in request.FILES:
            url = upload_image_to_cloudinary(request.FILES['image'])
            if url:
                gh.image = url

        gh.save()
        from common.serializers import invalidate_serializer_cache
        invalidate_serializer_cache()

        data_dict = mongo_to_dict(gh)
        broadcast("greenhouse_updated", data_dict)
        notify_greenhouse_change("update", gh, request.user)
        return Response({
            "success": True,
            "message": "cập nhật thành công nhà kính",
            "data": data_dict
        })

    if request.method == 'DELETE':
        old_name = gh.name

        # TC-GH-009: Ngăn xóa nhà kính khi còn luống hoặc vụ mùa phụ thuộc
        cages = GreenhouseCage.objects(greenhouse=gh)
        bed_count = Bed.objects(cage__in=cages).count()

        from apps.cultivation.models import CropCycle
        active_cycle_count = CropCycle.objects(
            greenhouse=gh,
            status__in=['ACTIVE', 'HARVESTING', 'PLANNED', 'active', 'harvesting', 'planned']
        ).count()

        if bed_count > 0 or active_cycle_count > 0:
            if bed_count > 0 and active_cycle_count > 0:
                msg = f"Không thể xóa nhà kính vì đang có {bed_count} luống trồng và {active_cycle_count} vụ mùa đang hoạt động. Vui lòng xử lý các dữ liệu liên quan trước."
            elif bed_count > 0:
                msg = f"Không thể xóa nhà kính vì đang có {bed_count} luống trồng. Vui lòng xử lý các dữ liệu liên quan trước."
            else:
                msg = f"Không thể xóa nhà kính vì đang có {active_cycle_count} vụ mùa đang hoạt động. Vui lòng xử lý các dữ liệu liên quan trước."
            raise ApiError(400, msg)

        try:
            from apps.users.models import User
            User.objects(greenhouse=gh.id).update(set__greenhouse=None)
        except Exception:
            pass
        gh.delete()
        from common.serializers import invalidate_serializer_cache
        invalidate_serializer_cache()

        broadcast("greenhouse_deleted", {"id": str(grid)})
        notify_greenhouse_change("delete", gh, request.user, old_name=old_name)
        return Response({
            "success": True,
            "message": "đã xoá nhà kính thành công"
        })
