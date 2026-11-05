import datetime
from bson import ObjectId
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework import status

from common.permissions import IsAuthenticatedMongoUser, get_user_assigned_greenhouse_id
from common.exceptions import ApiError
from common.serializers import mongo_to_dict
from common.upload import upload_image_to_cloudinary
from common.realtime import broadcast
from common.enums import BedStatus, GrowthStatus, PestStatus, GrowthStage, UserRole
from apps.greenhouses.models import Bed, GreenhouseCage
from apps.cultivation.models import Vegetable
from apps.greenhouses.notifications import notify_bed_change

@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticatedMongoUser])
def bed_list(request):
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
            valid_cages = list(GreenhouseCage.objects(greenhouse=ObjectId(assigned_gh)).scalar('id'))
            if query.get('cage'):
                req_cage = ObjectId(query.get('cage'))
                if req_cage in valid_cages:
                    filter_dict['cage'] = req_cage
                else:
                    return Response({
                        "success": True,
                        "data": [],
                        "totalCount": 0
                    })
            else:
                filter_dict['cage__in'] = valid_cages
        elif query.get('cage'):
            filter_dict['cage'] = ObjectId(query.get('cage'))

        if query.get('status'):
            filter_dict['status'] = query.get('status')
        if query.get('growthStatus'):
            filter_dict['growthStatus'] = query.get('growthStatus')
        if query.get('pestStatus'):
            filter_dict['pestStatus'] = query.get('pestStatus')

        name = query.get('name')
        if name:
            qs = Bed.objects(name__icontains=name, **filter_dict)
        else:
            qs = Bed.objects(**filter_dict)

        total_count = qs.count()
        page = int(query.get('page', 1))
        limit = int(query.get('limit', 20))
        offset = (page - 1) * limit

        beds = qs.skip(offset).limit(limit)
        data = [mongo_to_dict(b) for b in beds]

        return Response({
            "success": True,
            "data": data,
            "totalCount": total_count
        })

    # POST: Tạo luống (Admin, Manager, Staff)
    if not request.user or not getattr(request.user, 'is_authenticated', False) or request.user.role not in ['admin', 'manager', 'staff']:
        raise ApiError(403, "Bạn không có quyền tạo luống canh tác.")
    data = request.data
    name = data.get('name', '').strip()
    cage_id = data.get('cage')
    if not name or not cage_id:
        raise ApiError(400, "Vui lòng cung cấp tên luống và ID lồng kính.")

    cage = GreenhouseCage.objects(id=ObjectId(cage_id)).first()
    if not cage:
        raise ApiError(404, "Không tìm thấy lồng kính.")

    # TC-BED-NAME: Kiểm tra trùng tên luống trong cùng lồng kính
    if Bed.objects(cage=cage.id, name__iexact=name).first():
        raise ApiError(400, f'Tên luống "{name}" đã tồn tại. Vui lòng chọn tên khác.')

    # BR-BED-005: Kiểm tra giới hạn 200 luống canh tác trong 1 lồng kính
    cage_bed_count = Bed.objects(cage=cage.id).count()
    if cage_bed_count >= 200:
        raise ApiError(400, f"Lồng kính '{cage.name}' đã đạt giới hạn tối đa 200 luống canh tác (LIMIT_BEDS_PER_CAGE=200).")

    assigned_gh = get_user_assigned_greenhouse_id(request.user)
    if assigned_gh is not None:
        cage_gh = getattr(cage, 'greenhouse', None)
        cage_gh_id = getattr(cage_gh, 'id', cage_gh) if cage_gh else None
        if assigned_gh is False or str(assigned_gh) != str(cage_gh_id):
            raise ApiError(403, "Bạn chỉ có thể tạo luống trong nhà kính được phân công.")

    length_val = float(data.get('length')) if data.get('length') not in [None, ''] else None
    width_val = float(data.get('width')) if data.get('width') not in [None, ''] else None
    size_val = float(data.get('size')) if data.get('size') not in [None, ''] else (round(length_val * width_val, 2) if length_val and width_val else None)

    # TC-BED-019: Kiểm soát diện tích luống so với diện tích khả dụng của lồng/nhà kính
    if size_val is not None:
        if size_val <= 0:
            raise ApiError(400, "Diện tích luống phải là số dương lớn hơn 0.")
        if getattr(cage, 'area', None) and float(cage.area) > 0:
            cage_area = float(cage.area)
            existing_beds_size = sum(float(b.size or 0) for b in Bed.objects(cage=cage.id))
            if existing_beds_size + size_val > cage_area:
                total_proj = int(existing_beds_size + size_val) if (existing_beds_size + size_val).is_integer() else round(existing_beds_size + size_val, 2)
                max_avail = int(cage_area) if cage_area.is_integer() else round(cage_area, 2)
                raise ApiError(400, f"Tổng diện tích luống dự kiến là {total_proj} m², vượt quá diện tích khả dụng của lồng là {max_avail} m².")
        elif getattr(cage, 'greenhouse', None) and getattr(cage.greenhouse, 'area', None) and float(cage.greenhouse.area) > 0:
            gh_area = float(cage.greenhouse.area)
            existing_beds_size = sum(float(b.size or 0) for b in Bed.objects(cage=cage.id))
            if existing_beds_size + size_val > gh_area:
                total_proj = int(existing_beds_size + size_val) if (existing_beds_size + size_val).is_integer() else round(existing_beds_size + size_val, 2)
                max_avail = int(gh_area) if gh_area.is_integer() else round(gh_area, 2)
                raise ApiError(400, f"Tổng diện tích luống dự kiến là {total_proj} m², vượt quá diện tích khả dụng của nhà kính là {max_avail} m².")


    image_url = None
    if 'image' in request.FILES:
        image_url = upload_image_to_cloudinary(request.FILES['image'])

    crops_list = []
    if 'crops' in data:
        raw_crops = data['crops'] if isinstance(data['crops'], list) else [data['crops']]
        for c in raw_crops:
            try:
                c_id = c.get('_id') if isinstance(c, dict) else (c.get('id') if isinstance(c, dict) else c)
                if c_id and ObjectId.is_valid(str(c_id)):
                    v = Vegetable.objects(id=ObjectId(str(c_id))).first()
                    if v and v not in crops_list:
                        crops_list.append(v)
            except Exception:
                pass

    bed_status = data.get('status', BedStatus.EMPTY.value)
    growth_status = data.get('growthStatus', GrowthStatus.NONE.value)
    growth_stage = data.get('growthStage', GrowthStage.NONE.value if bed_status != BedStatus.PLANTED.value else GrowthStage.PHAT_TRIEN.value)
    if bed_status != BedStatus.PLANTED.value:
        growth_status = GrowthStatus.NONE.value
        growth_stage = GrowthStage.NONE.value

    length_val = float(data.get('length')) if data.get('length') not in [None, ''] else None
    width_val = float(data.get('width')) if data.get('width') not in [None, ''] else None
    size_val = float(data.get('size')) if data.get('size') not in [None, ''] else (round(length_val * width_val, 2) if length_val and width_val else None)

    # FR-BED-002: Chuẩn hóa loại đất canh tác (soilType: Loamy, Sandy, Clay, Silty, Peaty, Saline)
    raw_soil = str(data.get('soilType') or data.get('substrateType') or 'Loamy').strip()
    soil_mapping = {
        'loamy': 'Loamy', 'clay': 'Clay', 'sandy': 'Sandy', 'silty': 'Silty', 'peaty': 'Peaty', 'saline': 'Saline',
        'đất thịt': 'Loamy', 'đất thịt màu mỡ': 'Loamy', 'đất thịt tự nhiên': 'Loamy',
        'đất sét': 'Clay', 'đất sét giữ nước': 'Clay',
        'đất cát': 'Sandy', 'đất cát pha': 'Sandy',
        'đất phù sa': 'Silty', 'đất phù sa / bùn': 'Silty', 'đất bùn': 'Silty',
        'đất than bùn': 'Peaty', 'đất than bùn hữu cơ': 'Peaty',
        'đất nhiễm mặn': 'Saline',
    }
    normalized_soil = soil_mapping.get(raw_soil.lower(), raw_soil if raw_soil in ['Loamy', 'Sandy', 'Clay', 'Silty', 'Peaty', 'Saline'] else 'Loamy')
    
    substrate_val = data.get('substrateType')
    if not substrate_val:
        substrate_default_map = {
            'Loamy': 'Đất thịt màu mỡ (Loamy)',
            'Sandy': 'Đất cát pha (Sandy)',
            'Clay': 'Đất sét giữ nước (Clay)',
            'Silty': 'Đất phù sa / bùn (Silty)',
            'Peaty': 'Đất than bùn hữu cơ (Peaty)',
            'Saline': 'Đất nhiễm mặn (Saline)',
        }
        substrate_val = substrate_default_map.get(normalized_soil, f"Đất {normalized_soil}")

    bed = Bed(
        name=name,
        cage=cage,
        size=size_val,
        length=length_val,
        width=width_val,
        height=float(data.get('height')) if data.get('height') not in [None, ''] else None,
        soilType=normalized_soil,
        substrateType=str(substrate_val).strip(),
        irrigationType=str(data.get('irrigationType', 'Tưới nhỏ giọt rải luống')).strip(),
        targetPh=float(data.get('targetPh', 6.5)) if data.get('targetPh') not in [None, ''] else 6.5,
        targetEc=float(data.get('targetEc')) if data.get('targetEc') not in [None, ''] else None,
        maxPlantCapacity=int(data.get('maxPlantCapacity')) if data.get('maxPlantCapacity') not in [None, ''] else None,
        currentPlantCount=int(data.get('currentPlantCount')) if data.get('currentPlantCount') not in [None, ''] else None,
        pestDetail=str(data.get('pestDetail', '')).strip(),
        notes=str(data.get('notes', '')).strip(),
        status=bed_status,
        growthStatus=growth_status,
        growthStage=growth_stage,
        pestStatus=data.get('pestStatus', PestStatus.NONE.value),
        crops=crops_list,
        image=image_url
    )
    # Ghi nhận sự kiện khởi tạo vào nhật ký lịch sử luống
    init_log = {
        "_id": str(ObjectId()),
        "action": "CREATE",
        "type": "Tạo luống",
        "description": f"Khởi tạo luống '{name}' với diện tích {size_val or 0} m², loại đất {normalized_soil}.",
        "actor": getattr(request.user, 'name', 'Quản trị viên'),
        "createdAt": datetime.datetime.utcnow().isoformat()
    }
    bed.historyLogs = [init_log]
    bed.save()
    if not bed.bedCode:
        bed.bedCode = data.get('bedCode', f"BED-{str(bed.id)[-6:].upper()}").strip()
        bed.save()

    cage.beds.append(bed)
    cage.save()

    data_dict = mongo_to_dict(bed)
    broadcast("bed_created", data_dict)
    notify_bed_change("create", bed, request.user, cage=cage)

    return Response({
        "success": True,
        "message": f'Tạo luống "{name}" thành công.',
        "data": data_dict
    }, status=status.HTTP_201_CREATED)

