import re
import datetime
from bson import ObjectId
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework import status

from common.permissions import IsAuthenticatedMongoUser, IsManagerOrAdmin
from common.exceptions import ApiError
from common.serializers import mongo_to_dict
from common.upload import upload_image_to_cloudinary
from common.realtime import broadcast
from common.notifications import send_system_notification
from common.enums import VegetableSoilType
from apps.cultivation.models import Vegetable, SeedBatch, CropCycle

def validate_growth_days(val):
    """
    TC-CROP-006A: Kiểm tra thời gian sinh trưởng phải là số nguyên dương >= 1
    """
    if val is None or str(val).strip() == '':
        return None
    try:
        num = float(val)
        if num < 1 or not num.is_integer():
            raise ApiError(400, "Thời gian sinh trưởng phải là số nguyên dương lớn hơn hoặc bằng 1 ngày.")
        return int(num)
    except (ValueError, TypeError):
        raise ApiError(400, "Thời gian sinh trưởng phải là số nguyên dương lớn hơn hoặc bằng 1 ngày.")

def validate_and_upload_image(file_obj):
    """
    TC-CROP-009A: Kiểm tra định dạng và dung lượng ảnh tải lên
    """
    if not file_obj:
        return None
    name_parts = file_obj.name.split('.')
    ext = name_parts[-1].lower() if len(name_parts) > 1 else ''
    if ext not in ['png', 'jpg', 'jpeg', 'webp']:
        raise ApiError(400, "Định dạng ảnh không hợp lệ. Hệ thống chỉ hỗ trợ tệp PNG, JPG, JPEG hoặc WebP.")
    if file_obj.size > 5 * 1024 * 1024:
        raise ApiError(400, "Dung lượng ảnh vượt quá giới hạn 5MB. Vui lòng chọn tệp nhỏ hơn.")
    url = upload_image_to_cloudinary(file_obj)
    if not url:
        raise ApiError(500, "Tải ảnh lên máy chủ lưu trữ thất bại. Vui lòng thử lại sau.")
    return url

def serialize_crop_with_counts(crop):
    d = mongo_to_dict(crop)
    d['seedBatchesCount'] = SeedBatch.objects(crop=crop).count()
    d['cropCyclesCount'] = CropCycle.objects(crop=crop).count()
    if not d.get('categoryName'):
        d['categoryName'] = 'Rau'
    if not d.get('status'):
        d['status'] = 'active'
    if 'isActive' not in d:
        d['isActive'] = d.get('status') == 'active'
    if not d.get('growthDays') and d.get('harvestTime'):
        try:
            d['growthDays'] = int(round(float(d['harvestTime'])))
        except Exception:
            pass
    return d

