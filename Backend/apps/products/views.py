import datetime
from bson import ObjectId
from rest_framework.decorators import api_view, permission_classes, authentication_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework import status
from django.http import HttpResponse

import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side

from common.auth import LenientMongoJWTAuthentication

from common.permissions import IsAuthenticatedMongoUser, IsManagerOrAdmin, get_user_assigned_greenhouse_id
from common.exceptions import ApiError
from common.serializers import mongo_to_dict
from common.upload import upload_image_to_cloudinary
from common.enums import ProductStatus, ProductQuality, ProductUnit, UserRole
from apps.products.models import Product, Category
from apps.cultivation.models import Vegetable, CropCycle, SeedBatch
from apps.greenhouses.models import Greenhouse, Bed
from apps.products.qr_service import generate_qr_data_url, get_trace_url
from apps.traceability.blockchain_service import BlockchainService


def _check_phi_before_harvest(crop_cycle=None, beds=None, harvest_dt=None):
    """BR-04: Kiểm tra thời gian cách ly thuốc BVTV (PHI) trước khi thu hoạch/đăng ký lô."""
    try:
        from apps.cultivation.models import CareTask
        from mongoengine.queryset.visitor import Q
        ref_dt = harvest_dt or datetime.datetime.utcnow()
        if getattr(ref_dt, "tzinfo", None) is not None:
            ref_dt = ref_dt.replace(tzinfo=None)

        q = None
        if crop_cycle and beds:
            q = Q(cropCycle=crop_cycle) | Q(bed__in=beds)
        elif crop_cycle:
            q = Q(cropCycle=crop_cycle)
        elif beds:
            q = Q(bed__in=beds)

        tasks = list(CareTask.objects(q).order_by("-performedAt")[:30]) if q else []

        for t in tasks:
            materials = getattr(t, "materials_used", None) or getattr(t, "materials", None) or []
            if isinstance(materials, dict):
                materials = [materials]
            for mat in materials:
                if not isinstance(mat, dict):
                    continue
                phi_end = mat.get("phi_end_date")
                phi_days = mat.get("phi_quarantine_days")
                if phi_end:
                    try:
                        end_dt = datetime.datetime.fromisoformat(str(phi_end).replace("Z", "+00:00")).replace(tzinfo=None)
                        if ref_dt < end_dt:
                            raise ApiError(400, f"Vi phạm thời gian cách ly PHI (chưa hết hạn cách ly đến {end_dt.strftime('%d/%m/%Y')}).")
                    except ApiError:
                        raise
                    except Exception:
                        pass
                elif phi_days and int(phi_days) > 0 and getattr(t, "performedAt", None):
                    perf = t.performedAt.replace(tzinfo=None) if getattr(t.performedAt, "tzinfo", None) else t.performedAt
                    end_dt = perf + datetime.timedelta(days=int(phi_days))
                    if ref_dt < end_dt:
                        raise ApiError(400, f"Vi phạm thời gian cách ly PHI ({phi_days} ngày kể từ {perf.strftime('%d/%m/%Y')}).")
    except ApiError:
        raise
    except Exception as e:
        logger.warning(f"[PHI Check] Bỏ qua kiểm tra PHI do lỗi đọc dữ liệu: {e}")
from common.realtime import broadcast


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


# Quy trình vòng đời sản phẩm tuần tự (Section 2.1, TC-PROD-002, TC-PROD-015)
LIFECYCLE_STAGES = [
    'harvested',
    'processing',
    'packaged',
    'in_storage',
    'handed_over',
    'shipped',
    'delivered'
]

STATUS_MAP = {
    'HARVESTED': 'harvested',
    'harvested': 'harvested',
    'PROCESSING': 'processing',
    'processing': 'processing',
    'PACKAGED': 'packaged',
    'packaged': 'packaged',
    'IN_STORAGE': 'in_storage',
    'in_storage': 'in_storage',
    'HANDED_OVER': 'handed_over',
    'handed_over': 'handed_over',
    'IN_TRANSIT': 'shipped',
    'in_transit': 'shipped',
    'SHIPPED': 'shipped',
    'shipped': 'shipped',
    'DELIVERED': 'delivered',
    'delivered': 'delivered',
}


