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
from apps.greenhouses.models import Greenhouse, GreenhouseCage
from apps.greenhouses.notifications import notify_cage_change

@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticatedMongoUser])
def greenhouse_cage_list(request):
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
            filter_dict['greenhouse'] = ObjectId(query.get('greenhouse'))


        name = query.get('name')
        if name:
            qs = GreenhouseCage.objects(name__icontains=name, **filter_dict)
        else:
            qs = GreenhouseCage.objects(**filter_dict)

        total_count = qs.count()
        page = int(query.get('page', 1))
        limit = int(query.get('limit', 20))
        offset = (page - 1) * limit

        cages = qs.skip(offset).limit(limit)
        data = [mongo_to_dict(c) for c in cages]

        return Response({
            "success": True,
            "data": data,
            "totalCount": total_count
        })

    # POST: Tạo lồng nhà kính (Admin & Manager)
    if not request.user or not getattr(request.user, 'is_authenticated', False) or request.user.role not in ['admin', 'manager']:
        raise ApiError(403, "Bạn không có quyền tạo lồng kính.")

    data = request.data
    name = data.get('name', '').strip()
    if not name:
        raise ApiError(400, "Vui lòng nhập tên lồng kính.")

    gh_id = data.get('greenhouse')
    gh = Greenhouse.objects(id=ObjectId(gh_id)).first() if gh_id else None

    # TC-CAGE-NAME: Kiểm tra trùng tên lồng kính
    dup_filter = {'name__iexact': name}
    if gh:
        dup_filter['greenhouse'] = gh
    if GreenhouseCage.objects(**dup_filter).first():
        raise ApiError(400, f'Tên lồng kính "{name}" đã tồn tại. Vui lòng chọn tên khác.')

    # TC-BED-019: Kiểm soát diện tích lồng so với diện tích khả dụng của nhà kính
    area_val = None
    area_raw = data.get('area')
    if area_raw not in [None, '']:
        try:
            area_val = float(area_raw)
        except (ValueError, TypeError):
            raise ApiError(400, "Diện tích lồng kính phải là số dương lớn hơn 0.")
        if area_val <= 0:
            raise ApiError(400, "Diện tích lồng kính phải là số dương lớn hơn 0.")
        if gh and getattr(gh, 'area', None) and float(gh.area) > 0:
            gh_area = float(gh.area)
            existing_cages_area = sum(float(c.area or 0) for c in GreenhouseCage.objects(greenhouse=gh.id))
            if existing_cages_area + area_val > gh_area:
                total_proj = int(existing_cages_area + area_val) if (existing_cages_area + area_val).is_integer() else round(existing_cages_area + area_val, 2)
                max_avail = int(gh_area) if gh_area.is_integer() else round(gh_area, 2)
                raise ApiError(400, f"Tổng diện tích lồng dự kiến là {total_proj} m², vượt quá diện tích khả dụng của nhà kính là {max_avail} m².")

    image_url = None
    if 'image' in request.FILES:
        image_url = upload_image_to_cloudinary(request.FILES['image'])

    cage = GreenhouseCage(
        name=name,
        greenhouse=gh,
        area=area_val,
        image=image_url
    )
    cage.save()

    if gh:
        gh.cages.append(cage)
        gh.save()

    data_dict = mongo_to_dict(cage)
    broadcast("cage_created", data_dict)
    notify_cage_change("create", cage, request.user, greenhouse=gh)

    return Response({
        "success": True,
        "message": "Tạo lồng nhà kính thành công",
        "data": data_dict
    }, status=status.HTTP_201_CREATED)

