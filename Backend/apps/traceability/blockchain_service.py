import json
import hashlib
import datetime
import logging

logger = logging.getLogger(__name__)

class BlockchainService:
    @staticmethod
    def calculate_data_hash(payload: dict) -> str:
        """
        Tạo chuỗi Hash SHA-256 bất biến từ dữ liệu phả hệ của lô nông sản
        Khớp hoàn toàn thuật toán calculateDataHash trong blockchainService.js của Node
        """
        harvest_date = payload.get("harvestDate")
        if isinstance(harvest_date, (datetime.datetime, datetime.date)):
            if isinstance(harvest_date, datetime.datetime):
                if harvest_date.tzinfo is None:
                    harvest_date_str = harvest_date.isoformat() + "Z"
                else:
                    harvest_date_str = harvest_date.astimezone(datetime.timezone.utc).isoformat().replace("+00:00", "Z")
            else:
                harvest_date_str = harvest_date.isoformat()
        elif isinstance(harvest_date, str) and harvest_date:
            harvest_date_str = harvest_date if harvest_date.endswith("Z") else (harvest_date + "Z" if "T" in harvest_date else harvest_date)
        else:
            harvest_date_str = str(harvest_date or "")

        try:
            qty_val = float(payload.get("totalQuantity", 0))
        except (ValueError, TypeError):
            qty_val = 0

        normalized_data = {
            "productId": str(payload.get("productId", "")),
            "batchCode": str(payload.get("batchCode", "")),
            "cropName": str(payload.get("cropName", "")),
            "categoryName": str(payload.get("categoryName", "")),
            "greenhouseName": str(payload.get("greenhouseName", "")),
            "seedOrigin": str(payload.get("seedOrigin", "")),
            "harvestDate": harvest_date_str,
            "qualityStatus": str(payload.get("qualityStatus", "good")),
            "totalQuantity": qty_val,
            "unit": str(payload.get("unit", "kg")),
            "monitoringFingerprint": str(payload.get("monitoringLogsDigest", "clean_organic"))
        }

        serialized = json.dumps(normalized_data, separators=(',', ':'))
        digest = hashlib.sha256(serialized.encode('utf-8')).hexdigest()
        return f"0x{digest}"

    @staticmethod
    def verify_integrity(product_dict: dict) -> dict:
        """
        Kiểm tra đối soát hash hiện tại của sản phẩm với dataHash đã lưu trữ trên sổ cái Blockchain
        """
        crops_val = product_dict.get("crops")
        crop_name = ""
        if isinstance(crops_val, dict):
            crop_name = crops_val.get("name", "")
        elif hasattr(crops_val, "name"):
            crop_name = getattr(crops_val, "name", "")
        elif product_dict.get("cropName"):
            crop_name = product_dict.get("cropName")

        cat_val = product_dict.get("category")
        cat_name = ""
        if isinstance(cat_val, dict):
            cat_name = cat_val.get("name", "")
        elif hasattr(cat_val, "name"):
            cat_name = getattr(cat_val, "name", "")
        elif product_dict.get("categoryName"):
            cat_name = product_dict.get("categoryName")

        gh_val = product_dict.get("greenhouse")
        gh_name = ""
        if isinstance(gh_val, dict):
            gh_name = gh_val.get("name", "")
        elif hasattr(gh_val, "name"):
            gh_name = getattr(gh_val, "name", "")
        elif product_dict.get("greenhouseName"):
            gh_name = product_dict.get("greenhouseName")

        prod_id = str(product_dict.get("_id") or product_dict.get("id") or "")
        current_hash = BlockchainService.calculate_data_hash({
            "productId": prod_id,
            "batchCode": product_dict.get("batchCode"),
            "cropName": crop_name,
            "categoryName": cat_name,
            "greenhouseName": gh_name,
            "seedOrigin": product_dict.get("seedOrigin"),
            "harvestDate": product_dict.get("harvestDate"),
            "qualityStatus": product_dict.get("qualityStatus"),
            "totalQuantity": product_dict.get("totalQuantity"),
            "unit": product_dict.get("unit"),
        })

        blockchain_info = product_dict.get("blockchain") or {}
        stored_hash = blockchain_info.get("dataHash")

        is_valid = bool(stored_hash and current_hash.lower() == stored_hash.lower())

        # Tương thích ngược với các lô tạo từ Node.js (dùng productId: 'PENDING_CREATION')
        if not is_valid and stored_hash:
            legacy_hash = BlockchainService.calculate_data_hash({
                "productId": "PENDING_CREATION",
                "batchCode": product_dict.get("batchCode"),
                "cropName": crop_name or "Rau sạch",
                "categoryName": cat_name or "Nông sản",
                "greenhouseName": gh_name or "Nhà kính công nghệ cao",
                "seedOrigin": product_dict.get("seedOrigin"),
                "harvestDate": product_dict.get("harvestDate"),
                "qualityStatus": product_dict.get("qualityStatus"),
                "totalQuantity": product_dict.get("totalQuantity"),
                "unit": product_dict.get("unit"),
                "monitoringLogsDigest": "no_bed_logs"
            })
            if legacy_hash.lower() == stored_hash.lower():
                is_valid = True
                current_hash = legacy_hash

        return {
            "isValid": is_valid,
            "currentHash": current_hash,
            "storedHash": stored_hash,
            "txHash": blockchain_info.get("txHash"),
            "network": blockchain_info.get("network", "Sepolia Testnet / Provenance Ledger"),
            "verifiedAt": datetime.datetime.now(datetime.timezone.utc).isoformat()
        }