@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticatedMongoUser])
def product_list(request):
    if request.method == 'GET':
        assigned_gh = get_user_assigned_greenhouse_id(request.user)
        if assigned_gh is False:
            return Response({
                "success": True,
                "data": [],
                "total": 0,
                "totalCount": 0,
                "totalPages": 0,
                "page": 1,
                "limit": 6
            })

        query = request.GET
        filter_dict = {}

        if query.get('category'):
            try:
                filter_dict['category'] = ObjectId(query.get('category'))
            except Exception:
                pass
        if assigned_gh:
            filter_dict['greenhouse'] = ObjectId(assigned_gh)
        elif query.get('greenhouse'):
            try:
                filter_dict['greenhouse'] = ObjectId(query.get('greenhouse'))
            except Exception:
                pass

        if query.get('cropCycle'):
            try:
                filter_dict['cropCycle'] = ObjectId(query.get('cropCycle'))
            except Exception:
                pass
        if query.get('crops'):
            try:
                filter_dict['crops'] = ObjectId(query.get('crops'))
            except Exception:
                pass
        if query.get('status') and query.get('status') != 'all':
            filter_dict['status'] = STATUS_MAP.get(query.get('status'), query.get('status'))
        if query.get('qualityStatus') and query.get('qualityStatus') != 'all':
            filter_dict['qualityStatus'] = query.get('qualityStatus')

        # TC-PROD-019: Tìm kiếm theo Tên sản phẩm, Mã lô (BatchCode), Mã SKU, Mã đợt thu hoạch
        search = query.get('name') or query.get('search')
        if search:
            search_str = str(search).strip()
            qs = Product.objects(__raw__={
                "$or": [
                    {"name": {"$regex": search_str, "$options": "i"}},
                    {"batchCode": {"$regex": search_str, "$options": "i"}},
                    {"sku": {"$regex": search_str, "$options": "i"}},
                    {"harvestBatchId": {"$regex": search_str, "$options": "i"}}
                ]
            })
            if filter_dict:
                qs = qs.filter(**filter_dict)
        else:
            qs = Product.objects(**filter_dict)

        total_count = qs.count()
        page = int(query.get('page', 1))
        limit = int(query.get('limit', 20))
        offset = (page - 1) * limit
        total_pages = max(1, (total_count + limit - 1) // limit) if limit > 0 else 1

        products = qs.exclude('exportLogs', 'lossLogs', 'statusHistory').order_by('-createdAt').skip(offset).limit(limit)
        data = [mongo_to_dict(p) for p in products]

        return Response({
            "success": True,
            "data": data,
            "total": total_count,
            "totalCount": total_count,
            "totalPages": total_pages,
            "page": page,
            "limit": limit
        })

    # POST: Tạo sản phẩm nông sản / lô thu hoạch (chỉ dành cho Quản lý hoặc Quản trị viên)
    if getattr(request.user, 'role', '') not in [UserRole.ADMIN.value, UserRole.MANAGER.value]:
        raise ApiError(403, "Chỉ Quản trị viên hoặc Quản lý mới có quyền tạo lô sản phẩm thu hoạch.")

    data = request.data
    name = data.get('name', '').strip()
    if not name:
        raise ApiError(400, "Vui lòng nhập tên sản phẩm.")

    image_url = None
    if 'image' in request.FILES:
        image_url = upload_image_to_cloudinary(request.FILES['image'])

    cycle_id = data.get('cropCycle')
    cycle_obj = None
    if cycle_id and str(cycle_id).lower() not in ('null', 'undefined', ''):
        try:
            cycle_obj = CropCycle.objects(id=ObjectId(cycle_id)).first()
        except Exception:
            pass
    if not cycle_obj:
        raise ApiError(400, "Vui lòng chọn vụ trồng liên kết hợp lệ để kiểm tra nguồn gốc và thời gian cách ly PHI (BR-04).")

    crops_id = data.get('crops')
    crop_obj = Vegetable.objects(id=ObjectId(crops_id)).first() if crops_id else None
    if not crop_obj and cycle_obj and cycle_obj.crop:
        crop_obj = cycle_obj.crop

    cat_id = data.get('category')
    cat_obj = Category.objects(id=ObjectId(cat_id)).first() if cat_id else None
    if not cat_obj and crop_obj and getattr(crop_obj, 'category', None):
        cat_obj = crop_obj.category

    gh_id = data.get('greenhouse')
    gh_obj = Greenhouse.objects(id=ObjectId(gh_id)).first() if gh_id else None
    if not gh_obj and cycle_obj and cycle_obj.greenhouse:
        gh_obj = cycle_obj.greenhouse

    beds_list = []
    bed_id = data.get('bed')
    if bed_id and str(bed_id).lower() not in ('null', 'undefined', ''):
        try:
            b_obj = Bed.objects(id=ObjectId(bed_id)).first()
            if b_obj:
                beds_list.append(b_obj)
        except Exception:
            pass
    elif cycle_obj and cycle_obj.bed:
        beds_list.append(cycle_obj.bed)

    seed_batch_obj = None
    if cycle_obj and cycle_obj.seedBatch:
        seed_batch_obj = cycle_obj.seedBatch
    elif data.get('seedBatch'):
        try:
            seed_batch_obj = SeedBatch.objects(id=ObjectId(data.get('seedBatch'))).first()
        except Exception:
            pass

    assigned_gh = get_user_assigned_greenhouse_id(request.user)
    if assigned_gh is not None:
        target_gh_id = getattr(gh_obj, 'id', gh_obj) if gh_obj else None
        if assigned_gh is False or str(assigned_gh) != str(target_gh_id):
            raise ApiError(403, "Bạn chỉ có thể tạo sản phẩm cho nhà kính được phân công.")

    now_utc = datetime.datetime.utcnow()
    batch_code = data.get('batchCode') or f"BATCH-{now_utc.strftime('%Y%m%d')}-{int(now_utc.timestamp()) % 10000:04d}"

    status_val = data.get('status', ProductStatus.PROCESSING.value)
    if status_val and not ProductStatus.has_value(status_val):
        raise ApiError(400, f"Trạng thái sản phẩm không hợp lệ. Cho phép: {ProductStatus.values}")

    quality_val = data.get('qualityStatus', ProductQuality.GOOD.value)
    if quality_val and not ProductQuality.has_value(quality_val):
        raise ApiError(400, f"Chất lượng sản phẩm không hợp lệ. Cho phép: {ProductQuality.values}")

    unit_val = data.get('unit', ProductUnit.KG.value)
    if unit_val and not ProductUnit.has_value(unit_val):
        raise ApiError(400, f"Đơn vị sản phẩm không hợp lệ. Cho phép: {ProductUnit.values}")

    try:
        total_qty = float(data.get('totalQuantity', 0))
    except (ValueError, TypeError):
        raise ApiError(400, "Tổng sản lượng thu hoạch phải là số hợp lệ.")

    if total_qty <= 0:
        raise ApiError(400, "Tổng sản lượng thu hoạch phải lớn hơn 0 kg.")

    harvest_batch_id = data.get('harvestBatchId')
    grade_val = data.get('grade')
    if harvest_batch_id and cycle_obj:
        # Kiểm tra chống tạo trùng lô đóng gói (TC-HARV-024)
        cutoff_dup = datetime.datetime.utcnow() - datetime.timedelta(seconds=15)
        existing_dup = Product.objects(harvestBatchId=harvest_batch_id, name=name, createdAt__gte=cutoff_dup).first()
        if existing_dup:
            raise ApiError(400, f"Yêu cầu tạo lô đóng gói cho đợt thu hoạch {harvest_batch_id} đang được xử lý, vui lòng không gửi trùng lặp.")

        batches = cycle_obj.harvestBatches or []
        matched_batch = next((b for b in batches if b.get('batchId') == harvest_batch_id), None)
        if matched_batch:
            if matched_batch.get('status') == 'CANCELLED':
                raise ApiError(400, "Đợt thu hoạch này đã bị hủy, không thể chuyển sang đóng gói.")
            already_packaged = float(matched_batch.get('packagedQuantity', 0))
            net_yield = float(matched_batch.get('netYield', 0))
            available_qty = round(net_yield - already_packaged, 2)
            # Kiểm tra không chuyển vượt quá khối lượng khả dụng (TC-HARV-018, TC-HARV-025)
            if total_qty > available_qty:
                raise ApiError(400, f"Khối lượng đóng gói ({total_qty} kg) vượt quá khối lượng khả dụng của đợt thu hoạch ({available_qty} kg).")
            matched_batch['packagedQuantity'] = round(already_packaged + total_qty, 2)
            cycle_obj.save()

    seed_origin = data.get('seedOrigin')
    if not seed_origin:
        if seed_batch_obj and getattr(seed_batch_obj, 'origin', None):
            seed_origin = f"{seed_batch_obj.origin} ({getattr(seed_batch_obj, 'variety', '') or 'F1'})"
        elif cycle_obj and cycle_obj.variety:
            seed_origin = f"Giống {cycle_obj.variety} F1"
        else:
            seed_origin = 'Nhập khẩu chuẩn F1'

    # TC-PROD-007: Validation Hạn sử dụng so với Ngày đóng gói
    raw_pkg_date = data.get('packagingDate')
    raw_exp_date = data.get('expiryDate')
    pkg_dt = parse_date(raw_pkg_date) or datetime.datetime.utcnow()
    exp_dt = parse_date(raw_exp_date) if raw_exp_date else None
    if exp_dt:
        diff_days = (exp_dt.date() - pkg_dt.date()).days
        if diff_days < 1:
            raise ApiError(400, "Hạn sử dụng sản phẩm phải sau ngày đóng gói ít nhất 1 ngày")

    # TC-PROD-008: Validation Giá bán niêm yết
    raw_price = data.get('price')
    price_val = 25000.0
    if raw_price is not None and str(raw_price).strip() != '':
        try:
            price_val = float(raw_price)
            if price_val < 0:
                raise ApiError(400, "Giá bán sản phẩm không được là số âm.")
        except (ValueError, TypeError):
            raise ApiError(400, "Giá bán sản phẩm không hợp lệ.")

    sku_val = data.get('sku') or f"SKU-{batch_code}"
    min_stock = float(data.get('minStockThreshold', 10.0) or 10.0)
    raw_harvest_date = data.get('harvestDate')
    harvest_dt = parse_date(raw_harvest_date) or datetime.datetime.utcnow()

    product = Product(
        name=name,
        sku=sku_val,
        type=data.get('type', ''),
        crops=crop_obj,
        category=cat_obj,
        greenhouse=gh_obj,
        beds=beds_list,
        cropCycle=cycle_obj,
        seedBatch=seed_batch_obj,
        harvestBatchId=harvest_batch_id,
        grade=grade_val,
        totalQuantity=total_qty,
        batchCode=batch_code,
        harvestDate=harvest_dt,
        packagingDate=pkg_dt,
        expiryDate=exp_dt,
        minStockThreshold=min_stock,
        price=price_val,
        image=image_url,
        qualityStatus=quality_val,
        seedOrigin=seed_origin,
        status=status_val,
        unit=unit_val,
        notes=data.get('notes', '')
    )

    # BR-04: Kiểm tra thời gian cách ly thuốc BVTV (PHI) trước khi nhập kho lô thu hoạch
    _check_phi_before_harvest(cycle_obj, beds_list, product.harvestDate)

    # Ghi entry đầu tiên vào lịch sử trạng thái (nhập kho)
    product.statusHistory = [{
        "status": product.status,
        "changedAt": datetime.datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ"),
        "changedBy": str(request.user.id) if hasattr(request.user, 'id') else "",
        "changedByName": getattr(request.user, 'name', ''),
        "changedByRole": getattr(request.user, 'role', ''),
        "note": "Nhập kho sản phẩm sau thu hoạch"
    }]
    # Sinh ID trước để tính mã QR và Hash Canonical 10 trường (tạo ở trạng thái UNCOMMITTED off-chain)
    product.id = ObjectId()
    trace_url = get_trace_url(str(product.id))
    product.qrCode = generate_qr_data_url(trace_url)

    now_utc = datetime.datetime.now(datetime.timezone.utc)
    monitoring_fp = BlockchainService.compute_monitoring_fingerprint(cycle_obj, beds_list, gh_obj)
    data_hash = BlockchainService.calculate_data_hash({
        "batchCode": product.batchCode,
        "cropName": crop_obj.name if crop_obj else "",
        "categoryName": cat_obj.name if cat_obj else "",
        "greenhouseName": gh_obj.name if gh_obj else "",
        "seedOrigin": product.seedOrigin,
        "harvestDate": product.harvestDate,
        "qualityStatus": product.qualityStatus,
        "totalQuantity": product.totalQuantity,
        "unit": product.unit,
        "monitoringFingerprint": monitoring_fp,
    })
    product.blockchain = {
        "dataHash": data_hash,
        "monitoringFingerprint": monitoring_fp,
        "txHash": None,
        "txStatus": "UNCOMMITTED",
        "contractAddress": None,
        "network": "Sepolia Testnet",
        "blockNumber": None,
        "recordedAt": now_utc,
        "isVerified": False
    }
    product.save()

    p_dict = mongo_to_dict(product)
    broadcast("product_created", p_dict)
    return Response({
        "success": True,
        "message": "Tạo sản phẩm thành công",
        "data": p_dict,
        "product": p_dict
    }, status=status.HTTP_201_CREATED)


@api_view(['GET', 'PUT', 'DELETE'])
@permission_classes([IsAuthenticatedMongoUser])
def product_detail(request, pid):
    try:
        product = Product.objects(id=ObjectId(pid)).first()
    except Exception:
        raise ApiError(400, "ID sản phẩm không hợp lệ.")

    if not product:
        raise ApiError(404, "Không tìm thấy sản phẩm.")

    assigned_gh = get_user_assigned_greenhouse_id(request.user)
    if assigned_gh is not None:
        prod_gh = getattr(product, 'greenhouse', None)
        prod_gh_id = getattr(prod_gh, 'id', prod_gh) if prod_gh else None
        if assigned_gh is False or str(assigned_gh) != str(prod_gh_id):
            raise ApiError(403, "Bạn không có quyền truy cập sản phẩm của nhà kính này.")

    if request.method == 'GET':

        return Response({
            "success": True,
            "data": mongo_to_dict(product)
        })

    # Cập nhật hoặc xóa yêu cầu Kỹ thuật viên trở lên
    if getattr(request.user, 'role', '') not in [UserRole.ADMIN.value, UserRole.MANAGER.value, UserRole.STAFF.value]:
        raise ApiError(403, "Bạn không có quyền cập nhật hoặc xóa sản phẩm. Yêu cầu quyền Kỹ thuật viên (Staff) trở lên.")

    if request.method == 'PUT':
        data = request.data

        # Kiểm tra xem có yêu cầu Tái niêm phong Blockchain (Re-seal Blockchain) không
        is_reseal_request = str(data.get('resealBlockchain', '')).lower() in ('true', '1')
        reseal_reason = str(data.get('resealReason', '')).strip()

        # Kiểm tra các trường phả hệ cốt lõi bị thay đổi
        core_fields_changed = False
        new_qty = None
        if 'totalQuantity' in data:
            try:
                new_qty = float(data['totalQuantity'])
                if abs(new_qty - float(product.totalQuantity or 0)) > 0.001:
                    core_fields_changed = True
            except (ValueError, TypeError):
                raise ApiError(400, "Tổng sản lượng thu hoạch phải là số hợp lệ.")
            if new_qty <= 0:
                raise ApiError(400, "Tổng sản lượng thu hoạch phải lớn hơn 0 kg.")

        if 'qualityStatus' in data and data['qualityStatus'] != product.qualityStatus:
            core_fields_changed = True

        # Nếu sản phẩm đã đóng gói, xuất kho hoặc đến điểm bán
        if product.status in [ProductStatus.PACKAGED.value, ProductStatus.SHIPPED.value, ProductStatus.DELIVERED.value]:
            if core_fields_changed:
                if not is_reseal_request:
                    status_name = "đã giao đến điểm bán" if product.status == ProductStatus.DELIVERED.value else ("đã xuất kho phân phối" if product.status == ProductStatus.SHIPPED.value else "đã đóng gói dán tem QR")
                    raise ApiError(400, f"Lô nông sản này {status_name}. Sản lượng và chất lượng đã được niêm phong. Để điều chỉnh, bạn cần quyền Quản lý, chọn 'Xác nhận tái niêm phong Blockchain' và nhập lý do giải trình kiểm toán.")
                
                # Nếu có yêu cầu tái niêm phong
                if getattr(request.user, 'role', '') not in [UserRole.ADMIN.value, UserRole.MANAGER.value]:
                    raise ApiError(403, "Chỉ Quản trị viên hoặc Quản lý mới có quyền Ký duyệt Tái niêm phong lại Sổ cái Blockchain.")
                if not reseal_reason:
                    raise ApiError(400, "Vui lòng nhập lý do giải trình khi tái niêm phong lại Sổ cái Blockchain.")

        # TC-PROD-007: Validation Hạn sử dụng so với Ngày đóng gói khi cập nhật
        if 'expiryDate' in data or 'packagingDate' in data:
            pkg_val = parse_date(data.get('packagingDate')) or product.packagingDate or datetime.datetime.utcnow()
            exp_val = parse_date(data.get('expiryDate')) if data.get('expiryDate') else product.expiryDate
            if exp_val:
                diff_days = (exp_val.date() - pkg_val.date()).days
                if diff_days < 1:
                    raise ApiError(400, "Hạn sử dụng sản phẩm phải sau ngày đóng gói ít nhất 1 ngày")
            if 'packagingDate' in data:
                product.packagingDate = pkg_val
            if 'expiryDate' in data:
                product.expiryDate = exp_val

        # TC-PROD-008: Cập nhật giá bán niêm yết
        if 'price' in data and data['price'] is not None and str(data['price']).strip() != '':
            try:
                p_val = float(data['price'])
                if p_val < 0:
                    raise ApiError(400, "Giá bán sản phẩm không được là số âm.")
                product.price = p_val
            except (ValueError, TypeError):
                raise ApiError(400, "Giá bán sản phẩm không hợp lệ.")

        if 'sku' in data and data['sku']:
            product.sku = data['sku'].strip()

        if 'minStockThreshold' in data:
            try:
                product.minStockThreshold = float(data['minStockThreshold'])
            except (ValueError, TypeError):
                pass

        if 'name' in data and data['name']:
            product.name = data['name'].strip()
        if new_qty is not None:
            product.totalQuantity = new_qty
        if 'qualityStatus' in data:
            if not ProductQuality.has_value(data['qualityStatus']):
                raise ApiError(400, f"Chất lượng sản phẩm không hợp lệ. Cho phép: {ProductQuality.values}")
            product.qualityStatus = data['qualityStatus']
        if 'unit' in data:
            if not ProductUnit.has_value(data['unit']):
                raise ApiError(400, f"Đơn vị sản phẩm không hợp lệ. Cho phép: {ProductUnit.values}")
            product.unit = data['unit']

        # Cập nhật liên kết vụ mùa (cropCycle) và đồng bộ thông tin
        if 'cropCycle' in data:
            c_val = data['cropCycle']
            if c_val and str(c_val).lower() not in ('null', 'undefined', ''):
                try:
                    product.cropCycle = CropCycle.objects(id=ObjectId(c_val)).first()
                    if product.cropCycle:
                        if not product.crops and product.cropCycle.crop:
                            product.crops = product.cropCycle.crop
                        if not product.greenhouse and product.cropCycle.greenhouse:
                            product.greenhouse = product.cropCycle.greenhouse
                        if not product.beds and product.cropCycle.bed:
                            product.beds = [product.cropCycle.bed]
                        if not product.seedBatch and product.cropCycle.seedBatch:
                            product.seedBatch = product.cropCycle.seedBatch
                except Exception:
                    pass
            else:
                product.cropCycle = None

        if 'crops' in data:
            cr_val = data['crops']
            if cr_val and str(cr_val).lower() not in ('null', 'undefined', ''):
                try:
                    product.crops = Vegetable.objects(id=ObjectId(cr_val)).first()
                except Exception:
                    pass
            elif not product.cropCycle:
                product.crops = None

        if 'category' in data:
            cat_val = data['category']
            if cat_val and str(cat_val).lower() not in ('null', 'undefined', ''):
                try:
                    product.category = Category.objects(id=ObjectId(cat_val)).first()
                except Exception:
                    pass

        if 'greenhouse' in data:
            gh_val = data['greenhouse']
            if gh_val and str(gh_val).lower() not in ('null', 'undefined', ''):
                try:
                    product.greenhouse = Greenhouse.objects(id=ObjectId(gh_val)).first()
                except Exception:
                    pass

        if 'bed' in data:
            b_val = data['bed']
            if b_val and str(b_val).lower() not in ('null', 'undefined', ''):
                try:
                    b_obj = Bed.objects(id=ObjectId(b_val)).first()
                    if b_obj:
                        product.beds = [b_obj]
                except Exception:
                    pass

        if 'seedOrigin' in data and data['seedOrigin']:
            product.seedOrigin = data['seedOrigin'].strip()

        if 'type' in data and data['type']:
            product.type = data['type'].strip()

        # TC-PROD-002, TC-PROD-015: Cập nhật trạng thái luân chuyển tuần tự
        # (Thu hoạch -> Sơ chế -> Đóng gói -> Lưu kho -> Bàn giao -> Vận chuyển -> Đã giao)
        if 'status' in data and data['status'] != product.status:
            target_raw = data['status']
            target_norm = STATUS_MAP.get(target_raw, target_raw)
            if not ProductStatus.has_value(target_norm):
                raise ApiError(400, f"Trạng thái sản phẩm không hợp lệ. Cho phép: {ProductStatus.values}")

            curr_norm = STATUS_MAP.get(product.status, product.status)
            if curr_norm in LIFECYCLE_STAGES and target_norm in LIFECYCLE_STAGES:
                c_idx = LIFECYCLE_STAGES.index(curr_norm)
                t_idx = LIFECYCLE_STAGES.index(target_norm)
                if t_idx != c_idx and t_idx != c_idx + 1:
                    raise ApiError(400, "Quy trình bắt buộc chuyển tuần tự theo các bước: Thu hoạch → Sơ chế → Đóng gói → Lưu kho → Bàn giao → Đang vận chuyển → Đã giao hàng.")

            now_utc = datetime.datetime.now(datetime.timezone.utc)
            if target_norm == ProductStatus.SHIPPED.value:
                tc = data.get('trackingCode') or data.get('tracking_code')
                if tc:
                    product.trackingCode = tc.strip()
            elif target_norm == ProductStatus.HANDED_OVER.value:
                product.handedOverBy = data.get('handedOverBy', getattr(request.user, 'name', '') or getattr(request.user, 'fullName', ''))
                product.handedOverTo = data.get('handedOverTo', 'Đơn vị vận chuyển')
                product.handedOverAt = now_utc
            elif target_norm == ProductStatus.DELIVERED.value:
                product.deliveredAt = now_utc

            if product.statusHistory is None:
                product.statusHistory = []
            product.statusHistory.append({
                "status": target_norm,
                "changedAt": now_utc.strftime("%Y-%m-%dT%H:%M:%SZ"),
                "changedBy": str(request.user.id) if hasattr(request.user, 'id') else "",
                "changedByName": getattr(request.user, 'name', '') or getattr(request.user, 'fullName', ''),
                "changedByRole": getattr(request.user, 'role', ''),
                "note": data.get('statusNote', data.get('notes', f'Cập nhật trạng thái sang {target_norm}')),
                "trackingCode": product.trackingCode,
                "handedOverBy": product.handedOverBy,
                "handedOverTo": product.handedOverTo,
            })
            product.status = target_norm

        if 'notes' in data:
            product.notes = data['notes']
        if 'image' in request.FILES:
            url = upload_image_to_cloudinary(request.FILES['image'])
            if url:
                product.image = url

        # Nếu có yêu cầu tái niêm phong hoặc sản phẩm đang ở trạng thái sơ chế (processing)
        if is_reseal_request or product.status == ProductStatus.PROCESSING.value:
            if (product.blockchain or {}).get("txStatus") == "CONFIRMED":
                if is_reseal_request:
                    raise ApiError(409, "Lô hàng đã được niêm phong bất biến trên Blockchain (CONFIRMED), không thể ghi đè mã băm.")
            else:
                crop_name = getattr(product.crops, 'name', '') if product.crops else ''
                cat_name = getattr(product.category, 'name', '') if product.category else ''
                gh_name = getattr(product.greenhouse, 'name', '') if product.greenhouse else ''
                monitoring_fp = (product.blockchain or {}).get("monitoringFingerprint") or BlockchainService.compute_monitoring_fingerprint(
                    product.cropCycle, product.beds, product.greenhouse
                )
                new_hash = BlockchainService.calculate_data_hash({
                    "batchCode": product.batchCode,
                    "cropName": crop_name,
                    "categoryName": cat_name,
                    "greenhouseName": gh_name,
                    "seedOrigin": product.seedOrigin,
                    "harvestDate": product.harvestDate,
                    "qualityStatus": product.qualityStatus,
                    "totalQuantity": product.totalQuantity,
                    "unit": product.unit,
                    "monitoringFingerprint": monitoring_fp,
                })
                now_utc = datetime.datetime.now(datetime.timezone.utc)
                if not product.blockchain:
                    product.blockchain = {}
                product.blockchain["dataHash"] = new_hash
                product.blockchain["monitoringFingerprint"] = monitoring_fp
                product.blockchain["recordedAt"] = now_utc
                if is_reseal_request:
                    product.blockchain["txStatus"] = "UNCOMMITTED"
                    product.blockchain["isVerified"] = False
                    if product.statusHistory is None:
                        product.statusHistory = []
                    product.statusHistory.append({
                        "status": product.status,
                        "changedAt": now_utc.strftime("%Y-%m-%dT%H:%M:%SZ"),
                        "changedBy": str(request.user.id) if hasattr(request.user, 'id') else "",
                        "changedByName": getattr(request.user, 'name', 'Admin'),
                        "changedByRole": getattr(request.user, 'role', 'admin'),
                        "note": f"Ký duyệt & Cập nhật mã băm off-chain: {reseal_reason}"
                    })

        product.save()
        p_dict = mongo_to_dict(product)
        broadcast("product_updated", p_dict)
        return Response({
            "success": True,
            "message": "Cập nhật sản phẩm thành công",
            "data": p_dict,
            "product": p_dict
        })


    if request.method == 'DELETE':
        del_id = str(product.id)
        product.delete()
        broadcast("product_deleted", {"id": del_id})
        return Response({
            "success": True,
            "message": "Xóa sản phẩm thành công"
        })

@api_view(['GET'])
@permission_classes([AllowAny])
def get_traceability(request, pid):
    """Truy xuất nguồn gốc công khai cho người tiêu dùng quét mã QR"""
    try:
        # Tìm theo ObjectId hoặc batchCode
        if ObjectId.is_valid(pid):
            product = Product.objects(id=ObjectId(pid)).first()
        else:
            product = Product.objects(batchCode=pid).first()
    except Exception:
        product = None

    if not product:
        raise ApiError(404, "Không tìm thấy thông tin nông sản từ mã quét này.")

    return Response({
        "success": True,
        "data": mongo_to_dict(product)
    })

@api_view(['GET'])
@authentication_classes([LenientMongoJWTAuthentication])
@permission_classes([AllowAny])
def verify_blockchain(request, pid):
    """Xác thực tính toàn vẹn dữ liệu so với sổ cái Blockchain (Hỗ trợ cả ObjectId và batchCode)"""
    try:
        if ObjectId.is_valid(pid):
            product = Product.objects(id=ObjectId(pid)).first()
        else:
            product = Product.objects(batchCode=pid).first()
    except Exception:
        raise ApiError(400, "ID hoặc mã lô không hợp lệ.")

    if not product:
        raise ApiError(404, "Không tìm thấy sản phẩm cần kiểm tra.")

    prod_dict = mongo_to_dict(product)
    verification = BlockchainService.verify_integrity(prod_dict)

    return Response({
        "success": True,
        "verification": verification,
        "data": {
            **verification,
            "onChainHash": verification.get("storedHash"),
        }
    })

@api_view(['POST'])
@permission_classes([IsAuthenticatedMongoUser])
def reseal_blockchain(request, pid):
    """Cập nhật lại mã băm off-chain khi lô hàng CHƯA xác nhận CONFIRMED trên Blockchain"""
    if getattr(request.user, 'role', '') not in [UserRole.ADMIN.value, UserRole.MANAGER.value]:
        raise ApiError(403, "Chỉ Quản trị viên hoặc Quản lý mới có quyền Ký duyệt Sổ cái Blockchain.")

    try:
        if ObjectId.is_valid(pid):
            product = Product.objects(id=ObjectId(pid)).first()
        else:
            product = Product.objects(batchCode=pid).first()
    except Exception:
        raise ApiError(400, "ID hoặc mã lô không hợp lệ.")

    if not product:
        raise ApiError(404, "Không tìm thấy sản phẩm cần tái niêm phong.")

    if (product.blockchain or {}).get("txStatus") == "CONFIRMED":
        raise ApiError(409, "Lô hàng đã xác nhận bất biến trên Blockchain (CONFIRMED), không được phép ghi đè onChainHash.")

    reason = str(request.data.get('reason', '')).strip()
    if not reason:
        reason = "Đồng bộ và chuẩn hóa mã băm niêm phong theo sản lượng thực tế"

    crop_name = getattr(product.crops, 'name', '') if product.crops else ''
    cat_name = getattr(product.category, 'name', '') if product.category else ''
    gh_name = getattr(product.greenhouse, 'name', '') if product.greenhouse else ''
    monitoring_fp = (product.blockchain or {}).get("monitoringFingerprint") or BlockchainService.compute_monitoring_fingerprint(
        product.cropCycle, product.beds, product.greenhouse
    )
    new_hash = BlockchainService.calculate_data_hash({
        "batchCode": product.batchCode,
        "cropName": crop_name,
        "categoryName": cat_name,
        "greenhouseName": gh_name,
        "seedOrigin": product.seedOrigin,
        "harvestDate": product.harvestDate,
        "qualityStatus": product.qualityStatus,
        "totalQuantity": product.totalQuantity,
        "unit": product.unit,
        "monitoringFingerprint": monitoring_fp,
    })
    now_utc = datetime.datetime.now(datetime.timezone.utc)
    if not product.blockchain:
        product.blockchain = {}
    product.blockchain["dataHash"] = new_hash
    product.blockchain["monitoringFingerprint"] = monitoring_fp
    product.blockchain["txStatus"] = "UNCOMMITTED"
    product.blockchain["recordedAt"] = now_utc
    product.blockchain["isVerified"] = False

    if product.statusHistory is None:
        product.statusHistory = []
    product.statusHistory.append({
        "status": product.status,
        "changedAt": now_utc.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "changedBy": str(request.user.id) if hasattr(request.user, 'id') else "",
        "changedByName": getattr(request.user, 'name', 'Admin'),
        "changedByRole": getattr(request.user, 'role', 'admin'),
        "note": f"Cập nhật mã băm off-chain trước khi ghi Blockchain: {reason}"
    })
    product.save()

    p_dict = mongo_to_dict(product)
    broadcast("product_updated", p_dict)
    return Response({
        "success": True,
        "message": "Đã cập nhật mã băm off-chain thành công! Hãy thực hiện ghi nhận lên Blockchain Sepolia.",
        "data": p_dict
    })


@api_view(['POST'])
@permission_classes([IsAuthenticatedMongoUser])
def register_blockchain_batch(request, pid):
    """Ghi nhận lô nông sản lên Smart Contract Sepolia (tách riêng bước tạo off-chain)."""
    if getattr(request.user, 'role', '') not in [UserRole.ADMIN.value, UserRole.MANAGER.value]:
        raise ApiError(403, "Chỉ Quản trị viên hoặc Quản lý mới có quyền ghi giao dịch Blockchain.")

    product = Product.objects(id=ObjectId(pid)).first() if ObjectId.is_valid(pid) else Product.objects(batchCode=pid).first()
    if not product:
        raise ApiError(404, "Không tìm thấy lô sản phẩm.")

    bc = product.blockchain or {}
    if bc.get("txStatus") == "CONFIRMED":
        raise ApiError(409, "Lô hàng này đã được xác nhận trên Blockchain (CONFIRMED).")
    if bc.get("txStatus") == "PENDING" and bc.get("txHash"):
        raise ApiError(409, "Giao dịch đang ở trạng thái PENDING. Vui lòng đối soát receipt thay vì gửi trùng.")

    _check_phi_before_harvest(product.cropCycle, product.beds, product.harvestDate)

    crop_name = getattr(product.crops, 'name', '') if product.crops else ''
    cat_name = getattr(product.category, 'name', '') if product.category else ''
    gh_name = getattr(product.greenhouse, 'name', '') if product.greenhouse else ''
    monitoring_fp = bc.get("monitoringFingerprint") or BlockchainService.compute_monitoring_fingerprint(
        product.cropCycle, product.beds, product.greenhouse
    )
    data_hash = BlockchainService.calculate_data_hash({
        "batchCode": product.batchCode,
        "cropName": crop_name,
        "categoryName": cat_name,
        "greenhouseName": gh_name,
        "seedOrigin": product.seedOrigin,
        "harvestDate": product.harvestDate,
        "qualityStatus": product.qualityStatus,
        "totalQuantity": product.totalQuantity,
        "unit": product.unit,
        "monitoringFingerprint": monitoring_fp,
    })

    onchain_res = BlockchainService.record_batch_on_chain(
        batch_code=product.batchCode,
        data_hash=data_hash,
        product_id=str(product.id),
        crop_name=crop_name,
        greenhouse_name=gh_name,
        harvest_date=product.harvestDate
    )
    onchain_res["monitoringFingerprint"] = monitoring_fp
    product.blockchain = onchain_res
    product.save()

    p_dict = mongo_to_dict(product)
    broadcast("product_updated", p_dict)
    return Response({
        "success": True,
        "message": f"Trạng thái giao dịch Blockchain: {onchain_res.get('txStatus')}",
        "data": p_dict,
        "blockchain": onchain_res
    })


@api_view(['POST'])
@permission_classes([IsAuthenticatedMongoUser])
def reconcile_blockchain_batch(request, pid):
    """Đối soát receipt giao dịch PENDING trên Sepolia và cập nhật trạng thái MongoDB."""
    if getattr(request.user, 'role', '') not in [UserRole.ADMIN.value, UserRole.MANAGER.value]:
        raise ApiError(403, "Chỉ Quản trị viên hoặc Quản lý mới có quyền đối soát giao dịch Blockchain.")

    product = Product.objects(id=ObjectId(pid)).first() if ObjectId.is_valid(pid) else Product.objects(batchCode=pid).first()
    if not product:
        raise ApiError(404, "Không tìm thấy lô sản phẩm.")

    rec = BlockchainService.reconcile_transaction(mongo_to_dict(product))
    if not product.blockchain:
        product.blockchain = {}
    product.blockchain["txStatus"] = rec.get("txStatus", product.blockchain.get("txStatus", "UNCOMMITTED"))
    product.blockchain["isVerified"] = bool(rec.get("isVerified", False))
    if rec.get("blockNumber") is not None:
        product.blockchain["blockNumber"] = rec["blockNumber"]
    product.save()

    p_dict = mongo_to_dict(product)
    broadcast("product_updated", p_dict)
    return Response({
        "success": True,
        "message": f"Đã đối soát Blockchain: {product.blockchain.get('txStatus')}",
        "data": p_dict,
        "reconciliation": rec
    })


@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticatedMongoUser])
def create_harvest_batch_srs(request):
    """Endpoint chuẩn SRS /api/products/harvest/ ánh xạ sang product_list."""
    return product_list(request._request)