@api_view(['GET', 'PUT', 'DELETE'])
@permission_classes([IsAuthenticatedMongoUser])
def bed_detail(request, bedid):
    try:
        bed = Bed.objects(id=ObjectId(bedid)).first()
    except Exception:
        raise ApiError(400, "ID luống không hợp lệ.")

    if not bed:
        raise ApiError(404, "Không tìm thấy luống đất.")

    assigned_gh = get_user_assigned_greenhouse_id(request.user)
    if assigned_gh is not None:
        cage = getattr(bed, 'cage', None)
        cage_gh = getattr(cage, 'greenhouse', None) if cage else None
        cage_gh_id = getattr(cage_gh, 'id', cage_gh) if cage_gh else None
        if assigned_gh is False or str(assigned_gh) != str(cage_gh_id):
            raise ApiError(403, "Bạn không có quyền truy cập luống này.")

    if request.method == 'GET':

        return Response({
            "success": True,
            "data": mongo_to_dict(bed)
        })

    if request.method == 'PUT':
        if not request.user or not getattr(request.user, 'is_authenticated', False) or request.user.role not in [UserRole.ADMIN.value, UserRole.MANAGER.value, UserRole.STAFF.value]:
            raise ApiError(403, "Bạn không có quyền cập nhật luống canh tác.")

        data = request.data
        if 'name' in data and data['name']:
            new_name = data['name'].strip()
            if not new_name:
                raise ApiError(400, "Vui lòng nhập tên luống.")
            if new_name.lower() != bed.name.lower():
                target_cage_id = bed.cage.id if bed.cage else None
                if target_cage_id and Bed.objects(cage=target_cage_id, name__iexact=new_name, id__ne=bed.id).first():
                    raise ApiError(400, f'Tên luống "{new_name}" đã tồn tại. Vui lòng chọn tên khác.')
            bed.name = new_name

        # Cập nhật danh sách cây trồng (crops)
        if 'crops' in data:
            raw_crops = data['crops']
            if isinstance(raw_crops, str):
                import json
                try:
                    raw_crops = json.loads(raw_crops)
                except Exception:
                    if ',' in raw_crops:
                        raw_crops = [x.strip() for x in raw_crops.split(',') if x.strip()]
                    elif raw_crops.strip():
                        raw_crops = [raw_crops.strip()]
                    else:
                        raw_crops = []
            if not isinstance(raw_crops, list):
                raw_crops = [raw_crops] if raw_crops else []
            resolved_crops = []
            for item in raw_crops:
                try:
                    c_id = item.get('_id') if isinstance(item, dict) else (item.get('id') if isinstance(item, dict) else item)
                    if c_id and ObjectId.is_valid(str(c_id)):
                        veg = Vegetable.objects(id=ObjectId(str(c_id))).first()
                        if veg and veg not in resolved_crops:
                            resolved_crops.append(veg)
                except Exception:
                    pass
            bed.crops = resolved_crops

        if 'status' in data:
            new_status = data['status']
            if not BedStatus.has_value(new_status):
                raise ApiError(400, f"Trạng thái luống không hợp lệ. Cho phép: {', '.join(BedStatus.values)}")
            has_crops = bool(bed.crops and len(bed.crops) > 0)
            if new_status == BedStatus.PLANTED.value and not has_crops:
                from apps.cultivation.models import CropCycle
                from mongoengine.queryset.visitor import Q
                cy = CropCycle.objects(
                    Q(bed=bed.id) | Q(allocations__bed=bed.id),
                    status__in=['ACTIVE', 'HARVESTING']
                ).first()
                if cy and cy.crop:
                    if cy.crop not in bed.crops:
                        bed.crops.append(cy.crop)
                    has_crops = True
                    if (not getattr(bed, 'growthStage', None) or bed.growthStage == GrowthStage.NONE.value) and 'growthStage' not in data:
                        bed.growthStage = cy.stage or GrowthStage.PHAT_TRIEN.value

            if new_status == BedStatus.PLANTED.value and not has_crops:
                raise ApiError(400, "Không thể chọn trạng thái 'Đang trồng' khi luống chưa có giống cây hoặc chưa có Vụ mùa.")
            bed.status = new_status
            if new_status != BedStatus.PLANTED.value:
                bed.growthStatus = GrowthStatus.NONE.value
                bed.growthStage = GrowthStage.NONE.value
                bed.currentPlantCount = 0
                bed.crops = []
                bed.cropCycle = None
            else:
                if bed.growthStatus == GrowthStatus.NONE.value and 'growthStatus' not in data:
                    bed.growthStatus = GrowthStatus.GOOD.value
                if (not getattr(bed, 'growthStage', None) or bed.growthStage == GrowthStage.NONE.value) and 'growthStage' not in data:
                    bed.growthStage = GrowthStage.PHAT_TRIEN.value

        if 'growthStatus' in data:
            if not GrowthStatus.has_value(data['growthStatus']):
                raise ApiError(400, f"Trạng thái sinh trưởng không hợp lệ. Cho phép: {', '.join(GrowthStatus.values)}")
            if bed.status == BedStatus.PLANTED.value:
                bed.growthStatus = data['growthStatus']
            else:
                bed.growthStatus = GrowthStatus.NONE.value
        elif bed.status == BedStatus.PLANTED.value and bed.growthStatus == GrowthStatus.NONE.value:
            bed.growthStatus = GrowthStatus.GOOD.value

        if 'growthStage' in data:
            if not GrowthStage.has_value(data['growthStage']):
                raise ApiError(400, f"Giai đoạn phát triển không hợp lệ. Cho phép: {', '.join(GrowthStage.values)}")
            if bed.status == BedStatus.PLANTED.value:
                bed.growthStage = data['growthStage']
                # TC-BED-STAGE: Tự động đồng bộ hai chiều sang Vụ Mùa đang hoạt động trên luống
                if data['growthStage'] != GrowthStage.NONE.value:
                    from apps.cultivation.models import CropCycle
                    from mongoengine.queryset.visitor import Q
                    active_cyc = CropCycle.objects(
                        Q(bed=bed.id) | Q(allocations__bed=bed.id),
                        status__in=['ACTIVE', 'HARVESTING']
                    ).first()
                    if active_cyc and active_cyc.stage != data['growthStage']:
                        active_cyc.stage = data['growthStage']
                        active_cyc.save()
                        try:
                            broadcast("crop_cycle_updated", mongo_to_dict(active_cyc))
                        except Exception:
                            pass
            else:
                bed.growthStage = GrowthStage.NONE.value
        elif bed.status == BedStatus.PLANTED.value and (not getattr(bed, 'growthStage', None) or bed.growthStage == GrowthStage.NONE.value):
            bed.growthStage = GrowthStage.PHAT_TRIEN.value

        if 'pestStatus' in data:
            if not PestStatus.has_value(data['pestStatus']):
                raise ApiError(400, f"Tình trạng sâu bệnh không hợp lệ. Cho phép: {', '.join(PestStatus.values)}")
        if 'cage' in data or 'cageId' in data:
            new_cage_id = data.get('cage') or data.get('cageId')
            if new_cage_id and ObjectId.is_valid(str(new_cage_id)):
                target_cage = GreenhouseCage.objects(id=ObjectId(str(new_cage_id))).first()
                if target_cage and (not bed.cage or str(bed.cage.id) != str(target_cage.id)):
                    if bed.cage:
                        GreenhouseCage.objects(id=bed.cage.id).update(pull__beds=bed)
                    bed.cage = target_cage
                    if bed not in target_cage.beds:
                        target_cage.beds.append(bed)
                        target_cage.save()

        if 'bedCode' in data:
            bed.bedCode = data['bedCode'].strip() if data['bedCode'] else None
        elif not getattr(bed, 'bedCode', None):
            bed.bedCode = f"BED-{str(bed.id)[-6:].upper()}"

        if 'length' in data:
            bed.length = float(data['length']) if data['length'] not in [None, ''] else None
        if 'width' in data:
            bed.width = float(data['width']) if data['width'] not in [None, ''] else None
        if 'height' in data:
            bed.height = float(data['height']) if data['height'] not in [None, ''] else None

        if 'size' in data and data['size'] not in [None, '']:
            bed.size = float(data['size'])
        elif bed.length and bed.width:
            bed.size = round(bed.length * bed.width, 2)

        if 'soilType' in data:
            raw_soil = str(data['soilType']).strip()
            soil_mapping = {
                'loamy': 'Loamy', 'clay': 'Clay', 'sandy': 'Sandy', 'silty': 'Silty', 'peaty': 'Peaty', 'saline': 'Saline',
                'đất thịt': 'Loamy', 'đất thịt màu mỡ': 'Loamy', 'đất thịt tự nhiên': 'Loamy',
                'đất sét': 'Clay', 'đất sét giữ nước': 'Clay',
                'đất cát': 'Sandy', 'đất cát pha': 'Sandy',
                'đất phù sa': 'Silty', 'đất phù sa / bùn': 'Silty', 'đất bùn': 'Silty',
                'đất than bùn': 'Peaty', 'đất than bùn hữu cơ': 'Peaty',
                'đất nhiễm mặn': 'Saline',
            }
            bed.soilType = soil_mapping.get(raw_soil.lower(), raw_soil if raw_soil in ['Loamy', 'Sandy', 'Clay', 'Silty', 'Peaty', 'Saline'] else (bed.soilType or 'Loamy'))
            if 'substrateType' not in data:
                substrate_default_map = {
                    'Loamy': 'Đất thịt màu mỡ (Loamy)',
                    'Sandy': 'Đất cát pha (Sandy)',
                    'Clay': 'Đất sét giữ nước (Clay)',
                    'Silty': 'Đất phù sa / bùn (Silty)',
                    'Peaty': 'Đất than bùn hữu cơ (Peaty)',
                    'Saline': 'Đất nhiễm mặn (Saline)',
                }
                bed.substrateType = substrate_default_map.get(bed.soilType, f"Đất {bed.soilType}")

        if 'substrateType' in data:
            bed.substrateType = str(data['substrateType']).strip()
        if 'irrigationType' in data:
            bed.irrigationType = str(data['irrigationType']).strip()
        if 'targetPh' in data:
            bed.targetPh = float(data['targetPh']) if data['targetPh'] not in [None, ''] else None
        if 'targetEc' in data:
            bed.targetEc = float(data['targetEc']) if data['targetEc'] not in [None, ''] else None
        if 'maxPlantCapacity' in data:
            bed.maxPlantCapacity = int(data['maxPlantCapacity']) if data['maxPlantCapacity'] not in [None, ''] else None
        if 'currentPlantCount' in data:
            if data['currentPlantCount'] not in [None, '']:
                new_plant_count = int(data['currentPlantCount'])
                # Smart validation: Nếu luống chỉ có 1 giống cây thuộc Vụ Mùa đang hoạt động
                from apps.cultivation.models import CropCycle
                from mongoengine.queryset.visitor import Q
                act_cycle = CropCycle.objects(
                    Q(bed=bed.id) | Q(allocations__bed=bed.id),
                    status__in=['ACTIVE', 'HARVESTING']
                ).first()
                if act_cycle:
                    cycle_qty = 0
                    if act_cycle.allocations and len(act_cycle.allocations) > 0:
                        for a in act_cycle.allocations:
                            if a.bed and str(a.bed.id) == str(bed.id):
                                cycle_qty = float(a.allocatedQuantity or 0)
                                break
                    if cycle_qty <= 0:
                        cycle_qty = float(act_cycle.plantedQuantity or 0)
                    
                    if len(bed.crops) <= 1 and cycle_qty > 0:
                        if new_plant_count > cycle_qty:
                            crop_name = act_cycle.crop.name if act_cycle.crop else "cây"
                            raise ApiError(400, f"Vụ '{act_cycle.name}' chỉ gieo trồng {int(cycle_qty)} {crop_name}. Luống chỉ có duy nhất 1 giống cây này nên số cây thực tế không thể vượt quá {int(cycle_qty)} cây. Nếu trồng xen canh, vui lòng thêm giống cây khác vào luống.")
                if bed.status != BedStatus.PLANTED.value:
                    bed.currentPlantCount = 0
                else:
                    bed.currentPlantCount = new_plant_count
            else:
                bed.currentPlantCount = None
        if 'pestDetail' in data:
            bed.pestDetail = str(data['pestDetail']).strip()
        if 'notes' in data:
            bed.notes = str(data['notes']).strip()

        if 'image' in request.FILES:
            url = upload_image_to_cloudinary(request.FILES['image'])
            if url:
                bed.image = url
        bed.save()
        data_dict = mongo_to_dict(bed)
        broadcast("bed_updated", data_dict)
        notify_bed_change("update", bed, request.user)
        return Response({
            "success": True,
            "message": "Cập nhật luống thành công",
            "data": data_dict
        })

    if request.method == 'DELETE':
        if not request.user or not getattr(request.user, 'is_authenticated', False) or request.user.role not in ['admin', 'manager']:
            raise ApiError(403, "Bạn không có quyền xóa luống canh tác.")

        old_name = bed.name
        old_code = bed.bedCode
        cage_obj = bed.cage
        try:
            bed_obj_id = ObjectId(bedid)
            from bson.dbref import DBRef
            GreenhouseCage.objects().update(pull__beds=bed)
            GreenhouseCage._get_collection().update_many(
                {},
                {"$pull": {"beds": {"$in": [bed_obj_id, DBRef("beds", bed_obj_id)]}}}
            )
        except Exception:
            if bed.cage:
                GreenhouseCage.objects(id=bed.cage.id).update(pull__beds=bed)
        bed.delete()
        broadcast("bed_deleted", {"id": str(bedid)})
        notify_bed_change("delete", bed, request.user, cage=cage_obj, old_name=old_name, old_code=old_code)
        return Response({
            "success": True,
            "message": "Xóa luống thành công"
        })

