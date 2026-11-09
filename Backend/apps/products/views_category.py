from bson import ObjectId
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework import status

from common.permissions import IsAuthenticatedMongoUser, IsManagerOrAdmin
from common.exceptions import ApiError
from common.serializers import mongo_to_dict
from apps.products.models import Category

@api_view(['GET', 'POST'])
def category_list(request):
    if request.method == 'GET':
        categories = Category.objects().order_by('-createdAt')
        data = [mongo_to_dict(c) for c in categories]
        return Response({
            "success": True,
            "data": data,
            "totalCount": len(data)
        })

    # POST: Tạo danh mục
    name = request.data.get('name', '').strip()
    if not name:
        raise ApiError(400, "Vui lòng nhập tên danh mục.")

    if Category.objects(name=name).first():
        raise ApiError(400, "Danh mục này đã tồn tại.")

    cat = Category(
        name=name,
        description=request.data.get('description', '')
    )
    cat.save()

    return Response({
        "success": True,
        "message": "Tạo danh mục thành công",
        "data": mongo_to_dict(cat)
    }, status=status.HTTP_201_CREATED)

@api_view(['GET', 'PUT', 'DELETE'])
def category_detail(request, cid):
    try:
        cat = Category.objects(id=ObjectId(cid)).first()
    except Exception:
        raise ApiError(400, "ID danh mục không hợp lệ.")

    if not cat:
        raise ApiError(404, "Không tìm thấy danh mục.")

    if request.method == 'GET':
        return Response({
            "success": True,
            "data": mongo_to_dict(cat)
        })

    if request.method == 'PUT':
        if 'name' in request.data:
            cat.name = request.data['name'].strip()
        if 'description' in request.data:
            cat.description = request.data['description']
        cat.save()

        return Response({
            "success": True,
            "message": "Cập nhật danh mục thành công",
            "data": mongo_to_dict(cat)
        })

    if request.method == 'DELETE':
        cat.delete()
        return Response({
            "success": True,
            "message": "Xóa danh mục thành công"
        })
