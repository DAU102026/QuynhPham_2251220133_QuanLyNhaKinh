import random
import string
import datetime
from bson import ObjectId
from rest_framework.decorators import api_view, permission_classes, authentication_classes, throttle_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework import status

from common.auth import LenientMongoJWTAuthentication
from common.permissions import IsAuthenticatedMongoUser
from common.exceptions import ApiError
from common.serializers import mongo_to_dict
from common.realtime import broadcast
from common.notifications import send_system_notification
from common.throttling import OrderRateThrottle
from apps.products.models import Product, Category
from apps.products.models_order import Order
from apps.greenhouses.models import Greenhouse

def generate_order_code():
    today = datetime.datetime.now().strftime("%Y%m%d")
    rand_chars = ''.join(random.choices(string.ascii_uppercase + string.digits, k=4))
    return f"ORD-{today}-{rand_chars}"

@api_view(['GET'])
@authentication_classes([LenientMongoJWTAuthentication])
@permission_classes([AllowAny])
def public_product_list(request):
    """API Công khai: Lấy danh sách nông sản mở bán trên Cổng Thương Mại Điện Tử"""
    query = request.GET
    filter_dict = {'isAvailableForSale': True}

    # Tìm kiếm theo tên
    search = query.get('search') or query.get('q')
    if search:
        qs = Product.objects(name__icontains=search.strip(), **filter_dict)
    else:
        qs = Product.objects(**filter_dict)

    # Lọc danh mục
    category_id = query.get('category')
    if category_id and category_id != 'all':
        try:
            qs = qs.filter(category=ObjectId(category_id))
        except Exception:
            pass

    # Lọc nhà kính
    gh_id = query.get('greenhouse')
    if gh_id and gh_id != 'all':
        try:
            qs = qs.filter(greenhouse=ObjectId(gh_id))
        except Exception:
            pass

    # Lọc chất lượng
    quality = query.get('quality')
    if quality and quality != 'all':
        qs = qs.filter(qualityStatus=quality)

    # Lọc sản phẩm nổi bật
    if query.get('featured') == 'true':
        qs = qs.filter(featured=True)

    # Sắp xếp
    sort_by = query.get('sort', 'newest')
    if sort_by == 'price_asc':
        qs = qs.order_by('price')
    elif sort_by == 'price_desc':
        qs = qs.order_by('-price')
    else:
        qs = qs.order_by('-harvestDate', '-createdAt')

    total_count = qs.count()
    page = int(query.get('page', 1))
    limit = int(query.get('limit', 20))
    offset = (page - 1) * limit

    products = qs.skip(offset).limit(limit)
    data = []
    for p in products:
        item = mongo_to_dict(p)
        # Nạp thêm thông tin nhà kính và rau
        if p.greenhouse:
            item['greenhouseName'] = p.greenhouse.name
        if p.crops:
            item['cropName'] = getattr(p.crops, 'name', 'Nông sản sạch')
        if p.category:
            item['categoryName'] = getattr(p.category, 'name', 'Rau củ quả')
        data.append(item)

    return Response({
        "success": True,
        "data": data,
        "totalCount": total_count,
        "page": page,
        "limit": limit
    })