@api_view(['GET', 'POST'])
def crop_list(request):
    if request.method == 'GET':
        query = request.GET
        filter_dict = {}

        # Lọc theo danh mục (TC-CROP-010)
        category = query.get('category')
        if category and category.lower() != 'all':
            filter_dict['categoryName__iexact'] = category.strip()

        # Lọc theo trạng thái sử dụng (TC-CROP-017)
        req_status = query.get('status')
        if req_status and req_status.lower() != 'all':
            filter_dict['status'] = req_status.strip().lower()

        search = query.get('search') or query.get('name')
        if search and search.strip():
            s_val = search.strip()
            qs = Vegetable.objects(__raw__={
                "$or": [
                    {"name": {"$regex": s_val, "$options": "i"}},
                    {"scientificName": {"$regex": s_val, "$options": "i"}},
                    {"categoryName": {"$regex": s_val, "$options": "i"}},
                ]
            })
            if filter_dict:
                qs = qs.filter(**filter_dict)
        else:
            qs = Vegetable.objects(**filter_dict)

        total_count = qs.count()
        page = int(query.get('page', 1))
        limit = int(query.get('limit', 20))
        offset = (page - 1) * limit

        crops = qs.order_by('-createdAt').skip(offset).limit(limit)
        data = [serialize_crop_with_counts(c) for c in crops]

        return Response({
            "success": True,
            "data": data,
            "totalCount": total_count
        })

    # POST: Tạo giống cây trồng mới
    data = request.data
    name = (data.get('name') or '').strip()

    # TC-CROP-006: Validation trường bắt buộc
    if not name:
        raise ApiError(400, "Trường này là bắt buộc.")

    # TC-CROP-005: Kiểm tra trùng tên giống cây (không phân biệt chữ hoa/thường)
    if Vegetable.objects(name__iexact=name).first():
        raise ApiError(409, "Tên giống cây này đã tồn tại trong danh mục. Vui lòng nhập tên khác.")

    # TC-CROP-006A: Validation thời gian sinh trưởng
    raw_growth = data.get('growthDays') or data.get('harvestTime')
    growth_days = validate_growth_days(raw_growth)

    # TC-CROP-009: Upload ảnh đại diện giống cây
    image_url = None
    if 'image' in request.FILES:
        image_url = validate_and_upload_image(request.FILES['image'])

    soil_type = data.get('soilType', VegetableSoilType.LOAMY.value)
    if soil_type and not VegetableSoilType.has_value(soil_type):
        raise ApiError(400, f"Loại đất không hợp lệ. Cho phép: {VegetableSoilType.values}")

    category_name = (data.get('categoryName') or 'Rau').strip()
    scientific_name = (data.get('scientificName') or '').strip()

    # TC-CROP-004: Xử lý số lượng (không tự động ép 0)
    raw_qty = data.get('quantity')
    qty = float(raw_qty) if raw_qty not in [None, ''] else None

    # Các thông số nhiệt độ & độ ẩm
    min_temp = float(data['minTemp']) if data.get('minTemp') not in [None, ''] else None
    max_temp = float(data['maxTemp']) if data.get('maxTemp') not in [None, ''] else None
    min_hum = float(data['minHumidity']) if data.get('minHumidity') not in [None, ''] else None
    max_hum = float(data['maxHumidity']) if data.get('maxHumidity') not in [None, ''] else None
    exp_yield = float(data['expectedYield']) if data.get('expectedYield') not in [None, ''] else None
    yield_unit = (data.get('yieldUnit') or 'kg/m²').strip()

    stages_data = data.get('stages') or []
    if not isinstance(stages_data, list):
        stages_data = []

    crop = Vegetable(
        name=name,
        scientificName=scientific_name,
        categoryName=category_name,
        image=image_url,
        harvestTime=float(growth_days) if growth_days else None,
        growthDays=growth_days,
        soilType=soil_type,
        quantity=qty,
        minTemp=min_temp,
        maxTemp=max_temp,
        minHumidity=min_hum,
        maxHumidity=max_hum,
        expectedYield=exp_yield,
        yieldUnit=yield_unit,
        description=data.get('description', ''),
        status='active',
        isActive=True,
        stages=stages_data
    )
    crop.save()
    c_dict = serialize_crop_with_counts(crop)
    try:
        broadcast("crop_created", c_dict)
        send_system_notification(
            title="🌱 Giống cây trồng mới",
            message=f"Đã thêm giống cây '{crop.name}' vào danh mục nông sản.",
            notif_type="crop_cycle",
            severity="info",
            reference_id=str(crop.id),
            reference_type="Vegetable"
        )
    except Exception:
        pass

    return Response({
        "success": True,
        "message": f'Tạo giống cây "{crop.name}" thành công',
        "data": c_dict
    }, status=status.HTTP_201_CREATED)

