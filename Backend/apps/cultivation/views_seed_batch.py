import datetime
import time
from bson import ObjectId
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework import status

from common.permissions import IsAuthenticatedMongoUser
from common.exceptions import ApiError
from common.serializers import mongo_to_dict
from common.enums import SeedBatchStatus, SeedQualityStatus, SeedUnit, UserRole
from common.realtime import broadcast
from common.notifications import send_system_notification
from apps.cultivation.models import SeedBatch, Vegetable

@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticatedMongoUser])
def seed_batch_list(request):
    if request.method == 'GET':
        query = request.GET
        filter_dict = {}

        if query.get('status'):
            filter_dict['status'] = query.get('status')
        if query.get('crop'):
            filter_dict['crop'] = ObjectId(query.get('crop'))

        search = query.get('search')
        if search:
            qs = SeedBatch.objects(__raw__={
                "$or": [
                    {"batchCode": {"$regex": search, "$options": "i"}},
                    {"variety": {"$regex": search, "$options": "i"}},
                    {"supplier": {"$regex": search, "$options": "i"}}
                ]
            })
            if filter_dict:
                qs = qs.filter(**filter_dict)
        else:
            qs = SeedBatch.objects(**filter_dict)

        total_count = qs.count()
        page = int(query.get('page', 1))
        limit = int(query.get('limit', 10))
        offset = (page - 1) * limit

        batches = qs.order_by('-createdAt').skip(offset).limit(limit)
        data = []
        now_dt = datetime.datetime.utcnow()
        today = now_dt.date()

        for b in batches:
            # TC-SEED-008 & TC-SEED-009: Tự động cập nhật và tính toán ngày hết hạn
            days_until_expiry = None
            is_expired = False
            is_near_expiry = False

            if b.expiryDate:
                d_exp = b.expiryDate.date() if isinstance(b.expiryDate, datetime.datetime) else b.expiryDate
                days_until_expiry = (d_exp - today).days
                is_expired = days_until_expiry < 0
                is_near_expiry = (0 <= days_until_expiry <= 30)

                # Tự động đồng bộ trạng thái expired nếu chưa bị ngưng dùng/thanh lý
                if is_expired and b.status not in [SeedBatchStatus.INACTIVE.value, SeedBatchStatus.DISPOSED.value]:
                    if b.status != SeedBatchStatus.EXPIRED.value:
                        b.status = SeedBatchStatus.EXPIRED.value
                        try:
                            b.save()
                        except Exception:
                            pass

            d = mongo_to_dict(b)
            d['importDate'] = d.get('receivedDate')
            d['daysUntilExpiry'] = days_until_expiry
            d['isExpired'] = is_expired
            d['isNearExpiry'] = is_near_expiry
            d['initialQuantity'] = b.initialQuantity if b.initialQuantity is not None else b.quantity
            data.append(d)

        return Response({
            "success": True,
            "data": data,
            "totalCount": total_count
        })

    # POST: Tạo lô giống mới (yêu cầu Kỹ thuật viên trở lên)
    if getattr(request.user, 'role', '') not in [UserRole.ADMIN.value, UserRole.MANAGER.value, UserRole.STAFF.value]:
        raise ApiError(403, "Bạn không có quyền nhập lô giống mới. Yêu cầu quyền Kỹ thuật viên (Staff) trở lên.")

    data = request.data
    batch_code = data.get('batchCode', '').strip().upper()
    if not batch_code:
        batch_code = f"SEED-{int(time.time()):X}"

    if SeedBatch.objects(batchCode=batch_code).first():
        raise ApiError(400, f"Mã lô giống '{batch_code}' này đã tồn tại.")

    try:
        crop = Vegetable.objects(id=ObjectId(data.get('crop'))).first()
    except Exception:
        raise ApiError(400, "ID loại cây không hợp lệ.")

    if not crop:
        raise ApiError(404, "Không tìm thấy loại cây tương ứng.")

    status_val = data.get('status') or SeedBatchStatus.AVAILABLE.value
    if status_val and not SeedBatchStatus.has_value(status_val):
        raise ApiError(400, f"Trạng thái lô giống không hợp lệ. Cho phép: {SeedBatchStatus.values}")

    quality_val = data.get('qualityStatus') or SeedQualityStatus.PASSED.value
    if quality_val and not SeedQualityStatus.has_value(quality_val):
        raise ApiError(400, f"Chất lượng hạt giống không hợp lệ. Cho phép: {SeedQualityStatus.values}")

    unit_val = data.get('unit') or SeedUnit.HAT.value
    if unit_val and not SeedUnit.has_value(unit_val):
        raise ApiError(400, f"Đơn vị tính không hợp lệ. Cho phép: {SeedUnit.values}")

    growth_dur = data.get('growthDuration')
    growth_duration = float(growth_dur) if growth_dur not in [None, ''] else None

    # TC-SEED-005: Validation tỷ lệ nảy mầm (0 - 100%)
    germination_rate = None
    if 'germinationRate' in data and data.get('germinationRate') not in [None, '']:
        try:
            g_rate = float(data.get('germinationRate'))
            if g_rate < 0 or g_rate > 100:
                raise ApiError(400, "Tỷ lệ nảy mầm phải là giá trị phần trăm từ 0% đến 100%.")
            germination_rate = round(g_rate, 2)
        except (ValueError, TypeError):
            raise ApiError(400, "Tỷ lệ nảy mầm phải là giá trị phần trăm từ 0% đến 100%.")

    # Xử lý số lượng giống
    raw_qty = data.get('quantity')
    if raw_qty is None or raw_qty == '':
        raise ApiError(400, "Số lượng hạt giống là bắt buộc.")
    try:
        qty_val = float(raw_qty)
        if qty_val < 0:
            raise ApiError(400, "Số lượng hạt giống không được là số âm.")
    except (ValueError, TypeError):
        raise ApiError(400, "Số lượng hạt giống phải là số hợp lệ.")

    # Xử lý ngày nhập kho & ngày hết hạn (TC-SEED-005)
    import_date_val = data.get('importDate') or data.get('receivedDate')
    expiry_date_val = data.get('expiryDate')

    import_dt = None
    if import_date_val:
        try:
            if isinstance(import_date_val, str):
                import_dt = datetime.datetime.fromisoformat(import_date_val.replace('Z', '+00:00'))
            else:
                import_dt = import_date_val
        except Exception:
            raise ApiError(400, "Định dạng ngày nhập kho không hợp lệ.")

    expiry_dt = None
    if expiry_date_val:
        try:
            if isinstance(expiry_date_val, str):
                expiry_dt = datetime.datetime.fromisoformat(expiry_date_val.replace('Z', '+00:00'))
            else:
                expiry_dt = expiry_date_val
        except Exception:
            raise ApiError(400, "Định dạng ngày hết hạn không hợp lệ.")

    # VALIDATION RÀNG BUỘC THEO TC-SEED-005: Ngày hết hạn phải sau ngày nhập kho
    if import_dt and expiry_dt:
        d_import = import_dt.date() if isinstance(import_dt, datetime.datetime) else import_dt
        d_expiry = expiry_dt.date() if isinstance(expiry_dt, datetime.datetime) else expiry_dt
        if d_expiry <= d_import:
            raise ApiError(400, "Ngày hết hạn sử dụng của hạt giống phải diễn ra sau ngày nhập kho.")

    # TC-SEED-009: Nếu ngày hết hạn đã qua, gán trạng thái expired
    now_cmp = datetime.datetime.now(datetime.timezone.utc) if (expiry_dt and getattr(expiry_dt, 'tzinfo', None) is not None) else datetime.datetime.utcnow()
    if expiry_dt and expiry_dt < now_cmp:
        status_val = SeedBatchStatus.EXPIRED.value

    batch = SeedBatch(
        batchCode=batch_code,
        crop=crop,
        variety=data.get('variety', ''),
        supplier=data.get('supplier') or 'Chưa xác định',
        quantity=qty_val,
        initialQuantity=qty_val,
        germinationRate=germination_rate,
        unit=unit_val,
        status=status_val,
        qualityStatus=quality_val,
        origin=data.get('origin') or 'Việt Nam',
        growthDuration=growth_duration,
        receivedDate=import_dt or datetime.datetime.utcnow(),
        expiryDate=expiry_dt,
        description=data.get('description', ''),
        notes=data.get('notes', '')
    )
    batch.save()

    data_dict = mongo_to_dict(batch)
    data_dict['importDate'] = data_dict.get('receivedDate')
    data_dict['initialQuantity'] = batch.initialQuantity
    data_dict['germinationRate'] = batch.germinationRate
    try:
        broadcast("seed_batch_created", data_dict)
    except Exception:
        pass

    try:
        crop_name = batch.crop.name if batch.crop else "Hạt giống"
        variety_str = f" - {batch.variety}" if batch.variety else ""
        send_system_notification(
            title="Nhập kho lô hạt giống mới",
            message=f"Đã nhập kho lô hạt giống '{crop_name}{variety_str}' (Mã: {batch.batchCode}, Số lượng: {batch.quantity} {batch.unit}).",
            notif_type="seed_batch",
            severity="info",
            reference_id=str(batch.id),
            reference_type="SeedBatch",
            user_id=getattr(request.user, 'id', None)
        )
    except Exception:
        pass

    return Response({
        "success": True,
        "message": "Tạo lô giống thành công",
        "data": data_dict
    }, status=status.HTTP_201_CREATED)