@api_view(['GET'])
@authentication_classes([LenientMongoJWTAuthentication])
@permission_classes([AllowAny])
def public_product_detail(request, pid):
    """API Công khai: Lấy chi tiết nông sản kèm hồ sơ liên kết nguồn gốc nông trại"""
    try:
        product = Product.objects(id=ObjectId(pid)).first()
    except Exception:
        raise ApiError(400, "Mã sản phẩm không hợp lệ.")

    if not product:
        raise ApiError(404, "Không tìm thấy sản phẩm.")

    item = mongo_to_dict(product)
    
    # Nạp chi tiết Nhà kính
    if product.greenhouse:
        item['greenhouseInfo'] = {
            "id": str(product.greenhouse.id),
            "name": product.greenhouse.name,
            "address": getattr(product.greenhouse, 'address', 'Đà Lạt, Lâm Đồng'),
            "image": product.greenhouse.image,
            "latitude": getattr(product.greenhouse, 'latitude', 11.9404),
            "longitude": getattr(product.greenhouse, 'longitude', 108.4583),
        }
    
    # Nạp chi tiết Vụ mùa
    if product.cropCycle:
        item['cropCycleInfo'] = {
            "id": str(product.cropCycle.id),
            "name": getattr(product.cropCycle, 'name', ''),
            "cycleCode": getattr(product.cropCycle, 'cycleCode', ''),
            "stage": getattr(product.cropCycle, 'stage', ''),
        }

    # Nạp chi tiết Danh sách Luống canh tác
    if product.beds:
        item['bedsInfo'] = [
            {
                "id": str(b.id),
                "name": b.name,
                "substrateType": getattr(b, 'substrateType', 'Đất thịt tự nhiên'),
                "irrigationType": getattr(b, 'irrigationType', 'Tưới nhỏ giọt'),
            }
            for b in product.beds if b
        ]

    return Response({
        "success": True,
        "data": item
    })

@api_view(['GET'])
@authentication_classes([LenientMongoJWTAuthentication])
@permission_classes([AllowAny])
def public_categories(request):
    """API Công khai: Lấy danh mục nông sản phục vụ thanh menu cửa hàng"""
    cats = Category.objects().all()
    data = []
    for c in cats:
        d = mongo_to_dict(c)
        d['productCount'] = Product.objects(category=c, isAvailableForSale=True).count()
        data.append(d)

    return Response({
        "success": True,
        "data": data
    })

@api_view(['GET'])
@authentication_classes([LenientMongoJWTAuthentication])
@permission_classes([AllowAny])
def get_greenhouses_map_info(request):
    """API Công khai: Lấy tọa độ bản đồ & thông tin các nhà kính mở cửa đón khách"""
    ghs = Greenhouse.objects().all()
    data = []
    for g in ghs:
        item = {
            "id": str(g.id),
            "name": g.name,
            "image": g.image,
            "address": getattr(g, 'address', 'Khu Nông Nghiệp Công Nghệ Cao GreenHouse, TP. Đà Lạt, Lâm Đồng'),
            "latitude": getattr(g, 'latitude', 11.9404),
            "longitude": getattr(g, 'longitude', 108.4583),
            "phone": getattr(g, 'phone', '0988 123 456'),
            "description": getattr(g, 'description', 'Khu nhà màng công nghệ cao, tự động hóa vi khí hậu và tưới nhỏ giọt chuẩn VietGAP.'),
            "numberOfCages": g.numberOfCages,
        }
        data.append(item)

    return Response({
        "success": True,
        "data": data
    })

@api_view(['POST'])
@permission_classes([AllowAny])
@throttle_classes([OrderRateThrottle])
def create_public_order(request):
    """API Công khai: Khách hàng đặt mua nông sản sạch trực tuyến"""
    data = request.data
    name = (data.get('customerName') or '').strip()
    phone = (data.get('customerPhone') or '').strip()
    address = (data.get('shippingAddress') or '').strip()
    items = data.get('items') or []

    if not name:
        raise ApiError(400, "Vui lòng nhập họ tên người nhận hàng.")
    if not phone:
        raise ApiError(400, "Vui lòng nhập số điện thoại liên hệ.")
    if not address:
        raise ApiError(400, "Vui lòng nhập địa chỉ nhận hàng.")
    if not items or len(items) == 0:
        raise ApiError(400, "Giỏ hàng hiện đang trống.")

    # Tính toán tổng tiền
    computed_total = 0.0
    sanitized_items = []
    for it in items:
        qty = float(it.get('quantity', 1))
        unit_price = float(it.get('price', 0))
        subtotal = qty * unit_price
        computed_total += subtotal
        sanitized_items.append({
            "productId": str(it.get('productId') or it.get('_id') or ''),
            "name": it.get('name', 'Nông sản sạch'),
            "image": it.get('image', ''),
            "batchCode": it.get('batchCode', ''),
            "price": unit_price,
            "quantity": qty,
            "unit": it.get('unit', 'kg'),
            "subtotal": subtotal
        })

    user_obj = None
    if request.user and getattr(request.user, 'is_authenticated', False):
        user_obj = request.user

    order_code = generate_order_code()
    order = Order(
        orderCode=order_code,
        user=user_obj,
        customerName=name,
        customerPhone=phone,
        customerEmail=(data.get('customerEmail') or '').strip(),
        shippingAddress=address,
        note=(data.get('note') or '').strip(),
        items=sanitized_items,
        totalAmount=computed_total,
        paymentMethod=data.get('paymentMethod', 'cod'),
        status='PENDING'
    )
    order.save()

    order_dict = mongo_to_dict(order)
    # Báo động Realtime cho Quản trị viên
    broadcast("new_ecommerce_order", {
        "orderCode": order.orderCode,
        "customerName": order.customerName,
        "totalAmount": order.totalAmount,
        "itemCount": len(order.items)
    })

    try:
        send_system_notification(
            title="🛒 Đơn đặt hàng nông sản mới",
            message=f"Khách hàng {order.customerName} ({order.customerPhone}) vừa đặt đơn #{order.orderCode} (Tổng: {order.totalAmount:,.0f} đ).",
            notif_type="harvest",
            severity="info",
            reference_id=str(order.id),
            reference_type="Order"
        )
    except Exception:
        pass

    return Response({
        "success": True,
        "message": f"Đặt hàng thành công! Mã đơn của bạn là {order_code}.",
        "data": order_dict
    }, status=status.HTTP_201_CREATED)

