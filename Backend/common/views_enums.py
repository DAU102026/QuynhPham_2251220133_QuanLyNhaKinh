"""
Views trả về danh mục Enum tập trung cho toàn bộ hệ thống
Hỗ trợ Frontend và Mobile truy vấn Single Source of Truth
"""

from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from common.enums import ALL_SYSTEM_ENUMS


@api_view(['GET'])
@permission_classes([AllowAny])
def system_enums_endpoint(request):
    """
    GET /api/system/enums
    Trả về toàn bộ danh mục Enum hoặc lọc theo tên (?name=BedStatus)
    """
    name_filter = request.GET.get('name')
    if name_filter:
        enum_cls = ALL_SYSTEM_ENUMS.get(name_filter)
        if not enum_cls:
            return Response({
                "success": False,
                "message": f"Không tìm thấy Enum '{name_filter}'."
            }, status=404)
        return Response({
            "success": True,
            "data": {
                "name": name_filter,
                "values": list(enum_cls.values),
                "choices": [{"value": v, "label": l} for v, l in enum_cls.choices],
                "meta": enum_cls.get_meta()
            }
        })

    result = {}
    for enum_name, enum_cls in ALL_SYSTEM_ENUMS.items():
        result[enum_name] = {
            "values": list(enum_cls.values),
            "choices": [{"value": v, "label": l} for v, l in enum_cls.choices],
            "meta": enum_cls.get_meta()
        }

    return Response({
        "success": True,
        "totalEnums": len(result),
        "data": result
    })