@api_view(['POST'])
@permission_classes([IsAuthenticatedMongoUser])
def export_sale(request, pid):
    """TC-PROD-010, TC-PROD-011: Xuất kho bán hàng và tự động trừ tồn kho khả dụng"""
    if getattr(request.user, 'role', '') not in [UserRole.ADMIN.value, UserRole.MANAGER.value]:
        raise ApiError(403, "Chỉ Quản trị viên hoặc Quản lý mới có quyền thực hiện xuất kho bán hàng.")

    try:
        if ObjectId.is_valid(pid):
            product = Product.objects(id=ObjectId(pid)).first()
        else:
            product = Product.objects(batchCode=pid).first()
    except Exception:
        raise ApiError(400, "ID hoặc mã lô sản phẩm không hợp lệ.")

    if not product:
        raise ApiError(404, "Không tìm thấy sản phẩm.")

    assigned_gh = get_user_assigned_greenhouse_id(request.user)
    if assigned_gh is not None:
        prod_gh = getattr(product, 'greenhouse', None)
        prod_gh_id = getattr(prod_gh, 'id', prod_gh) if prod_gh else None
        if assigned_gh is False or str(assigned_gh) != str(prod_gh_id):
            raise ApiError(403, "Bạn không có quyền xuất kho sản phẩm của nhà kính này.")

    data = request.data
    raw_qty = data.get('quantity')
    if raw_qty is None:
        raise ApiError(400, "Vui lòng nhập số lượng xuất.")
    try:
        qty = float(raw_qty)
    except (ValueError, TypeError):
        raise ApiError(400, "Số lượng xuất phải là số hợp lệ.")

    if qty <= 0:
        raise ApiError(400, "Số lượng xuất phải lớn hơn 0.")

    customer = str(data.get('customer', 'Khách hàng')).strip() or 'Khách hàng'
    note = str(data.get('note', '')).strip()

    # Chống gửi trùng lặp thao tác trong vòng 15 giây
    now_utc = datetime.datetime.utcnow()
    if product.exportLogs:
        cutoff = now_utc - datetime.timedelta(seconds=15)
        for log in reversed(product.exportLogs):
            log_time = parse_date(log.get('exportedAt'))
            if log_time and log_time >= cutoff:
                if log.get('customer') == customer and float(log.get('quantity', 0)) == qty:
                    raise ApiError(400, "Yêu cầu xuất kho bán hàng cho khách này đang được xử lý, vui lòng không gửi trùng lặp.")
            else:
                break

    # TC-PROD-011: Chặn xuất kho vượt quá số lượng tồn kho khả dụng
    avail = product.availableQuantity
    if qty > avail:
        qty_str = int(qty) if qty.is_integer() else f"{qty:g}"
        avail_str = int(avail) if avail.is_integer() else f"{avail:g}"
        unit_str = product.unit or "thùng"
        raise ApiError(400, f"Số lượng xuất ({qty_str}) vượt quá số lượng tồn kho khả dụng ({avail_str} {unit_str})")

    # Sinh mã phiếu xuất
    timestamp_str = now_utc.strftime("%Y%m%d%H%M%S")
    export_code = f"EXP-{product.sku or product.batchCode or 'PROD'}-{timestamp_str}"

    product.soldQuantity = round((product.soldQuantity or 0.0) + qty, 2)
    if product.exportLogs is None:
        product.exportLogs = []

    product.exportLogs.append({
        "exportCode": export_code,
        "quantity": qty,
        "customer": customer,
        "exportedAt": now_utc.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "exportedBy": str(request.user.id) if hasattr(request.user, 'id') else "",
        "exportedByName": getattr(request.user, 'name', '') or getattr(request.user, 'fullName', ''),
        "note": note
    })
    product.save()

    p_dict = mongo_to_dict(product)
    broadcast("product_updated", p_dict)
    return Response({
        "success": True,
        "message": f"Xuất kho bán hàng thành công {qty} {product.unit}",
        "exportCode": export_code,
        "availableQuantity": product.availableQuantity,
        "data": p_dict,
        "product": p_dict
    })


