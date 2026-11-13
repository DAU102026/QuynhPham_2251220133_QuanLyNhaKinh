import os
import json
import hashlib
import datetime
import logging
import concurrent.futures

logger = logging.getLogger(__name__)
_bc_executor = concurrent.futures.ThreadPoolExecutor(max_workers=2)

# ABI chuẩn hóa theo GreenhouseSupplyChain.sol (3 hàm: registerBatch, updateBatchStatus, verifyBatch)
GREENHOUSE_SUPPLY_CHAIN_ABI = [
    {
        "inputs": [
            {"internalType": "string", "name": "_batchCode", "type": "string"},
            {"internalType": "bytes32", "name": "_dataHash", "type": "bytes32"}
        ],
        "name": "registerBatch",
        "outputs": [],
        "stateMutability": "nonpayable",
        "type": "function"
    },
    {
        "inputs": [
            {"internalType": "string", "name": "_batchCode", "type": "string"},
            {"internalType": "uint8", "name": "_newStatus", "type": "uint8"}
        ],
        "name": "updateBatchStatus",
        "outputs": [],
        "stateMutability": "nonpayable",
        "type": "function"
    },
    {
        "inputs": [
            {"internalType": "string", "name": "_batchCode", "type": "string"},
            {"internalType": "bytes32", "name": "_currentHash", "type": "bytes32"}
        ],
        "name": "verifyBatch",
        "outputs": [
            {"internalType": "bool", "name": "isValid", "type": "bool"},
            {"internalType": "uint256", "name": "timestamp", "type": "uint256"},
            {"internalType": "uint256", "name": "blockNumber", "type": "uint256"}
        ],
        "stateMutability": "view",
        "type": "function"
    }
]

STATUS_TO_ENUM_INDEX = {
    "processing": 0,
    "harvested": 0,
    "packaged": 1,
    "shipping": 2,
    "shipped": 2,
    "delivered": 3,
}


def _get_rpc_url() -> str:
    url = (os.getenv("SEPOLIA_RPC_URL") or os.getenv("INFURA_URL") or "").strip()
    if url.startswith(("ws://", "wss://")):
        url = url.replace("wss://", "https://").replace("ws://", "http://").replace("/ws/v3/", "/v3/")
    return url


def _get_private_key() -> str:
    return (os.getenv("SEPOLIA_PRIVATE_KEY") or os.getenv("PRIVATE_KEY") or "").strip()


