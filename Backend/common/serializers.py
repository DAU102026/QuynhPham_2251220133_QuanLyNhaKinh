"""
Common serializers and caching utilities for MongoDB Document models
Chuyển đổi dữ liệu MongoEngine Document sang JSON-serializable dict
"""

import datetime
from bson import ObjectId

_serializer_cache = {}

def invalidate_serializer_cache():
    """Xóa cache serializer khi có sự kiện cập nhật dữ liệu"""
    global _serializer_cache
    _serializer_cache.clear()

def mongo_to_dict(obj, depth=2):
    """
    Chuyển đổi đối tượng MongoEngine Document, EmbeddedDocument,
    hoặc dict/list sang Python dict chuẩn JSON-serializable
    Hỗ trợ tương thích cả _id và id cho Frontend React
    """
    if obj is None:
        return None

    if isinstance(obj, (str, int, float, bool)):
        return obj

    if isinstance(obj, ObjectId):
        return str(obj)

    if isinstance(obj, (datetime.datetime, datetime.date)):
        return obj.isoformat()

    if isinstance(obj, (list, tuple, set)):
        return [mongo_to_dict(item, depth=depth) for item in obj]

    if isinstance(obj, dict):
        res = {}
        for k, v in obj.items():
            res[k] = mongo_to_dict(v, depth=depth)
        if '_id' in res and 'id' not in res:
            res['id'] = str(res['_id'])
        return res

    # MongoEngine Document hoặc EmbeddedDocument
    if hasattr(obj, 'to_mongo'):
        raw = obj.to_mongo()
        if hasattr(raw, 'to_dict'):
            data = raw.to_dict()
        elif isinstance(raw, dict):
            data = dict(raw)
        else:
            data = {}

        res = {}
        for k, v in data.items():
            res[k] = mongo_to_dict(v, depth=depth)

        # Đảm bảo có cả id và _id dạng string
        if '_id' in res:
            id_str = str(res['_id'])
            res['_id'] = id_str
            if 'id' not in res:
                res['id'] = id_str
        elif hasattr(obj, 'id') and obj.id:
            id_str = str(obj.id)
            res['id'] = id_str
            res['_id'] = id_str

        return res

    return str(obj)