@api_view(['POST'])
@permission_classes([IsAuthenticatedMongoUser])
def loss_dispose(request, pid):
    """TC-PROD-013: Xử lý hàng hỏng — Hạ cấp hoặc Tiêu hủy nông sản kèm lý do bắt buộc"""
    if getattr(request.user, 'role', '') not in [UserRole.ADMIN.value, UserRole.MANAGER.value]:
        raise ApiError(403, "Chỉ Quản trị viên hoặc Quản lý mới có quyền thực hiện xử lý hàng hỏng.")

    try:
        if ObjectId.is_valid(pid):
            product = Product.objects(id=ObjectId(pid)).first()
        else:
            product = Product.objects(batchCode=pid).first()
    except Exception:
        raise ApiError(400, "ID hoặc mã lô sản phẩm không hợp lệ.")

    if not product:
        raise ApiError(404, "Không tìm thấy sản phẩm.")

    assigned_gh = get_user_assigned_greenhouse_id(request.user)
    if assigned_gh is not None:
        prod_gh = getattr(product, 'greenhouse', None)
        prod_gh_id = getattr(prod_gh, 'id', prod_gh) if prod_gh else None
        if assigned_gh is False or str(assigned_gh) != str(prod_gh_id):
            raise ApiError(403, "Bạn không có quyền xử lý hàng hỏng của nhà kính này.")

    data = request.data
    action = str(data.get('action', 'dispose')).lower()
    if action not in ('dispose', 'downgrade'):
        raise ApiError(400, "Hành động không hợp lệ. Chọn 'dispose' (tiêu hủy) hoặc 'downgrade' (hạ cấp).")

    # Lý do là bắt buộc (TC-PROD-013)
    reason = str(data.get('reason', '')).strip()
    if not reason:
        raise ApiError(400, "Vui lòng nhập lý do tiêu hủy hoặc hạ cấp hàng.")

    raw_qty = data.get('quantity')
    if raw_qty is None:
        raise ApiError(400, "Vui lòng nhập số lượng cần xử lý.")
    try:
        qty = float(raw_qty)
    except (ValueError, TypeError):
        raise ApiError(400, "Số lượng xử lý phải là số hợp lệ.")

    if qty <= 0:
        raise ApiError(400, "Số lượng xử lý phải lớn hơn 0.")

    avail = product.availableQuantity
    if qty > avail:
        raise ApiError(400, f"Số lượng xử lý ({qty}) vượt quá số lượng tồn kho khả dụng ({avail}).")

    now_utc = datetime.datetime.utcnow()
    if product.lossLogs is None:
        product.lossLogs = []

    if action == 'dispose':
        product.lossQuantity = round((product.lossQuantity or 0.0) + qty, 2)
        product.lossLogs.append({
            "action": "dispose",
            "quantity": qty,
            "reason": reason,
            "loggedAt": now_utc.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "loggedBy": str(request.user.id) if hasattr(request.user, 'id') else "",
            "loggedByName": getattr(request.user, 'name', '') or getattr(request.user, 'fullName', '')
        })
        msg = f"Đã ghi nhận tiêu hủy {qty} {product.unit} kèm lý do: {reason}"
    else:  # downgrade
        new_quality = data.get('newQuality', ProductQuality.AVERAGE.value)
        new_grade = data.get('newGrade', 'Loại 2')
        product.lossLogs.append({
            "action": "downgrade",
            "quantity": qty,
            "reason": reason,
            "previousQuality": product.qualityStatus,
            "newQuality": new_quality,
            "newGrade": new_grade,
            "loggedAt": now_utc.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "loggedBy": str(request.user.id) if hasattr(request.user, 'id') else "",
            "loggedByName": getattr(request.user, 'name', '') or getattr(request.user, 'fullName', '')
        })
        product.qualityStatus = new_quality
        product.grade = new_grade
        msg = f"Đã hạ cấp {qty} {product.unit} sang {new_quality} ({new_grade})"

    product.save()
    p_dict = mongo_to_dict(product)
    broadcast("product_updated", p_dict)
    return Response({
        "success": True,
        "message": msg,
        "availableQuantity": product.availableQuantity,
        "data": p_dict,
        "product": p_dict
    })


