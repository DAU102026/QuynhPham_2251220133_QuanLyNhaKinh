from bson import ObjectId
from rest_framework.decorators import api_view, permission_classes, authentication_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework import status

from common.auth import LenientMongoJWTAuthentication
from common.permissions import IsAuthenticatedMongoUser, get_user_assigned_greenhouse_id
from common.exceptions import ApiError
from common.serializers import mongo_to_dict
from common.realtime import broadcast
from common.enums import NotificationType, NotificationSeverity
from apps.notifications.models import Notification

@api_view(['GET', 'POST'])
def notification_list(request):
    if request.method == 'GET':
        page = int(request.GET.get('page', 1))
        limit = int(request.GET.get('limit', 20))
        offset = (page - 1) * limit

        assigned_gh = get_user_assigned_greenhouse_id(request.user)
        user_id_obj = ObjectId(request.user.id) if hasattr(request.user, 'id') and request.user.id else None

        # TC-CARE-001 & TC-CARE-021: Phân định thông báo cá nhân vs thông báo chung
        # 1. Thông báo cá nhân (userId != None): CHỈ đúng người nhận được phép thấy
        # 2. Thông báo chung (userId == None): nhân viên thấy theo nhà kính hoặc toàn hệ thống
        if assigned_gh:
            or_conditions = [
                {"userId": user_id_obj} if user_id_obj else {"_id": None},
                {"userId": None, "greenhouseId": ObjectId(assigned_gh)},
                {"userId": None, "greenhouseId": None},
            ]
        elif assigned_gh is False:
            or_conditions = [
                {"userId": user_id_obj} if user_id_obj else {"_id": None},
                {"userId": None, "greenhouseId": None},
            ]
        else:
            # Admin / Quản lý toàn quyền: nhận thông báo cá nhân của mình + toàn bộ thông báo chung
            or_conditions = [
                {"userId": user_id_obj} if user_id_obj else {"_id": None},
                {"userId": None},
            ]

        qs = Notification.objects(__raw__={"$or": or_conditions}).order_by('-createdAt')

        total_count = qs.count()
        notifs = qs.skip(offset).limit(limit)

        data = [mongo_to_dict(n) for n in notifs]
        return Response({
            "success": True,
            "data": data,
            "totalCount": total_count
        })

    # POST: Tạo thông báo mới
    data = request.data
    notif_type = data.get('type', NotificationType.SYSTEM.value)
    if notif_type and not NotificationType.has_value(notif_type):
        raise ApiError(400, f"Loại thông báo không hợp lệ. Cho phép: {NotificationType.values}")

    severity = data.get('severity', NotificationSeverity.INFO.value)
    if severity and not NotificationSeverity.has_value(severity):
        raise ApiError(400, f"Mức độ thông báo không hợp lệ. Cho phép: {NotificationSeverity.values}")

    notif = Notification(
        title=data.get('title', 'Thông báo hệ thống'),
        message=data.get('message', ''),
        type=notif_type,
        severity=severity,
        referenceId=data.get('referenceId'),
        referenceType=data.get('referenceType')
    )
    if request.user and getattr(request.user, 'is_authenticated', False):
        notif.userId = request.user

    notif.save()
    serialized = mongo_to_dict(notif)
    broadcast("new_notification", serialized)

    return Response({
        "success": True,
        "notification": serialized,
        "message": "Gửi thông báo thành công"
    }, status=status.HTTP_201_CREATED)