class BlockchainService:
    @staticmethod
    def compute_monitoring_fingerprint(crop_cycle=None, beds=None, greenhouse=None) -> str:
        """Tính SHA-256 tóm tắt nhật ký chăm sóc/môi trường thực tế; mặc định 'not_available' nếu chưa có log."""
        try:
            from apps.cultivation.models import CareTask
            from apps.environment.models import SensorReading

            care_items = []
            if crop_cycle:
                for t in CareTask.objects(cropCycle=crop_cycle).order_by("performedAt")[:50]:
                    care_items.append({
                        "id": str(t.id),
                        "type": getattr(t, "type", ""),
                        "performedAt": t.performedAt.isoformat() if getattr(t, "performedAt", None) else "",
                    })
            elif beds:
                for t in CareTask.objects(bed__in=beds).order_by("performedAt")[:50]:
                    care_items.append({
                        "id": str(t.id),
                        "type": getattr(t, "type", ""),
                        "performedAt": t.performedAt.isoformat() if getattr(t, "performedAt", None) else "",
                    })

            sensor_items = []
            if greenhouse:
                for s in SensorReading.objects(greenhouse=greenhouse).order_by("-recordedAt")[:20]:
                    sensor_items.append({
                        "id": str(s.id),
                        "temp": getattr(s, "temperature", None),
                        "humidity": getattr(s, "humidity", None),
                    })

            if not care_items and not sensor_items:
                return "not_available"

            raw = json.dumps(
                {"care": care_items, "sensors": sensor_items},
                sort_keys=True,
                separators=(",", ":")
            )
            return hashlib.sha256(raw.encode("utf-8")).hexdigest()
        except Exception as e:
            logger.warning(f"[BlockchainService] Không thể tính monitoringFingerprint: {e}")
            return "not_available"

    @staticmethod
    def calculate_data_hash(payload: dict) -> str:
        """
        Tạo chuỗi Hash SHA-256 bất biến từ đúng 10 trường Canonical JSON (sort_keys=True).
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
            qty_val = round(float(payload.get("totalQuantity", 0) or 0), 2)
        except (ValueError, TypeError):
            qty_val = 0.0

        fingerprint = payload.get("monitoringFingerprint") or payload.get("monitoringLogsDigest") or "not_available"

        normalized_data = {
            "batchCode": str(payload.get("batchCode", "") or "").strip(),
            "cropName": str(payload.get("cropName", "") or "").strip(),
            "categoryName": str(payload.get("categoryName", "") or "").strip(),
            "greenhouseName": str(payload.get("greenhouseName", "") or "").strip(),
            "seedOrigin": str(payload.get("seedOrigin", "") or "").strip(),
            "harvestDate": harvest_date_str,
            "qualityStatus": str(payload.get("qualityStatus", "good") or "good").strip().lower(),
            "totalQuantity": qty_val,
            "unit": str(payload.get("unit", "kg") or "kg").strip().lower(),
            "monitoringFingerprint": str(fingerprint),
        }

        serialized = json.dumps(normalized_data, sort_keys=True, separators=(',', ':'), ensure_ascii=False)
        digest = hashlib.sha256(serialized.encode('utf-8')).hexdigest()
        return f"0x{digest}"

    @staticmethod
    def record_batch_on_chain(
        batch_code: str,
        data_hash: str,
        product_id: str = "",
        crop_name: str = "",
        greenhouse_name: str = "",
        harvest_date=None
    ) -> dict:
        """
        Ghi nhận mã băm lô nông sản lên mạng Ethereum Sepolia thông qua Web3.py.
        Không bao giờ giả lập isVerified=True khi chưa có tx CONFIRMED trên chuỗi.
        """
        now_utc = datetime.datetime.now(datetime.timezone.utc)
        infura_url = _get_rpc_url()
        contract_address = os.getenv("CONTRACT_ADDRESS", "").strip()
        private_key = _get_private_key()

        if not (infura_url and contract_address and private_key):
            return {
                "dataHash": data_hash,
                "txHash": None,
                "txStatus": "UNCOMMITTED",
                "contractAddress": contract_address or None,
                "network": "Sepolia Testnet (Chưa cấu hình CONTRACT_ADDRESS/PRIVATE_KEY)",
                "blockNumber": None,
                "status": "UNCOMMITTED",
                "recordedAt": now_utc,
                "isVerified": False
            }

        try:
            from web3 import Web3
            w3 = Web3(Web3.HTTPProvider(infura_url, request_kwargs={"timeout": 15}))
            if not w3.is_connected():
                raise ConnectionError("Không thể kết nối tới node Sepolia RPC.")

            checksum_addr = Web3.to_checksum_address(contract_address)
            contract = w3.eth.contract(address=checksum_addr, abi=GREENHOUSE_SUPPLY_CHAIN_ABI)
            account = w3.eth.account.from_key(private_key)

            clean_hex = data_hash[2:] if data_hash.startswith("0x") else data_hash
            data_hash_bytes32 = bytes.fromhex(clean_hex.ljust(64, "0")[:64])

            nonce = w3.eth.get_transaction_count(account.address)
            tx = contract.functions.registerBatch(
                str(batch_code or ""),
                data_hash_bytes32
            ).build_transaction({
                "from": account.address,
                "nonce": nonce,
                "chainId": w3.eth.chain_id,
                "gas": 300000,
                "gasPrice": w3.eth.gas_price,
            })

            signed_tx = w3.eth.account.sign_transaction(tx, private_key=private_key)
            tx_hash_bytes = w3.eth.send_raw_transaction(signed_tx.raw_transaction)
            tx_hash_hex = w3.to_hex(tx_hash_bytes)

            # Bất đồng bộ Blockchain: Gửi giao dịch và trả PENDING ngay lập tức,
            # tiến trình ngầm sẽ theo dõi receipt để tránh làm nghẽn người dùng.
            _bc_executor.submit(
                BlockchainService._async_wait_receipt_and_update,
                str(batch_code or ""),
                tx_hash_hex,
                infura_url
            )

            return {
                "dataHash": data_hash,
                "txHash": tx_hash_hex,
                "txStatus": "PENDING",
                "contractAddress": checksum_addr,
                "network": "Sepolia Testnet",
                "blockNumber": None,
                "status": "PENDING",
                "recordedAt": now_utc,
                "isVerified": False
            }
        except Exception as e:
            logger.error(f"[BlockchainService] Lỗi ghi giao dịch Sepolia: {e}")
            return {
                "dataHash": data_hash,
                "txHash": None,
                "txStatus": "FAILED",
                "contractAddress": contract_address or None,
                "network": "Sepolia Testnet",
                "blockNumber": None,
                "status": "FAILED",
                "error": str(e),
                "recordedAt": now_utc,
                "isVerified": False
            }

    @staticmethod
    def _async_wait_receipt_and_update(batch_code: str, tx_hash_hex: str, infura_url: str):
        """Tiến trình nền lắng nghe transaction receipt và cập nhật trạng thái vào MongoDB."""
        try:
            from web3 import Web3
            from apps.products.models import Product
            from common.realtime import broadcast
            from common.serializers import mongo_to_dict

            w3 = Web3(Web3.HTTPProvider(infura_url, request_kwargs={"timeout": 20}))
            receipt = w3.eth.wait_for_transaction_receipt(tx_hash_hex, timeout=90)
            tx_status = "CONFIRMED" if receipt.status == 1 else "FAILED"
            block_num = receipt.blockNumber

            prod = Product.objects(batchCode=batch_code).first()
            if prod and prod.blockchain:
                prod.blockchain["txStatus"] = tx_status
                prod.blockchain["blockNumber"] = block_num
                prod.blockchain["status"] = tx_status
                prod.blockchain["isVerified"] = (tx_status == "CONFIRMED")
                prod.save()
                broadcast("product_updated", mongo_to_dict(prod))
                logger.info(f"[Async Blockchain] Lô {batch_code} đã được xác thực on-chain tại block {block_num}: {tx_status}")
        except Exception as e:
            logger.warning(f"[Async Blockchain] Lỗi theo dõi receipt ngầm cho lô {batch_code}: {e}")

    @staticmethod
    def reconcile_transaction(product_dict: dict) -> dict:
        """Đối soát trạng thái receipt của txHash đang PENDING trên Sepolia."""
        bc = product_dict.get("blockchain") or {}
        tx_hash = bc.get("txHash")
        infura_url = _get_rpc_url()

        if not tx_hash:
            return {"txStatus": bc.get("txStatus", "UNCOMMITTED"), "isVerified": False, "blockNumber": None}
        if not infura_url:
            return {"txStatus": bc.get("txStatus", "PENDING"), "isVerified": False, "blockNumber": bc.get("blockNumber"), "error": "RPC không khả dụng"}

        try:
            from web3 import Web3
            w3 = Web3(Web3.HTTPProvider(infura_url, request_kwargs={"timeout": 15}))
            if not w3.is_connected():
                return {"txStatus": bc.get("txStatus", "PENDING"), "isVerified": False, "error": "Không thể kết nối Sepolia RPC"}
            receipt = w3.eth.get_transaction_receipt(tx_hash)
            if receipt is None:
                return {"txStatus": "PENDING", "isVerified": False, "blockNumber": None}
            tx_status = "CONFIRMED" if receipt.status == 1 else "FAILED"
            return {
                "txStatus": tx_status,
                "isVerified": tx_status == "CONFIRMED",
                "blockNumber": receipt.blockNumber,
            }
        except Exception as e:
            logger.warning(f"[BlockchainService] reconcile_transaction error: {e}")
            return {"txStatus": bc.get("txStatus", "PENDING"), "isVerified": False, "error": str(e)}

    @staticmethod
    def update_batch_status_on_chain(batch_code: str, new_status: str) -> dict:
        """Cập nhật trạng thái chuỗi cung ứng trên Smart Contract (không thay đổi dataHash)."""
        infura_url = _get_rpc_url()
        contract_address = os.getenv("CONTRACT_ADDRESS", "").strip()
        private_key = _get_private_key()
        status_idx = STATUS_TO_ENUM_INDEX.get(str(new_status or "").lower(), 0)

        if not (infura_url and contract_address and private_key):
            return {"updated": False, "txStatus": "UNCOMMITTED", "reason": "Chưa cấu hình Sepolia RPC/Contract/Key"}

        try:
            from web3 import Web3
            w3 = Web3(Web3.HTTPProvider(infura_url, request_kwargs={"timeout": 15}))
            if not w3.is_connected():
                raise ConnectionError("Không thể kết nối Sepolia RPC.")
            checksum_addr = Web3.to_checksum_address(contract_address)
            contract = w3.eth.contract(address=checksum_addr, abi=GREENHOUSE_SUPPLY_CHAIN_ABI)
            account = w3.eth.account.from_key(private_key)
            nonce = w3.eth.get_transaction_count(account.address)
            tx = contract.functions.updateBatchStatus(str(batch_code), status_idx).build_transaction({
                "from": account.address,
                "nonce": nonce,
                "chainId": w3.eth.chain_id,
                "gas": 180000,
                "gasPrice": w3.eth.gas_price,
            })
            signed_tx = w3.eth.account.sign_transaction(tx, private_key=private_key)
            tx_hash_bytes = w3.eth.send_raw_transaction(signed_tx.raw_transaction)
            tx_hash_hex = w3.to_hex(tx_hash_bytes)
            try:
                receipt = w3.eth.wait_for_transaction_receipt(tx_hash_bytes, timeout=20)
                tx_status = "CONFIRMED" if receipt.status == 1 else "FAILED"
                return {"updated": receipt.status == 1, "txHash": tx_hash_hex, "txStatus": tx_status, "blockNumber": receipt.blockNumber}
            except Exception:
                return {"updated": False, "txHash": tx_hash_hex, "txStatus": "PENDING", "blockNumber": None}
        except Exception as e:
            logger.error(f"[BlockchainService] update_batch_status_on_chain error: {e}")
            return {"updated": False, "txStatus": "FAILED", "error": str(e)}

    @staticmethod
    def verify_integrity(product_dict: dict) -> dict:
        """
        Đối soát tính toàn vẹn dữ liệu:
        - Tính lại SHA-256 Canonical JSON 10 trường từ dữ liệu hiện tại
        - Gọi verifyBatch trên Smart Contract Sepolia khi có cấu hình RPC/Contract
        - Trả rõ 4 trạng thái: valid | invalid | not_registered | verification_unavailable
        """
        crops_val = product_dict.get("crops")
        crop_name = crops_val.get("name", "") if isinstance(crops_val, dict) else (getattr(crops_val, "name", "") or product_dict.get("cropName", ""))

        cat_val = product_dict.get("category")
        cat_name = cat_val.get("name", "") if isinstance(cat_val, dict) else (getattr(cat_val, "name", "") or product_dict.get("categoryName", ""))

        gh_val = product_dict.get("greenhouse")
        gh_name = gh_val.get("name", "") if isinstance(gh_val, dict) else (getattr(gh_val, "name", "") or product_dict.get("greenhouseName", ""))

        blockchain_info = product_dict.get("blockchain") or {}
        stored_hash = blockchain_info.get("dataHash")
        fingerprint = blockchain_info.get("monitoringFingerprint") or "not_available"
        batch_code = product_dict.get("batchCode") or ""

        current_hash = BlockchainService.calculate_data_hash({
            "batchCode": batch_code,
            "cropName": crop_name,
            "categoryName": cat_name,
            "greenhouseName": gh_name,
            "seedOrigin": product_dict.get("seedOrigin"),
            "harvestDate": product_dict.get("harvestDate"),
            "qualityStatus": product_dict.get("qualityStatus"),
            "totalQuantity": product_dict.get("totalQuantity"),
            "unit": product_dict.get("unit"),
            "monitoringFingerprint": fingerprint,
        })

        infura_url = _get_rpc_url()
        contract_address = (blockchain_info.get("contractAddress") or os.getenv("CONTRACT_ADDRESS") or "").strip()
        tx_hash = blockchain_info.get("txHash")
        tx_status = blockchain_info.get("txStatus") or ("CONFIRMED" if blockchain_info.get("isVerified") and tx_hash else "UNCOMMITTED")
        now_iso = datetime.datetime.now(datetime.timezone.utc).isoformat()

        # Nếu có cấu hình RPC + Contract: gọi verifyBatch on-chain thật
        if infura_url and contract_address and batch_code:
            try:
                from web3 import Web3
                w3 = Web3(Web3.HTTPProvider(infura_url, request_kwargs={"timeout": 10}))
                if not w3.is_connected():
                    raise ConnectionError("Sepolia RPC không kết nối được.")
                checksum_addr = Web3.to_checksum_address(contract_address)
                contract = w3.eth.contract(address=checksum_addr, abi=GREENHOUSE_SUPPLY_CHAIN_ABI)
                clean_hex = current_hash[2:] if current_hash.startswith("0x") else current_hash
                hash_b32 = bytes.fromhex(clean_hex.ljust(64, "0")[:64])

                on_chain_valid, rec_ts, rec_block = contract.functions.verifyBatch(str(batch_code), hash_b32).call()
                if rec_ts == 0 and rec_block == 0:
                    return {
                        "isValid": False,
                        "status": "not_registered",
                        "currentHash": current_hash,
                        "storedHash": stored_hash,
                        "onChainHash": None,
                        "txHash": tx_hash,
                        "txStatus": tx_status,
                        "blockNumber": None,
                        "network": "Sepolia Testnet",
                        "verifiedAt": now_iso,
                    }
                return {
                    "isValid": bool(on_chain_valid),
                    "status": "valid" if on_chain_valid else "invalid",
                    "currentHash": current_hash,
                    "storedHash": stored_hash,
                    "onChainHash": stored_hash if on_chain_valid else None,
                    "txHash": tx_hash,
                    "txStatus": "CONFIRMED",
                    "blockNumber": rec_block,
                    "network": "Sepolia Testnet",
                    "verifiedAt": now_iso,
                }
            except Exception as e:
                logger.warning(f"[BlockchainService] verifyBatch RPC error: {e}")
                return {
                    "isValid": False,
                    "status": "verification_unavailable",
                    "currentHash": current_hash,
                    "storedHash": stored_hash,
                    "onChainHash": None,
                    "txHash": tx_hash,
                    "txStatus": tx_status,
                    "blockNumber": blockchain_info.get("blockNumber"),
                    "network": blockchain_info.get("network", "Sepolia Testnet"),
                    "error": str(e),
                    "verifiedAt": now_iso,
                }

        # Chưa cấu hình CONTRACT_ADDRESS / chưa có giao dịch on-chain
        if not tx_hash:
            status_str = "not_registered" if stored_hash else "verification_unavailable"
            return {
                "isValid": False,
                "status": status_str,
                "currentHash": current_hash,
                "storedHash": stored_hash,
                "onChainHash": None,
                "txHash": None,
                "txStatus": tx_status,
                "blockNumber": None,
                "network": blockchain_info.get("network", "Sepolia Testnet"),
                "verifiedAt": now_iso,
            }

        # Có txHash nhưng không có RPC hoặc CONTRACT_ADDRESS để đọc trực tiếp on-chain
        return {
            "isValid": False,
            "status": "verification_unavailable",
            "currentHash": current_hash,
            "storedHash": stored_hash,
            "onChainHash": None,
            "txHash": tx_hash,
            "txStatus": tx_status,
            "blockNumber": blockchain_info.get("blockNumber"),
            "network": blockchain_info.get("network", "Sepolia Testnet"),
            "verifiedAt": now_iso,
        }