@api_view(['POST'])
@permission_classes([IsAuthenticatedMongoUser])
def change_product_status(request, pid):
    """TC-PROD-002, TC-PROD-015: Cập nhật trạng thái luân chuyển tuần tự và ghi vết lịch sử"""
    if getattr(request.user, 'role', '') not in [UserRole.ADMIN.value, UserRole.MANAGER.value]:
        raise ApiError(403, "Chỉ Quản trị viên hoặc Quản lý mới có quyền cập nhật trạng thái chuỗi cung ứng lô hàng.")

    try:
        if ObjectId.is_valid(pid):
            product = Product.objects(id=ObjectId(pid)).first()
        else:
            product = Product.objects(batchCode=pid).first()
    except Exception:
        raise ApiError(400, "ID hoặc mã lô không hợp lệ.")

    if not product:
        raise ApiError(404, "Không tìm thấy sản phẩm.")

    target_raw = request.data.get('status')
    if not target_raw:
        raise ApiError(400, "Vui lòng chọn trạng thái mới.")

    target_norm = STATUS_MAP.get(target_raw, target_raw)
    if not ProductStatus.has_value(target_norm):
        raise ApiError(400, f"Trạng thái sản phẩm không hợp lệ. Cho phép: {ProductStatus.values}")

    curr_norm = STATUS_MAP.get(product.status, product.status)
    if curr_norm in LIFECYCLE_STAGES and target_norm in LIFECYCLE_STAGES:
        c_idx = LIFECYCLE_STAGES.index(curr_norm)
        t_idx = LIFECYCLE_STAGES.index(target_norm)
        if t_idx != c_idx and t_idx != c_idx + 1:
            raise ApiError(400, "Quy trình bắt buộc chuyển tuần tự theo các bước: Thu hoạch → Sơ chế → Đóng gói → Lưu kho → Bàn giao → Đang vận chuyển → Đã giao hàng.")

    now_utc = datetime.datetime.now(datetime.timezone.utc)
    if target_norm == ProductStatus.SHIPPED.value:
        tc = request.data.get('trackingCode') or request.data.get('tracking_code')
        if tc:
            product.trackingCode = tc.strip()
    elif target_norm == ProductStatus.HANDED_OVER.value:
        product.handedOverBy = request.data.get('handedOverBy', getattr(request.user, 'name', '') or getattr(request.user, 'fullName', ''))
        product.handedOverTo = request.data.get('handedOverTo', 'Đơn vị vận chuyển')
        product.handedOverAt = now_utc
    elif target_norm == ProductStatus.DELIVERED.value:
        product.deliveredAt = now_utc

    if product.statusHistory is None:
        product.statusHistory = []

    product.statusHistory.append({
        "status": target_norm,
        "changedAt": now_utc.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "changedBy": str(request.user.id) if hasattr(request.user, 'id') else "",
        "changedByName": getattr(request.user, 'name', '') or getattr(request.user, 'fullName', ''),
        "changedByRole": getattr(request.user, 'role', ''),
        "note": request.data.get('note', f"Chuyển trạng thái sang {target_norm}"),
        "trackingCode": product.trackingCode,
        "handedOverBy": product.handedOverBy,
        "handedOverTo": product.handedOverTo,
    })
    product.status = target_norm
    product.save()

    p_dict = mongo_to_dict(product)
    broadcast("product_updated", p_dict)
    return Response({
        "success": True,
        "message": f"Cập nhật trạng thái thành công sang {target_norm}",
        "data": p_dict,
        "product": p_dict
    })