@api_view(['GET', 'PUT', 'DELETE'])
@permission_classes([IsAuthenticatedMongoUser])
def seed_batch_detail(request, id):
    try:
        batch = SeedBatch.objects(id=ObjectId(id)).first()
    except Exception:
        raise ApiError(400, "ID không hợp lệ.")

    if not batch:
        raise ApiError(404, "Không tìm thấy lô hạt giống.")

    if request.method == 'GET':
        d = mongo_to_dict(batch)
        d['importDate'] = d.get('receivedDate')
        today = datetime.datetime.utcnow().date()
        if batch.expiryDate:
            d_exp = batch.expiryDate.date() if isinstance(batch.expiryDate, datetime.datetime) else batch.expiryDate
            diff = (d_exp - today).days
            d['daysUntilExpiry'] = diff
            d['isExpired'] = diff < 0
            d['isNearExpiry'] = (0 <= diff <= 30)
        else:
            d['daysUntilExpiry'] = None
            d['isExpired'] = False
            d['isNearExpiry'] = False
        d['initialQuantity'] = batch.initialQuantity if batch.initialQuantity is not None else batch.quantity
        return Response({
            "success": True,
            "data": d
        })

    # Cập nhật hoặc xóa yêu cầu Kỹ thuật viên trở lên
    if getattr(request.user, 'role', '') not in [UserRole.ADMIN.value, UserRole.MANAGER.value, UserRole.STAFF.value]:
        raise ApiError(403, "Bạn không có quyền cập nhật hoặc xóa lô giống. Yêu cầu quyền Kỹ thuật viên (Staff) trở lên.")

    if request.method == 'PUT':
        data = request.data
        if 'crop' in data:
            try:
                c = Vegetable.objects(id=ObjectId(data['crop'])).first()
                if c:
                    batch.crop = c
            except Exception:
                pass
        if 'batchCode' in data and data['batchCode'].strip():
            new_code = data['batchCode'].strip().upper()
            if new_code != batch.batchCode and SeedBatch.objects(batchCode=new_code).first():
                raise ApiError(400, f"Mã lô giống '{new_code}' đã tồn tại.")
            batch.batchCode = new_code
        if 'variety' in data:
            batch.variety = data['variety']
        if 'supplier' in data:
            batch.supplier = data['supplier']
        if 'origin' in data:
            batch.origin = data['origin']
        if 'quantity' in data:
            try:
                q_val = float(data['quantity'] or 0)
                if q_val < 0:
                    raise ApiError(400, "Số lượng hạt giống không được là số âm.")
                batch.quantity = q_val
            except (ValueError, TypeError):
                raise ApiError(400, "Số lượng hạt giống phải là số hợp lệ.")

        if 'germinationRate' in data:
            if data['germinationRate'] not in [None, '']:
                try:
                    g_rate = float(data['germinationRate'])
                    if g_rate < 0 or g_rate > 100:
                        raise ApiError(400, "Tỷ lệ nảy mầm phải là giá trị phần trăm từ 0% đến 100%.")
                    batch.germinationRate = round(g_rate, 2)
                except (ValueError, TypeError):
                    raise ApiError(400, "Tỷ lệ nảy mầm phải là giá trị phần trăm từ 0% đến 100%.")
            else:
                batch.germinationRate = None
        if 'growthDuration' in data:
            g_dur = data['growthDuration']
            batch.growthDuration = float(g_dur) if g_dur not in [None, ''] else None
        if 'description' in data:
            batch.description = data['description']
        if 'status' in data:
            if not SeedBatchStatus.has_value(data['status']):
                raise ApiError(400, f"Trạng thái không hợp lệ. Cho phép: {SeedBatchStatus.values}")
            batch.status = data['status']
            if data['status'] == SeedBatchStatus.INACTIVE.value:
                batch.deactivationReason = (data.get('deactivationReason') or data.get('reason') or 'Lý do khác').strip()
                batch.deactivationNote = (data.get('deactivationNote') or data.get('note') or '').strip()
                batch.deactivatedAt = datetime.datetime.utcnow()
            else:
                batch.deactivationReason = ''
                batch.deactivationNote = ''
                batch.deactivatedAt = None
        if 'qualityStatus' in data:
            if not SeedQualityStatus.has_value(data['qualityStatus']):
                raise ApiError(400, f"Chất lượng không hợp lệ. Cho phép: {SeedQualityStatus.values}")
            batch.qualityStatus = data['qualityStatus']
        if 'unit' in data:
            if not SeedUnit.has_value(data['unit']):
                raise ApiError(400, f"Đơn vị không hợp lệ. Cho phép: {SeedUnit.values}")
            batch.unit = data['unit']

        # Xử lý ngày nhập kho & ngày hết hạn (TC-SEED-005)
        if 'importDate' in data or 'receivedDate' in data or 'expiryDate' in data:
            imp_val = data.get('importDate') or data.get('receivedDate')
            exp_val = data.get('expiryDate')

            imp_dt = batch.receivedDate
            if imp_val:
                try:
                    imp_dt = datetime.datetime.fromisoformat(imp_val.replace('Z', '+00:00')) if isinstance(imp_val, str) else imp_val
                except Exception:
                    raise ApiError(400, "Định dạng ngày nhập kho không hợp lệ.")

            exp_dt = batch.expiryDate
            if exp_val:
                try:
                    exp_dt = datetime.datetime.fromisoformat(exp_val.replace('Z', '+00:00')) if isinstance(exp_val, str) else exp_val
                except Exception:
                    raise ApiError(400, "Định dạng ngày hết hạn không hợp lệ.")
            elif exp_val is None and 'expiryDate' in data:
                exp_dt = None

            if imp_dt and exp_dt:
                d_import = imp_dt.date() if isinstance(imp_dt, datetime.datetime) else imp_dt
                d_expiry = exp_dt.date() if isinstance(exp_dt, datetime.datetime) else exp_dt
                if d_expiry <= d_import:
                    raise ApiError(400, "Ngày hết hạn sử dụng của hạt giống phải diễn ra sau ngày nhập kho.")

            if 'importDate' in data or 'receivedDate' in data:
                batch.receivedDate = imp_dt
            if 'expiryDate' in data:
                batch.expiryDate = exp_dt

        if 'notes' in data:
            batch.notes = data['notes']

        batch.save()
        data_dict = mongo_to_dict(batch)
        data_dict['importDate'] = data_dict.get('receivedDate')
        try:
            broadcast("seed_batch_updated", data_dict)
        except Exception:
            pass

        try:
            crop_name = batch.crop.name if batch.crop else "Hạt giống"
            variety_str = f" - {batch.variety}" if batch.variety else ""
            send_system_notification(
                title="Cập nhật lô hạt giống",
                message=f"Đã cập nhật thông tin lô giống '{crop_name}{variety_str}' (Mã: {batch.batchCode}, Số lượng: {batch.quantity} {batch.unit}).",
                notif_type="seed_batch",
                severity="info",
                reference_id=str(batch.id),
                reference_type="SeedBatch",
                user_id=getattr(request.user, 'id', None)
            )
        except Exception:
            pass

        return Response({
            "success": True,
            "message": "Cập nhật lô giống thành công",
            "data": data_dict
        })

    if request.method == 'DELETE':
        batch_id = str(batch.id)
        batch_code = batch.batchCode
        crop_name = batch.crop.name if batch.crop else "Hạt giống"
        variety_str = f" - {batch.variety}" if batch.variety else ""
        batch.delete()
        try:
            broadcast("seed_batch_deleted", {"id": batch_id})
        except Exception:
            pass

        try:
            send_system_notification(
                title="Xuất / Xóa lô hạt giống",
                message=f"Đã xóa lô giống '{crop_name}{variety_str}' (Mã: {batch_code}) khỏi kho lưu trữ.",
                notif_type="seed_batch",
                severity="warning",
                reference_id=str(batch_id),
                reference_type="SeedBatch",
                user_id=getattr(request.user, 'id', None)
            )
        except Exception:
            pass

        return Response({
            "success": True,
            "message": "Xóa lô giống thành công"
        })