@api_view(['GET', 'PUT', 'DELETE'])
def crop_detail(request, cropid):
    try:
        crop = Vegetable.objects(id=ObjectId(cropid)).first()
    except Exception:
        raise ApiError(400, "ID giống cây trồng không hợp lệ.")

    if not crop:
        raise ApiError(404, "Không tìm thấy loại cây trồng.")

    if request.method == 'GET':
        return Response({
            "success": True,
            "data": serialize_crop_with_counts(crop)
        })

    if request.method == 'PUT':
        data = request.data

        # TC-CROP-005A: Kiểm tra trùng tên khi chỉnh sửa (loại trừ chính bản ghi đang sửa)
        if 'name' in data:
            new_name = (data['name'] or '').strip()
            if not new_name:
                raise ApiError(400, "Trường này là bắt buộc.")
            dup = Vegetable.objects(name__iexact=new_name, id__ne=crop.id).first()
            if dup:
                raise ApiError(409, "Tên giống cây này đã tồn tại trong danh mục. Vui lòng nhập tên khác.")
            crop.name = new_name

        if 'scientificName' in data:
            crop.scientificName = (data['scientificName'] or '').strip()

        if 'categoryName' in data:
            crop.categoryName = (data['categoryName'] or 'Rau').strip()

        # TC-CROP-006A: Validation thời gian sinh trưởng
        if 'growthDays' in data or 'harvestTime' in data:
            raw_g = data.get('growthDays') if 'growthDays' in data else data.get('harvestTime')
            if raw_g not in [None, '']:
                g_days = validate_growth_days(raw_g)
                crop.growthDays = g_days
                crop.harvestTime = float(g_days)
            else:
                crop.growthDays = None
                crop.harvestTime = None

        if 'soilType' in data:
            if not VegetableSoilType.has_value(data['soilType']):
                raise ApiError(400, f"Loại đất không hợp lệ. Cho phép: {VegetableSoilType.values}")
            crop.soilType = data['soilType']

        if 'description' in data:
            crop.description = data['description']

        if 'quantity' in data:
            raw_q = data['quantity']
            crop.quantity = float(raw_q) if raw_q not in [None, ''] else None

        if 'minTemp' in data:
            crop.minTemp = float(data['minTemp']) if data['minTemp'] not in [None, ''] else None
        if 'maxTemp' in data:
            crop.maxTemp = float(data['maxTemp']) if data['maxTemp'] not in [None, ''] else None
        if 'minHumidity' in data:
            crop.minHumidity = float(data['minHumidity']) if data['minHumidity'] not in [None, ''] else None
        if 'maxHumidity' in data:
            crop.maxHumidity = float(data['maxHumidity']) if data['maxHumidity'] not in [None, ''] else None
        if 'expectedYield' in data:
            crop.expectedYield = float(data['expectedYield']) if data['expectedYield'] not in [None, ''] else None
        if 'yieldUnit' in data:
            crop.yieldUnit = (data['yieldUnit'] or 'kg/m²').strip()

        if 'stages' in data and isinstance(data['stages'], list):
            crop.stages = data['stages']

        # TC-CROP-017: Cập nhật trạng thái sử dụng
        if 'status' in data:
            new_st = (data['status'] or 'active').strip().lower()
            if new_st in ['active', 'inactive']:
                crop.status = new_st
                crop.isActive = (new_st == 'active')
                if new_st == 'inactive':
                    crop.deactivationReason = data.get('deactivationReason', crop.deactivationReason)
                    crop.deactivationNote = data.get('deactivationNote', crop.deactivationNote)
                    crop.deactivatedAt = datetime.datetime.utcnow()
                else:
                    crop.deactivationReason = ''
                    crop.deactivationNote = ''
                    crop.deactivatedAt = None

        # TC-CROP-009: Upload ảnh mới (nếu không chọn ảnh mới thì giữ nguyên ảnh cũ)
        if 'image' in request.FILES:
            new_img = validate_and_upload_image(request.FILES['image'])
            if new_img:
                crop.image = new_img
        elif data.get('removeImage') in [True, 'true', '1']:
            crop.image = None

        crop.save()
        c_dict = serialize_crop_with_counts(crop)
        try:
            broadcast("crop_updated", c_dict)
            send_system_notification(
                title="🌱 Cập nhật giống cây trồng",
                message=f"Đã cập nhật thông tin giống cây '{crop.name}'.",
                notif_type="crop_cycle",
                severity="info",
                reference_id=str(crop.id),
                reference_type="Vegetable"
            )
        except Exception:
            pass

        return Response({
            "success": True,
            "message": f'Cập nhật giống cây "{crop.name}" thành công',
            "data": c_dict,
            "updateCrop": c_dict
        })

    # TC-CROP-003: Chặn xóa giống cây đang được sử dụng
    if request.method == 'DELETE':
        seed_count = SeedBatch.objects(crop=crop).count()
        cycle_count = CropCycle.objects(crop=crop).count()

        if seed_count > 0 or cycle_count > 0:
            raise ApiError(
                400,
                f"Không thể xóa giống cây đang được sử dụng trong {seed_count} lô hạt giống và {cycle_count} vụ mùa. Vui lòng chuyển sang trạng thái Ngưng sử dụng thay vì xóa."
            )

        old_name = crop.name
        crop_id_str = str(crop.id)
        crop.delete()
        try:
            broadcast("crop_deleted", {"id": crop_id_str})
            send_system_notification(
                title="🌱 Xóa giống cây trồng",
                message=f"Đã xóa giống cây '{old_name}' khỏi danh mục.",
                notif_type="crop_cycle",
                severity="warning",
                reference_id=crop_id_str,
                reference_type="Vegetable"
            )
        except Exception:
            pass

        return Response({
            "success": True,
            "message": f'Đã xóa giống cây "{old_name}" thành công.'
        })

@api_view(['POST', 'PUT'])
def crop_toggle_status(request, cropid):
    """
    TC-CROP-017: Chuyển đổi trạng thái ngưng sử dụng / kích hoạt lại giống cây
    """
    try:
        crop = Vegetable.objects(id=ObjectId(cropid)).first()
    except Exception:
        raise ApiError(400, "ID giống cây trồng không hợp lệ.")

    if not crop:
        raise ApiError(404, "Không tìm thấy giống cây trồng.")

    data = request.data
    target_status = data.get('status')
    if not target_status:
        # Tự động đảo trạng thái nếu không truyền cụ thể
        target_status = 'inactive' if crop.status == 'active' else 'active'

    if target_status not in ['active', 'inactive']:
        raise ApiError(400, "Trạng thái không hợp lệ. Cho phép: 'active', 'inactive'.")

    crop.status = target_status
    crop.isActive = (target_status == 'active')

    if target_status == 'inactive':
        crop.deactivationReason = (data.get('reason') or data.get('deactivationReason') or 'Lý do khác').strip()
        crop.deactivationNote = (data.get('note') or data.get('deactivationNote') or '').strip()
        crop.deactivatedAt = datetime.datetime.utcnow()
    else:
        crop.deactivationReason = ''
        crop.deactivationNote = ''
        crop.deactivatedAt = None

    crop.save()
    c_dict = serialize_crop_with_counts(crop)
    try:
        broadcast("crop_updated", c_dict)
    except Exception:
        pass

    action_label = "ngưng sử dụng" if target_status == 'inactive' else "kích hoạt lại"
    return Response({
        "success": True,
        "message": f'Đã {action_label} giống cây "{crop.name}" thành công.',
        "data": c_dict
    })