@api_view(['GET'])
@permission_classes([IsAuthenticatedMongoUser])
def get_my_orders(request):
    """API Khách hàng: Lấy danh sách lịch sử đơn hàng của cá nhân"""
    orders = Order.objects(user=request.user).order_by('-createdAt')
    return Response({
        "success": True,
        "data": [mongo_to_dict(o) for o in orders]
    })

@api_view(['GET'])
@permission_classes([IsAuthenticatedMongoUser])
def admin_list_orders(request):
    """API Quản trị viên: Lấy tất cả đơn hàng thương mại điện tử"""
    if not request.user or request.user.role not in ['admin', 'manager', 'staff']:
        raise ApiError(403, "Bạn không có quyền xem danh sách đơn hàng.")

    status_filter = request.GET.get('status')
    if status_filter and status_filter != 'ALL':
        orders = Order.objects(status=status_filter.upper()).order_by('-createdAt')
    else:
        orders = Order.objects().order_by('-createdAt')

    return Response({
        "success": True,
        "data": [mongo_to_dict(o) for o in orders],
        "totalCount": orders.count()
    })

@api_view(['PUT'])
@permission_classes([IsAuthenticatedMongoUser])
def admin_update_order_status(request, order_id):
    """API Quản trị viên: Cập nhật trạng thái đơn hàng (PENDING, PROCESSING, SHIPPING, COMPLETED, CANCELLED)"""
    if not request.user or request.user.role not in ['admin', 'manager', 'staff']:
        raise ApiError(403, "Bạn không có quyền cập nhật đơn hàng.")

    try:
        order = Order.objects(id=ObjectId(order_id)).first()
    except Exception:
        raise ApiError(400, "Mã đơn hàng không hợp lệ.")

    if not order:
        raise ApiError(404, "Không tìm thấy đơn hàng.")

    new_status = (request.data.get('status') or '').upper()
    valid_statuses = ['PENDING', 'PROCESSING', 'SHIPPING', 'COMPLETED', 'CANCELLED']
    if new_status not in valid_statuses:
        raise ApiError(400, f"Trạng thái không hợp lệ. Chỉ chấp nhận: {', '.join(valid_statuses)}")

    order.status = new_status
    if new_status == 'COMPLETED':
        order.paymentStatus = 'PAID'
    order.save()

    data_dict = mongo_to_dict(order)
    broadcast("order_status_updated", {
        "orderId": str(order.id),
        "orderCode": order.orderCode,
        "status": order.status
    })

    return Response({
        "success": True,
        "message": f"Đã cập nhật trạng thái đơn {order.orderCode} sang {new_status}.",
        "data": data_dict
    })