@api_view(['GET'])
@authentication_classes([LenientMongoJWTAuthentication])
@permission_classes([AllowAny])
def my_notifications(request):
    user = request.user
    if not user or not getattr(user, 'is_authenticated', False):
        return Response({
            "success": True,
            "data": [],
            "totalCount": 0,
            "unreadCount": 0
        })

    user_id = user.id
    assigned_gh = get_user_assigned_greenhouse_id(user)

    if assigned_gh:
        user_filter = {
            "$and": [
                {"$or": [{"userId": None}, {"userId": user_id}]},
                {"$or": [{"greenhouseId": None}, {"greenhouseId": ObjectId(assigned_gh)}]}
            ]
        }
        unread_filter = {
            "$and": [
                {"$or": [{"userId": user_id, "isRead": False}, {"userId": None, "readBy": {"$ne": user_id}}]},
                {"$or": [{"greenhouseId": None}, {"greenhouseId": ObjectId(assigned_gh)}]}
            ]
        }
    elif assigned_gh is False:
        user_filter = {
            "$and": [
                {"$or": [{"userId": None}, {"userId": user_id}]},
                {"greenhouseId": None}
            ]
        }
        unread_filter = {
            "$and": [
                {"$or": [{"userId": user_id, "isRead": False}, {"userId": None, "readBy": {"$ne": user_id}}]},
                {"greenhouseId": None}
            ]
        }
    else:
        user_filter = {
            "$or": [
                {"userId": None},
                {"userId": user_id}
            ]
        }
        unread_filter = {
            "$or": [
                {"userId": user_id, "isRead": False},
                {"userId": None, "readBy": {"$ne": user_id}}
            ]
        }

    # Lấy thông báo gửi riêng cho user hoặc toàn hệ thống (userId=None)
    qs = Notification.objects(__raw__=user_filter).order_by('-createdAt')
    total_count = qs.count()

    # Chưa đọc nếu là thông báo cá nhân chưa đọc HOẶC thông báo chung chưa nằm trong readBy
    unread_count = Notification.objects(__raw__=unread_filter).count()


    page = int(request.GET.get('page', 1))
    limit = int(request.GET.get('limit', 20))
    offset = (page - 1) * limit

    items = qs.skip(offset).limit(limit)
    data = []
    for item in items:
        d = mongo_to_dict(item)
        read_by_ids = [str(r.id if hasattr(r, 'id') else r) for r in (item.readBy or [])]
        is_read_for_me = bool(item.isRead and item.userId and str(item.userId.id if hasattr(item.userId, 'id') else item.userId) == str(user_id)) or (str(user_id) in read_by_ids)
        d['isRead'] = is_read_for_me
        data.append(d)

    return Response({
        "success": True,
        "data": data,
        "totalCount": total_count,
        "unreadCount": unread_count
    })

@api_view(['PATCH'])
@permission_classes([IsAuthenticatedMongoUser])
def mark_all_as_read(request):
    user = request.user
    # Đánh dấu đã đọc các thông báo riêng
    Notification.objects(userId=user.id, isRead=False).update(isRead=True)
    # Thêm user vào danh sách readBy của các thông báo chung
    Notification.objects(userId=None, readBy__ne=user.id).update(push__readBy=user)

    broadcast("notifications_all_read", {"userId": str(user.id)})
    return Response({
        "success": True,
        "message": "Đã đánh dấu tất cả là đã đọc"
    })

@api_view(['PATCH'])
@permission_classes([IsAuthenticatedMongoUser])
def mark_one_as_read(request, noId):
    try:
        notif = Notification.objects(id=ObjectId(noId)).first()
    except Exception:
        raise ApiError(400, "ID thông báo không hợp lệ.")

    if not notif:
        raise ApiError(404, "Không tìm thấy thông báo.")

    if notif.userId and str(notif.userId.id if hasattr(notif.userId, 'id') else notif.userId) == str(request.user.id):
        notif.isRead = True
    else:
        read_by_ids = [str(r.id if hasattr(r, 'id') else r) for r in (notif.readBy or [])]
        if str(request.user.id) not in read_by_ids:
            if notif.readBy is None:
                notif.readBy = []
            notif.readBy.append(request.user)

    notif.save()

    return Response({
        "success": True,
        "message": "Đã đánh dấu đã đọc"
    })

@api_view(['DELETE'])
@permission_classes([IsAuthenticatedMongoUser])
def delete_notification(request, noId):
    try:
        notif = Notification.objects(id=ObjectId(noId)).first()
    except Exception:
        raise ApiError(400, "ID không hợp lệ.")

    if not notif:
        raise ApiError(404, "Không tìm thấy thông báo.")

    notif.delete()
    broadcast("notification_deleted", {"noId": noId})

    return Response({
        "success": True,
        "message": "Xóa thông báo thành công"
    })