@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticatedMongoUser])
def bed_monitoring_logs(request, bedid):
    try:
        bed = Bed.objects(id=ObjectId(bedid)).first()
    except Exception:
        raise ApiError(400, "ID luống không hợp lệ.")

    if not bed:
        raise ApiError(404, "Không tìm thấy luống đất.")

    if request.method == 'GET':
        return Response({
            "success": True,
            "data": bed.monitoringLogs or []
        })

    # POST: Thêm nhật ký giám sát
    data = request.data
    log_entry = {
        "_id": str(ObjectId()),
        "checkDate": datetime.datetime.utcnow().isoformat(),
        "status": data.get('status', 'normal'),
        "remarks": data.get('remarks', '')
    }
    bed.monitoringLogs.append(log_entry)
    bed.lastCheckedAt = datetime.datetime.utcnow()
    bed.save()

    broadcast("bed_updated", mongo_to_dict(bed))

    return Response({
        "success": True,
        "message": "Thêm nhật ký giám sát thành công",
        "data": log_entry
    }, status=status.HTTP_201_CREATED)

@api_view(['PUT'])
@permission_classes([IsAuthenticatedMongoUser])
def update_bed_status(request, bedid):
    if not request.user or not getattr(request.user, 'is_authenticated', False) or request.user.role not in [UserRole.ADMIN.value, UserRole.MANAGER.value, UserRole.STAFF.value]:
        raise ApiError(403, "Bạn không có quyền cập nhật trạng thái luống.")

    try:
        bed = Bed.objects(id=ObjectId(bedid)).first()
    except Exception:
        raise ApiError(400, "ID luống không hợp lệ.")

    if not bed:
        raise ApiError(404, "Không tìm thấy luống.")

    data = request.data

    # Cập nhật danh sách cây trồng nếu có
    if 'crops' in data:
        raw_crops = data['crops']
        if isinstance(raw_crops, str):
            import json
            try:
                raw_crops = json.loads(raw_crops)
            except Exception:
                if ',' in raw_crops:
                    raw_crops = [x.strip() for x in raw_crops.split(',') if x.strip()]
                elif raw_crops.strip():
                    raw_crops = [raw_crops.strip()]
                else:
                    raw_crops = []
        if not isinstance(raw_crops, list):
            raw_crops = [raw_crops] if raw_crops else []
        resolved_crops = []
        for item in raw_crops:
            try:
                c_id = item.get('_id') if isinstance(item, dict) else (item.get('id') if isinstance(item, dict) else item)
                if c_id and ObjectId.is_valid(str(c_id)):
                    veg = Vegetable.objects(id=ObjectId(str(c_id))).first()
                    if veg and veg not in resolved_crops:
                        resolved_crops.append(veg)
            except Exception:
                pass
        bed.crops = resolved_crops

    if 'status' in data:
        new_status = data['status']
        if not BedStatus.has_value(new_status):
            raise ApiError(400, f"Trạng thái luống không hợp lệ. Cho phép: {', '.join(BedStatus.values)}")
        has_planted_crop = bool(bed.crops and len(bed.crops) > 0)
        if not has_planted_crop:
            from apps.cultivation.models import CropCycle
            from mongoengine.queryset.visitor import Q
            cy = CropCycle.objects(
                Q(bed=bed.id) | Q(allocations__bed=bed.id),
                status__in=['ACTIVE', 'PLANNED', 'HARVESTING']
            ).first()
            if cy and cy.crop:
                if cy.crop not in bed.crops:
                    bed.crops.append(cy.crop)
                has_planted_crop = True
                if (not getattr(bed, 'growthStage', None) or bed.growthStage == GrowthStage.NONE.value) and 'growthStage' not in data:
                    bed.growthStage = cy.stage or GrowthStage.PHAT_TRIEN.value

        if new_status == BedStatus.PLANTED.value and not has_planted_crop:
            raise ApiError(400, "Không thể chọn trạng thái 'Đang trồng' khi luống chưa có giống cây hoặc chưa có Vụ mùa.")
        if new_status == 'harvested' and bed.status == 'planted':
            now = datetime.datetime.utcnow()
            startDate = getattr(bed.cropCycle, 'startDate', None) or bed.createdAt or now
            if not bed.historyLogs:
                bed.historyLogs = []
            bed.historyLogs.append({
                "crops": [str(c.id) for c in bed.crops] if bed.crops else [],
                "cropCycle": {
                    "startDate": startDate.isoformat() if hasattr(startDate, 'isoformat') else str(startDate),
                    "harvestDate": now.isoformat()
                },
                "status": "harvested",
                "note": data.get('note', 'Thu hoạch theo quy trình nhà kính'),
                "createdAt": now.isoformat()
            })
            bed.crops = []
            from common.notifications import send_system_notification
            send_system_notification(
                title="Thu hoạch luống canh tác",
                message=f"Luống {bed.name} đã được thu hoạch và giải phóng đất canh tác.",
                notif_type="harvest",
                severity="success",
                reference_id=str(bed.id),
                reference_type="Bed",
                bed_id=bed
            )
        bed.status = new_status
        if new_status != BedStatus.PLANTED.value:
            bed.growthStatus = GrowthStatus.NONE.value
            bed.growthStage = GrowthStage.NONE.value
        else:
            if bed.growthStatus == GrowthStatus.NONE.value and 'growthStatus' not in data:
                bed.growthStatus = GrowthStatus.GOOD.value
            if (not getattr(bed, 'growthStage', None) or bed.growthStage == GrowthStage.NONE.value) and 'growthStage' not in data:
                bed.growthStage = GrowthStage.PHAT_TRIEN.value

    if 'growthStatus' in data:
        if bed.status == BedStatus.PLANTED.value:
            bed.growthStatus = data['growthStatus']
        else:
            bed.growthStatus = GrowthStatus.NONE.value
    elif bed.status == BedStatus.PLANTED.value and bed.growthStatus == GrowthStatus.NONE.value:
        bed.growthStatus = GrowthStatus.GOOD.value

    if 'growthStage' in data:
        if bed.status == BedStatus.PLANTED.value:
            bed.growthStage = data['growthStage']
            # TC-BED-STAGE: Tự động đồng bộ hai chiều sang Vụ Mùa đang hoạt động trên luống
            if data['growthStage'] != GrowthStage.NONE.value:
                from apps.cultivation.models import CropCycle
                from mongoengine.queryset.visitor import Q
                active_cyc = CropCycle.objects(
                    Q(bed=bed.id) | Q(allocations__bed=bed.id),
                    status__in=['ACTIVE', 'HARVESTING']
                ).first()
                if active_cyc and active_cyc.stage != data['growthStage']:
                    active_cyc.stage = data['growthStage']
                    active_cyc.save()
                    try:
                        broadcast("crop_cycle_updated", mongo_to_dict(active_cyc))
                    except Exception:
                        pass
        else:
            bed.growthStage = GrowthStage.NONE.value
    elif bed.status == BedStatus.PLANTED.value and (not getattr(bed, 'growthStage', None) or bed.growthStage == GrowthStage.NONE.value):
        bed.growthStage = GrowthStage.PHAT_TRIEN.value
    if 'pestStatus' in data:
        bed.pestStatus = data['pestStatus']

    bed.save()
    data_dict = mongo_to_dict(bed)
    broadcast("bed_updated", data_dict)

    return Response({
        "success": True,
        "message": "Cập nhật trạng thái luống thành công",
        "data": data_dict
    })