@api_view(['GET', 'PUT', 'DELETE'])
@permission_classes([IsAuthenticatedMongoUser])
def greenhouse_cage_detail(request, cageid):
    try:
        cage = GreenhouseCage.objects(id=ObjectId(cageid)).first()
    except Exception:
        raise ApiError(400, "ID lồng kính không hợp lệ.")

    if not cage:
        raise ApiError(404, "Không tìm thấy lồng kính.")

    if request.method == 'GET':
        assigned_gh = get_user_assigned_greenhouse_id(request.user)
        if assigned_gh is not None:
            cage_gh = getattr(cage, 'greenhouse', None)
            cage_gh_id = getattr(cage_gh, 'id', cage_gh) if cage_gh else None
            if assigned_gh is False or str(assigned_gh) != str(cage_gh_id):
                raise ApiError(403, "Bạn không có quyền truy cập lồng kính này.")
        return Response({
            "success": True,
            "data": mongo_to_dict(cage)
        })


    # PUT/DELETE: Cần quyền Admin hoặc Manager
    if not request.user or not getattr(request.user, 'is_authenticated', False) or request.user.role not in ['admin', 'manager']:
        raise ApiError(403, "Bạn không có quyền thực hiện thao tác này.")

    if request.method == 'PUT':
        data = request.data
        if 'name' in data and data['name']:
            new_name = data['name'].strip()
            if not new_name:
                raise ApiError(400, "Tên lồng kính không được để trống.")
            if new_name.lower() != cage.name.lower():
                dup_filter = {'name__iexact': new_name, 'id__ne': cage.id}
                if cage.greenhouse:
                    dup_filter['greenhouse'] = cage.greenhouse
                if GreenhouseCage.objects(**dup_filter).first():
                    raise ApiError(400, f'Tên lồng kính "{new_name}" đã tồn tại. Vui lòng chọn tên khác.')
            cage.name = new_name

        if 'area' in data:
            area_raw = data.get('area')
            if area_raw not in [None, '']:
                try:
                    area_val = float(area_raw)
                except (ValueError, TypeError):
                    raise ApiError(400, "Diện tích lồng kính phải là số dương lớn hơn 0.")
                if area_val <= 0:
                    raise ApiError(400, "Diện tích lồng kính phải là số dương lớn hơn 0.")
                gh = cage.greenhouse
                if gh and getattr(gh, 'area', None) and float(gh.area) > 0:
                    gh_area = float(gh.area)
                    existing_cages_area = sum(float(c.area or 0) for c in GreenhouseCage.objects(greenhouse=gh.id, id__ne=cage.id))
                    if existing_cages_area + area_val > gh_area:
                        total_proj = int(existing_cages_area + area_val) if (existing_cages_area + area_val).is_integer() else round(existing_cages_area + area_val, 2)
                        max_avail = int(gh_area) if gh_area.is_integer() else round(gh_area, 2)
                        raise ApiError(400, f"Tổng diện tích lồng dự kiến là {total_proj} m², vượt quá diện tích khả dụng của nhà kính là {max_avail} m².")
                cage.area = area_val

        if 'image' in request.FILES:
            url = upload_image_to_cloudinary(request.FILES['image'])
            if url:
                cage.image = url
        cage.save()
        data_dict = mongo_to_dict(cage)
        broadcast("cage_updated", data_dict)
        notify_cage_change("update", cage, request.user)
        return Response({
            "success": True,
            "message": "Cập nhật thành công",
            "data": data_dict
        })

    if request.method == 'DELETE':
        old_name = cage.name
        gh = cage.greenhouse
        try:
            cage_obj_id = ObjectId(cageid)
            from bson.dbref import DBRef
            Greenhouse.objects().update(pull__cages=cage)
            Greenhouse._get_collection().update_many(
                {},
                {"$pull": {"cages": {"$in": [cage_obj_id, DBRef("greenhousecages", cage_obj_id)]}}}
            )
            # Cascade: Xóa các luống đất thuộc về lồng kính này để tránh luống mồ côi
            from apps.greenhouses.models import Bed
            Bed.objects(cage=cage.id).delete()
        except Exception:
            if cage.greenhouse:
                Greenhouse.objects(id=cage.greenhouse.id).update(pull__cages=cage)
        cage.delete()
        broadcast("cage_deleted", {"id": str(cageid)})
        notify_cage_change("delete", cage, request.user, greenhouse=gh, old_name=old_name)
        return Response({
            "success": True,
            "message": "Xóa lồng nhà kính thành công"
        })
