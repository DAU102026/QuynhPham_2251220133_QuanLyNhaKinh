import re
import urllib.parse
from bson import ObjectId
from rest_framework.decorators import api_view, permission_classes, authentication_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from common.auth import LenientMongoJWTAuthentication
from common.exceptions import ApiError
from common.serializers import mongo_to_dict
from apps.products.models import Product
from apps.cultivation.models import CropCycle, SeedBatch, CareTask
from apps.ai_assistant.models import PestObservation
from apps.environment.models import SensorReading
from apps.greenhouses.models import Bed

def extract_clean_identifier(raw: str) -> str:
    if not raw:
        return ""
    text = raw.strip()
    try:
        if text.startswith("http://") or text.startswith("https://"):
            parsed = urllib.parse.urlparse(text)
            qs = urllib.parse.parse_qs(parsed.query)
            if "code" in qs:
                return qs["code"][0].strip()
            parts = [p for p in parsed.path.split('/') if p]
            if parts:
                return parts[-1].strip()
        elif "?code=" in text or "&code=" in text:
            match = re.search(r'[?&]code=([^&]+)', text)
            if match:
                return urllib.parse.unquote(match.group(1)).strip()
    except Exception:
        pass
    return text

@api_view(['GET'])
@authentication_classes([LenientMongoJWTAuthentication])
@permission_classes([AllowAny])
def trace_harvest_lot(request, code):
    """Truy xuất nguồn gốc chi tiết trọn gói lô nông sản từ mã QR hoặc mã lô"""
    clean_code = extract_clean_identifier(code)
    if not clean_code:
        raise ApiError(400, "Vui lòng nhập mã lô hoặc mã sản phẩm.")

    product = None
    if ObjectId.is_valid(clean_code):
        product = Product.objects(id=ObjectId(clean_code)).first()

    if not product:
        product = Product.objects(batchCode__iexact=clean_code).first()

    crop_cycle = None
    if product and product.cropCycle:
        crop_cycle = product.cropCycle
    elif not product:
        crop_cycle = CropCycle.objects(cycleCode__iexact=clean_code).first()

    if not product and not crop_cycle:
        raise ApiError(404, f"Không tìm thấy thông tin phả hệ cho mã '{clean_code}'.")

    # Thu thập nhật ký liên quan
    care_tasks = []
    pests = []
    sensor_readings = []

    gh = product.greenhouse if (product and product.greenhouse) else (crop_cycle.greenhouse if crop_cycle else None)
    bed = (product.beds[0] if (product and product.beds and len(product.beds) > 0) else None) or (crop_cycle.bed if crop_cycle else None)
    seed_batch = (product.seedBatch if (product and product.seedBatch) else None) or (crop_cycle.seedBatch if crop_cycle else None)

    if crop_cycle:
        care_tasks = CareTask.objects(cropCycle=crop_cycle).order_by('-performedAt')[:20]
        pests = PestObservation.objects(cropCycle=crop_cycle).order_by('-detectedDate')[:10]
    elif bed:
        care_tasks = CareTask.objects(bed=bed).order_by('-performedAt')[:20]
        pests = PestObservation.objects(bed=bed).order_by('-detectedDate')[:10]

    if gh:
        sensor_readings = SensorReading.objects(greenhouse=gh).order_by('-recordedAt')[:15]

    env_stats = {
        "avgTemperature": 25.0,
        "avgHumidity": 70.0,
        "avgSoilMoisture": 65.0,
        "count": len(sensor_readings)
    }
    if sensor_readings:
        total = len(sensor_readings)
        env_stats["avgTemperature"] = round(sum(s.temperature for s in sensor_readings) / total, 1)
        env_stats["avgHumidity"] = round(sum(s.humidity for s in sensor_readings) / total, 1)
        env_stats["avgSoilMoisture"] = round(sum(s.soilMoisture for s in sensor_readings) / total, 1)

    return Response({
        "success": True,
        "data": {
            "harvestLot": mongo_to_dict(product) if product else None,
            "allHarvestLots": [mongo_to_dict(product)] if product else [],
            "cropCycle": mongo_to_dict(crop_cycle) if crop_cycle else None,
            "seedBatch": mongo_to_dict(seed_batch),
            "farmLocation": {
                "greenhouse": mongo_to_dict(gh),
                "cage": mongo_to_dict(crop_cycle.cage if crop_cycle else None),
                "bed": mongo_to_dict(bed),
            },
            "cropInfo": mongo_to_dict(product.crops if product else (crop_cycle.crop if crop_cycle else None)),
            "careHistory": [mongo_to_dict(t) for t in care_tasks],
            "pestManagement": [mongo_to_dict(p) for p in pests],
            "environmentSummary": env_stats,
            "recentSensorReadings": [mongo_to_dict(s) for s in sensor_readings[:5]],
        }
    })