@api_view(['GET'])
@permission_classes([IsAuthenticatedMongoUser])
def get_inventory_summary(request):
    """TC-PROD-009, TC-PROD-012: Tổng quan tồn kho thành phẩm, cảnh báo sắp hết hàng và cận date"""
    assigned_gh = get_user_assigned_greenhouse_id(request.user)
    if assigned_gh is not None:
        if assigned_gh is False:
            products = []
        else:
            products = Product.objects(greenhouse=ObjectId(assigned_gh))
    else:
        products = Product.objects.all()

    today = datetime.datetime.utcnow().date()
    total_items = 0
    total_available_qty = 0.0
    total_sold_qty = 0.0
    total_loss_qty = 0.0
    low_stock_count = 0
    expiring_soon_count = 0
    expired_count = 0

    for p in products:
        total_items += 1
        avail = p.availableQuantity
        total_available_qty += avail
        total_sold_qty += float(p.soldQuantity or 0.0)
        total_loss_qty += float(p.lossQuantity or 0.0)

        threshold = float(p.minStockThreshold or 10.0)
        if avail < threshold:
            low_stock_count += 1

        if p.expiryDate:
            try:
                exp_date = p.expiryDate.date() if isinstance(p.expiryDate, datetime.datetime) else parse_date(p.expiryDate).date()
                diff = (exp_date - today).days
                if diff < 0:
                    expired_count += 1
                elif diff <= 3:
                    expiring_soon_count += 1
            except Exception:
                pass

    return Response({
        "success": True,
        "data": {
            "totalProducts": total_items,
            "totalAvailableQuantity": round(total_available_qty, 2),
            "totalSoldQuantity": round(total_sold_qty, 2),
            "totalLossQuantity": round(total_loss_qty, 2),
            "lowStockCount": low_stock_count,
            "expiringSoonCount": expiring_soon_count,
            "expiredCount": expired_count
        }
    })