@api_view(['POST', 'PUT'])
@permission_classes([IsAuthenticatedMongoUser])
def dispose_seed_batch(request, id):
    """
    TC-SEED-017 & TC-SEED-017A: Chức năng hủy / thanh lý lô hạt giống bị hỏng hoặc hết hạn
    """
    if getattr(request.user, 'role', '') not in [UserRole.ADMIN.value, UserRole.MANAGER.value, UserRole.STAFF.value]:
        raise ApiError(403, "Bạn không có quyền thanh lý lô giống. Yêu cầu quyền Kỹ thuật viên (Staff) trở lên.")

    try:
        batch = SeedBatch.objects(id=ObjectId(id)).first()
    except Exception:
        raise ApiError(400, "ID không hợp lệ.")

    if not batch:
        raise ApiError(404, "Không tìm thấy lô hạt giống.")

    if batch.quantity <= 0:
        raise ApiError(400, f"Lô hạt giống '{batch.batchCode}' hiện không còn tồn kho khả dụng để thanh lý.")

    data = request.data
    reason = (data.get('reason') or data.get('disposalReason') or '').strip()
    if not reason:
        raise ApiError(400, "Lý do hủy/thanh lý là bắt buộc.")

    is_full = data.get('isFullDisposal', True)
    raw_qty = data.get('disposedQuantity')

    if is_full or raw_qty in [None, '']:
        disposed_qty = batch.quantity
    else:
        try:
            disposed_qty = float(raw_qty)
        except (ValueError, TypeError):
            raise ApiError(400, "Số lượng thanh lý phải là một số hợp lệ.")

    if disposed_qty <= 0:
        raise ApiError(400, "Số lượng thanh lý phải lớn hơn 0.")

    if disposed_qty > batch.quantity:
        raise ApiError(400, f"Số lượng thanh lý ({disposed_qty} {batch.unit}) vượt quá số lượng tồn kho khả dụng của lô giống ({batch.quantity} {batch.unit}). Vui lòng nhập số lượng nhỏ hơn hoặc bằng {batch.quantity} {batch.unit}.")

    # Thực hiện thanh lý
    now = datetime.datetime.utcnow()
    batch.disposedQuantity = round((batch.disposedQuantity or 0) + disposed_qty, 2)
    batch.quantity = max(0.0, round(batch.quantity - disposed_qty, 2))

    if batch.quantity == 0:
        batch.status = SeedBatchStatus.DISPOSED.value

    batch.disposalReason = reason
    batch.disposalNote = (data.get('notes') or data.get('note') or '').strip()
    batch.disposedAt = now
    batch.disposedBy = request.user if getattr(request.user, 'id', None) else None
    batch.save()

    data_dict = mongo_to_dict(batch)
    data_dict['importDate'] = data_dict.get('receivedDate')
    data_dict['initialQuantity'] = batch.initialQuantity if batch.initialQuantity is not None else batch.quantity

    try:
        broadcast("seed_batch_updated", data_dict)
    except Exception:
        pass

    try:
        crop_name = batch.crop.name if batch.crop else "Hạt giống"
        send_system_notification(
            title="Thanh lý lô hạt giống",
            message=f"Đã thanh lý {disposed_qty} {batch.unit} từ lô giống '{crop_name}' (Mã: {batch.batchCode}). Lý do: {batch.disposalReason}.",
            notif_type="seed_batch",
            severity="warning",
            reference_id=str(batch.id),
            reference_type="SeedBatch",
            user_id=getattr(request.user, 'id', None)
        )
    except Exception:
        pass

    return Response({
        "success": True,
        "message": f"Đã thanh lý {disposed_qty} {batch.unit} từ lô giống '{batch.batchCode}' thành công.",
        "data": data_dict
    })
