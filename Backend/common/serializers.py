import time
import datetime
from bson import ObjectId
from bson.dbref import DBRef
from mongoengine import Document, EmbeddedDocument
from mongoengine.base import BaseDocument
from mongoengine.fields import ReferenceField, ListField

# Bộ nhớ đệm tham chiếu (Reference Cache) hiệu năng cao cho toàn bộ hệ thống
# Giúp loại bỏ hoàn toàn bão truy vấn N+1 qua mạng tới MongoDB Atlas
_REF_CACHE = {}
_DEAD_REF_CACHE = set()
_LAST_CACHE_TIME = 0.0
CACHE_TTL = 60.0  # Tự động refresh sau 60 giây

def invalidate_serializer_cache():
    """Xóa sạch cache tham chiếu khi có thay đổi dữ liệu (create, update, delete)"""
    global _REF_CACHE, _DEAD_REF_CACHE, _LAST_CACHE_TIME
    _REF_CACHE.clear()
    _DEAD_REF_CACHE.clear()
    _LAST_CACHE_TIME = 0.0

def _get_referenced_doc(target_cls, raw_val):
    global _LAST_CACHE_TIME
    now = time.time()
    if now - _LAST_CACHE_TIME > CACHE_TTL:
        _REF_CACHE.clear()
        _DEAD_REF_CACHE.clear()
        _LAST_CACHE_TIME = now

    if not raw_val:
        return None

    if isinstance(raw_val, Document):
        return raw_val

    raw_id = raw_val.id if hasattr(raw_val, 'id') else raw_val
    if isinstance(raw_id, DBRef):
        raw_id = raw_id.id
    if not raw_id:
        return None

    str_id = str(raw_id)
    cache_key = (target_cls.__name__, str_id)
    if cache_key in _REF_CACHE:
        return _REF_CACHE[cache_key]
    if cache_key in _DEAD_REF_CACHE:
        return None

    try:
        obj = target_cls.objects(id=ObjectId(str_id)).first()
        if obj:
            _REF_CACHE[cache_key] = obj
            return obj
        else:
            _DEAD_REF_CACHE.add(cache_key)
            return None
    except Exception:
        _DEAD_REF_CACHE.add(cache_key)
        return None