@api_view(['GET'])
@permission_classes([IsAuthenticatedMongoUser])
def export_inventory_excel(request):
    """TC-PROD-020: Xuất báo cáo tồn kho thành phẩm ra file Excel với 7 cột chuẩn"""
    import io

    assigned_gh = get_user_assigned_greenhouse_id(request.user)
    if assigned_gh is not None:
        if assigned_gh is False:
            products = []
        else:
            products = Product.objects(greenhouse=ObjectId(assigned_gh))
    else:
        products = Product.objects.all()

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Ton_Kho_Thanh_Pham"

    # Exact 7 columns (TC-PROD-020)
    headers = ["SKU", "Tên sản phẩm", "Tồn đầu kỳ", "Nhập đóng gói", "Xuất bán hàng", "Hao hụt tiêu hủy", "Tồn cuối kỳ"]
    ws.append(headers)

    header_fill = PatternFill(start_color="10B981", end_color="10B981", fill_type="solid")
    header_font = Font(name="Arial", size=11, bold=True, color="FFFFFF")
    thin_border = Border(
        left=Side(style='thin', color='DDDDDD'),
        right=Side(style='thin', color='DDDDDD'),
        top=Side(style='thin', color='DDDDDD'),
        bottom=Side(style='thin', color='DDDDDD')
    )

    for cell in ws[1]:
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center")

    for p in products:
        sku = p.sku or p.batchCode or f"SKU-{p.id}"
        name = p.name or "N/A"
        nhap = float(p.totalQuantity or 0.0)
        xuat = float(p.soldQuantity or 0.0)
        haohut = float(p.lossQuantity or 0.0)
        ton_dau = 0.0
        ton_cuoi = p.availableQuantity

        row = [sku, name, ton_dau, nhap, xuat, haohut, ton_cuoi]
        ws.append(row)

    for row in ws.iter_rows(min_row=2, max_row=ws.max_row, min_col=1, max_col=7):
        for col_idx, cell in enumerate(row):
            cell.font = Font(name="Arial", size=10)
            cell.border = thin_border
            if col_idx >= 2:
                cell.alignment = Alignment(horizontal="right", vertical="center")
            else:
                cell.alignment = Alignment(horizontal="left", vertical="center")

    for col in ws.columns:
        max_len = max(len(str(cell.value or '')) for cell in col)
        col_letter = openpyxl.utils.get_column_letter(col[0].column)
        ws.column_dimensions[col_letter].width = max(max_len + 4, 12)

    now = datetime.datetime.utcnow()
    filename = now.strftime("Bao_Cao_Ton_Kho_Thanh_Pham_%Y%m.xlsx")
    output = io.BytesIO()
    wb.save(output)
    output.seek(0)

    response = HttpResponse(
        output.getvalue(),
        content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    )
    response['Content-Disposition'] = f'attachment; filename="{filename}"'
    return response