@api_view(['GET'])
@permission_classes([IsAuthenticatedMongoUser])
def get_bed_history_logs(request, bedid=None):
    b_id = bedid or request.GET.get('bedid')
    if b_id:
        try:
            bed = Bed.objects(id=ObjectId(b_id)).first()
        except Exception:
            raise ApiError(400, "ID không hợp lệ.")
        if not bed:
            raise ApiError(404, "Không tìm thấy luống đất.")
        logs = bed.historyLogs or []
    else:
        logs = []
        for b in Bed.objects():
            for l in (b.historyLogs or []):
                l_dict = dict(l) if isinstance(l, dict) else mongo_to_dict(l)
                l_dict['bedId'] = str(b.id)
                l_dict['bedName'] = b.name
                logs.append(l_dict)

    page = int(request.GET.get('page', 1))
    limit = int(request.GET.get('limit', 10))
    offset = (page - 1) * limit
    paged_logs = logs[offset:offset+limit]
    return Response({
        "success": True,
        "data": mongo_to_dict(paged_logs),
        "totalCount": len(logs)
    })

@api_view(['DELETE'])
@permission_classes([IsAuthenticatedMongoUser])
def delete_monitoring_log(request, bedid, logid):
    if not request.user or not getattr(request.user, 'is_authenticated', False) or request.user.role not in ['admin', 'manager', 'staff']:
        raise ApiError(403, "Bạn không có quyền xóa nhật ký giám sát.")

    try:
        bed = Bed.objects(id=ObjectId(bedid)).first()
    except Exception:
        raise ApiError(400, "ID không hợp lệ.")
    if not bed:
        raise ApiError(404, "Không tìm thấy luống đất.")

    bed.monitoringLogs = [l for l in (bed.monitoringLogs or []) if str(l.get('_id', l.get('id', ''))) != str(logid)]
    bed.save()
    broadcast("bed_updated", mongo_to_dict(bed))
    return Response({
        "success": True,
        "message": "Xoá log giám sát thành công",
        "data": mongo_to_dict(bed)
    })

@api_view(['DELETE'])
@permission_classes([IsAuthenticatedMongoUser])
def delete_history_log(request, bedid, historyid):
    if not request.user or not getattr(request.user, 'is_authenticated', False) or request.user.role not in ['admin', 'manager']:
        raise ApiError(403, "Bạn không có quyền xóa lịch sử thu hoạch.")

    try:
        bed = Bed.objects(id=ObjectId(bedid)).first()
    except Exception:
        raise ApiError(400, "ID không hợp lệ.")
    if not bed:
        raise ApiError(404, "Không tìm thấy luống đất.")

    bed.historyLogs = [l for l in (bed.historyLogs or []) if str(l.get('_id', l.get('id', ''))) != str(historyid)]
    bed.save()
    broadcast("bed_updated", mongo_to_dict(bed))
    return Response({
        "success": True,
        "message": "Xóa lịch sử thu hoạch thành công",
        "data": mongo_to_dict(bed)
    })