def mongo_to_dict(doc, max_depth=1, current_depth=0, seen=None):
    """
    Chuyển đổi an toàn một MongoEngine Document thành dict sạch chuẩn JSON:
    - Bổ sung `_id` dạng string (chuẩn Mongoose)
    - Tối ưu hóa cực đại: KHÔNG gọi getattr() trên ReferenceField để triệt tiêu N+1 network queries
    - Tận dụng In-Memory Reference Cache với TTL 60s cho các quan hệ liên kết
    - Xử lý triệt để đệ quy vô hạn (Circular References giữa Greenhouse, GreenhouseCage, Bed)
    - Nhận diện và chuyển đổi an toàn đối tượng BSON DBRef sang string ID
    - Tự động lọc bỏ các tham chiếu mồ côi (orphan DBRef) trong danh sách liên kết
    - Định dạng datetime thành chuẩn ISO 8601 UTC
    """
    if doc is None:
        return None

    if seen is None:
        seen = set()

    # Xử lý DBRef từ BSON (tham chiếu mồ côi hoặc thô từ MongoDB)
    if isinstance(doc, DBRef):
        return str(doc.id)

    # Xử lý kiểu nguyên thủy và BSON
    if isinstance(doc, ObjectId):
        return str(doc)

    if isinstance(doc, datetime.datetime):
        if doc.tzinfo is None:
            return doc.isoformat() + "Z"
        return doc.astimezone(datetime.timezone.utc).isoformat().replace("+00:00", "Z")

    if isinstance(doc, datetime.date):
        return doc.isoformat()

    # Xử lý danh sách
    if isinstance(doc, (list, tuple, set)):
        result_list = []
        for item in doc:
            if isinstance(item, DBRef):
                continue
            serialized_item = mongo_to_dict(item, max_depth, current_depth, seen)
            if serialized_item is not None:
                result_list.append(serialized_item)
        return result_list

    if isinstance(doc, dict):
        res = {}
        for k, v in doc.items():
            if k in ('id', '_id'):
                res['_id'] = str(v)
                res['id'] = str(v)
            else:
                res[k] = mongo_to_dict(v, max_depth, current_depth, seen)
        return res

    # Nếu không phải là MongoEngine Document hay EmbeddedDocument
    if not isinstance(doc, (Document, EmbeddedDocument, BaseDocument)):
        return doc

    # Kiểm tra vòng lặp tham chiếu (Circular Reference Check)
    doc_id = str(getattr(doc, 'id', ''))
    doc_key = (doc.__class__.__name__, doc_id) if doc_id else None

    # Nếu đã từng đi qua Document này trong cây hoặc vượt quá giới hạn độ sâu
    if doc_id and (doc_key in seen or current_depth > max_depth):
        return doc_id

    # Đánh dấu đã duyệt qua Document này trên nhánh hiện tại
    new_seen = seen | {doc_key} if doc_key else seen

    data = {}
    if doc_id:
        data['_id'] = doc_id
        data['id'] = doc_id

    doc_class_name = doc.__class__.__name__
    is_notification = (doc_class_name == 'Notification')

    for field_name, field_instance in doc._fields.items():
        if field_name == 'id':
            continue

        raw_val = doc._data.get(field_name)

        # Xử lý ReferenceField một cách an toàn và siêu tốc:
        # Tuyệt đối không gọi getattr(doc, field_name) để tránh MongoEngine lazy-load qua internet
        if isinstance(field_instance, ReferenceField):
            raw_id = raw_val.id if hasattr(raw_val, 'id') else raw_val
            if isinstance(raw_id, DBRef):
                raw_id = raw_id.id
            str_id = str(raw_id) if raw_id else None

            # Đối với Notification hoặc khi đã đạt độ sâu tối đa: chỉ trả về ID dạng chuỗi
            if is_notification or current_depth >= max_depth:
                data[field_name] = str_id
                continue

            # Ở độ sâu gốc (depth=0), tra cứu nhanh từ cache tham chiếu bộ nhớ trong
            target_cls = getattr(field_instance, 'document_type', None)
            if target_cls:
                target_obj = _get_referenced_doc(target_cls, raw_val)
                if target_obj:
                    data[field_name] = mongo_to_dict(target_obj, max_depth, current_depth + 1, new_seen)
                else:
                    data[field_name] = str_id
            else:
                data[field_name] = str_id
            continue

        # Xử lý danh sách tham chiếu (ListField(ReferenceField))
        if isinstance(field_instance, ListField) and isinstance(field_instance.field, ReferenceField):
            raw_list = raw_val or []
            item_list = []
            target_cls = getattr(field_instance.field, 'document_type', None)

            for item in raw_list:
                if isinstance(item, DBRef):
                    continue
                # Nếu là Vegetable hoặc User (Bed.crops hoặc Greenhouse.operator): lấy thông tin chi tiết qua cache
                if target_cls and target_cls.__name__ in ('Vegetable', 'User') and current_depth < max_depth:
                    v_obj = _get_referenced_doc(target_cls, item)
                    if v_obj:
                        item_list.append(mongo_to_dict(v_obj, max_depth, current_depth + 1, new_seen))
                    else:
                        item_id = str(item.id if hasattr(item, 'id') else item)
                        item_list.append(item_id)
                else:
                    item_id = str(item.id if hasattr(item, 'id') else item)
                    item_list.append(item_id)
            data[field_name] = item_list
            continue

        # Trường hợp giá trị nguyên thủy thông thường hoặc EmbeddedDocument
        if isinstance(raw_val, (str, int, float, bool, type(None))):
            data[field_name] = raw_val
        elif isinstance(raw_val, (datetime.datetime, datetime.date, ObjectId, DBRef)):
            data[field_name] = mongo_to_dict(raw_val, max_depth, current_depth + 1, new_seen)
        else:
            try:
                val = getattr(doc, field_name)
                data[field_name] = mongo_to_dict(val, max_depth, current_depth + 1, new_seen)
            except Exception:
                data[field_name] = str(raw_val) if raw_val else None

    # Bổ sung thông tin tiện ích trực tiếp cho BedAllocation (sử dụng cache bộ nhớ, không query DB)
    if doc_class_name == 'BedAllocation':
        try:
            from apps.greenhouses.models import Bed, GreenhouseCage, Greenhouse
            raw_bed = doc._data.get('bed')
            bed_obj = _get_referenced_doc(Bed, raw_bed)
            if bed_obj:
                data['bedId'] = str(bed_obj.id)
                data['bedName'] = getattr(bed_obj, 'name', '')
                data['bedSize'] = getattr(bed_obj, 'size', None)
            else:
                raw_b_id = raw_bed.id if hasattr(raw_bed, 'id') else raw_bed
                data['bedId'] = str(raw_b_id) if raw_b_id else ''

            raw_cage = doc._data.get('cage')
            cage_obj = _get_referenced_doc(GreenhouseCage, raw_cage)
            if cage_obj:
                data['cageId'] = str(cage_obj.id)
                data['cageName'] = getattr(cage_obj, 'name', '')
            else:
                raw_c_id = raw_cage.id if hasattr(raw_cage, 'id') else raw_cage
                data['cageId'] = str(raw_c_id) if raw_c_id else ''

            raw_gh = doc._data.get('greenhouse')
            gh_obj = _get_referenced_doc(Greenhouse, raw_gh)
            if gh_obj:
                data['greenhouseId'] = str(gh_obj.id)
                data['greenhouseName'] = getattr(gh_obj, 'name', '')
            else:
                raw_g_id = raw_gh.id if hasattr(raw_gh, 'id') else raw_gh
                data['greenhouseId'] = str(raw_g_id) if raw_g_id else ''
        except Exception:
            pass

    # Bổ sung thông tin tiện ích cho Product
    if doc_class_name == 'Product':
        try:
            data['availableQuantity'] = getattr(doc, 'availableQuantity', 0.0)
            data['sku'] = getattr(doc, 'sku', None) or f"SKU-{getattr(doc, 'batchCode', '')}"
        except Exception:
            pass

    return data
