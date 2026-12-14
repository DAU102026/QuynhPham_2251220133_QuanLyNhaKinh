import os
import json
import hashlib
import datetime
import logging
import concurrent.futures
from pathlib import Path

logger = logging.getLogger(__name__)
_bc_executor = concurrent.futures.ThreadPoolExecutor(max_workers=2)

# Đường dẫn tuyệt đối tới Backend/ và file ABI của GreenhouseSupplyChain.sol
BASE_DIR = Path(__file__).resolve().parent.parent.parent
ABI_FILE_PATH = BASE_DIR / "contracts" / "GreenhouseSupplyChain.abi.json"

# ABI dự phòng nội bộ khớp 100% với GreenhouseSupplyChain.sol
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

DEFAULT_SEPOLIA_FALLBACK_RPCS = [
    "https://ethereum-sepolia-rpc.publicnode.com",
    "https://1rpc.io/sepolia",
    "https://sepolia.drpc.org",
    "https://rpc.sepolia.org",
]

STATUS_TO_ENUM_INDEX = {
    "processing": 0,
    "harvested": 0,
    "packaged": 1,
    "shipping": 2,
    "shipped": 2,
    "delivered": 3,
}


def _normalize_rpc_url(url: str) -> str:
    """Chuyển đổi WebSocket RPC (wss/ws) sang HTTP(S) nếu cần."""
    clean = (url or "").strip()
    if clean.startswith(("ws://", "wss://")):
        clean = clean.replace("wss://", "https://").replace("ws://", "http://").replace("/ws/v3/", "/v3/")
    return clean


def _get_rpc_candidates() -> list[str]:
    """Lấy danh sách RPC URLs theo thứ tự ưu tiên: Env chính -> Env dự phòng -> Public Sepolia RPCs."""
    candidates = []
    for key in ("SEPOLIA_RPC_URL", "WEB3_PROVIDER_URI", "INFURA_URL"):
        val = _normalize_rpc_url(os.getenv(key, ""))
        if val and val not in candidates:
            candidates.append(val)

    extra = os.getenv("SEPOLIA_RPC_FALLBACK_URLS", "")
    for item in extra.split(","):
        val = _normalize_rpc_url(item)
        if val and val not in candidates:
            candidates.append(val)

    for pub_url in DEFAULT_SEPOLIA_FALLBACK_RPCS:
        if pub_url not in candidates:
            candidates.append(pub_url)

    return candidates


def _get_rpc_url() -> str:
    candidates = _get_rpc_candidates()
    return candidates[0] if candidates else ""


def _get_private_key() -> str:
    return (os.getenv("SEPOLIA_PRIVATE_KEY") or os.getenv("PRIVATE_KEY") or "").strip()


def _load_contract_abi() -> list:
    """Nạp ABI từ đường dẫn tuyệt đối dựa trên BASE_DIR, fallback về ABI nội bộ nếu thiếu file."""
    try:
        if ABI_FILE_PATH.is_file():
            with open(ABI_FILE_PATH, "r", encoding="utf-8") as f:
                return json.load(f)
    except Exception as e:
        logger.warning(f"[BlockchainService] Không thể đọc ABI tại {ABI_FILE_PATH}: {e}")
    return GREENHOUSE_SUPPLY_CHAIN_ABI


def _get_web3_client(timeout: int = 8):
    """Khởi tạo kết nối Web3 tới Sepolia với cơ chế tự động fallback qua các RPC khả dụng."""
    from web3 import Web3

    errors = []
    for rpc_url in _get_rpc_candidates():
        try:
            w3 = Web3(Web3.HTTPProvider(rpc_url, request_kwargs={"timeout": timeout}))
            if w3.is_connected():
                return w3, rpc_url
            errors.append(f"{rpc_url}: is_connected() == False")
        except Exception as e:
            errors.append(f"{rpc_url}: {e}")
            logger.warning(f"[BlockchainService] RPC {rpc_url} thất bại: {e}")

    raise ConnectionError("Không thể kết nối tới bất kỳ Sepolia RPC nào. Chi tiết: " + " | ".join(errors))


def _get_contract(w3, contract_address: str):
    """Chuẩn hóa checksum address và khởi tạo instance Smart Contract."""
    from web3 import Web3

    if not contract_address or not contract_address.strip():
        raise ValueError("Chưa cấu hình CONTRACT_ADDRESS.")
    checksum_addr = Web3.to_checksum_address(contract_address.strip())
    abi = _load_contract_abi()
    return w3.eth.contract(address=checksum_addr, abi=abi), checksum_addr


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
        contract_address = os.getenv("CONTRACT_ADDRESS", "").strip()
        private_key = _get_private_key()

        if not (contract_address and private_key):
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
            w3, used_rpc = _get_web3_client(timeout=15)
            contract, checksum_addr = _get_contract(w3, contract_address)
            account = w3.eth.account.from_key(private_key)

            clean_hex = data_hash[2:] if data_hash.startswith("0x") else data_hash
            data_hash_bytes32 = bytes.fromhex(clean_hex.ljust(64, "0")[:64])

            nonce = w3.eth.get_transaction_count(account.address)
            fn = contract.functions.registerBatch(
                str(batch_code or ""),
                data_hash_bytes32
            )
            est_gas = fn.estimate_gas({"from": account.address})
            tx = fn.build_transaction({
                "from": account.address,
                "nonce": nonce,
                "chainId": w3.eth.chain_id,
                "gas": max(450000, int(est_gas * 1.25)),
                "gasPrice": w3.eth.gas_price,
            })

            signed_tx = w3.eth.account.sign_transaction(tx, private_key=private_key)
            tx_hash_bytes = w3.eth.send_raw_transaction(signed_tx.raw_transaction)
            tx_hash_hex = w3.to_hex(tx_hash_bytes)

            _bc_executor.submit(
                BlockchainService._async_wait_receipt_and_update,
                str(batch_code or ""),
                tx_hash_hex,
                used_rpc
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
    def _async_wait_receipt_and_update(batch_code: str, tx_hash_hex: str, rpc_url: str):
        """Tiến trình nền lắng nghe transaction receipt và cập nhật trạng thái vào MongoDB."""
        try:
            from web3 import Web3
            from apps.products.models import Product
            from common.realtime import broadcast
            from common.serializers import mongo_to_dict

            w3 = Web3(Web3.HTTPProvider(rpc_url, request_kwargs={"timeout": 20}))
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

        if not tx_hash:
            return {"txStatus": bc.get("txStatus", "UNCOMMITTED"), "isVerified": False, "blockNumber": None}

        try:
            w3, _ = _get_web3_client(timeout=10)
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
        contract_address = os.getenv("CONTRACT_ADDRESS", "").strip()
        private_key = _get_private_key()
        status_idx = STATUS_TO_ENUM_INDEX.get(str(new_status or "").lower(), 0)

        if not (contract_address and private_key):
            return {"updated": False, "txStatus": "UNCOMMITTED", "reason": "Chưa cấu hình CONTRACT_ADDRESS/PRIVATE_KEY"}

        try:
            w3, _ = _get_web3_client(timeout=15)
            contract, _ = _get_contract(w3, contract_address)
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
        Đối soát tính toàn vẹn dữ liệu theo SRS:
        - Tính lại SHA-256 Canonical JSON 10 trường từ dữ liệu hiện tại
        - Kết nối Sepolia RPC (có fallback) và gọi verifyBatch(batchCode, currentHash) trên Smart Contract
        - Phân tách rõ 4 trạng thái:
          + valid (VERIFIED): isValid=True, currentHash == onChainHash
          + invalid (TAMPERED): lô có trên chain nhưng currentHash != onChainHash
          + not_registered (NOT_REGISTERED): lô chưa từng gọi registerBatch lên Sepolia
          + verification_unavailable (UNAVAILABLE): lỗi kết nối RPC hoặc thiếu CONTRACT_ADDRESS khi lô đã có txHash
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

        contract_address = (blockchain_info.get("contractAddress") or os.getenv("CONTRACT_ADDRESS") or "").strip()
        tx_hash = blockchain_info.get("txHash")
        tx_status = blockchain_info.get("txStatus") or ("CONFIRMED" if blockchain_info.get("isVerified") and tx_hash else "UNCOMMITTED")
        now_iso = datetime.datetime.now(datetime.timezone.utc).isoformat()

        # Trường hợp lô chưa từng gửi giao dịch on-chain (off-chain / UNCOMMITTED) và chưa cấu hình Contract để quét bù
        if not contract_address and not tx_hash:
            return {
                "isValid": False,
                "status": "not_registered",
                "verificationStatus": "NOT_REGISTERED",
                "currentHash": current_hash,
                "storedHash": stored_hash,
                "onChainHash": None,
                "txHash": None,
                "txStatus": tx_status,
                "blockNumber": None,
                "network": blockchain_info.get("network", "Sepolia Testnet"),
                "verifiedAt": now_iso,
            }

        # Nếu có CONTRACT_ADDRESS: kết nối Sepolia RPC (với fallback) để gọi verifyBatch on-chain thật
        if contract_address and batch_code:
            try:
                w3, used_rpc = _get_web3_client(timeout=8)
                contract, _ = _get_contract(w3, contract_address)
                clean_hex = current_hash[2:] if current_hash.startswith("0x") else current_hash
                hash_b32 = bytes.fromhex(clean_hex.ljust(64, "0")[:64])

                on_chain_valid, rec_ts, rec_block = contract.functions.verifyBatch(str(batch_code), hash_b32).call()
                if rec_ts == 0 and rec_block == 0:
                    return {
                        "isValid": False,
                        "status": "not_registered",
                        "verificationStatus": "NOT_REGISTERED",
                        "currentHash": current_hash,
                        "storedHash": stored_hash,
                        "onChainHash": None,
                        "txHash": tx_hash,
                        "txStatus": tx_status,
                        "blockNumber": None,
                        "network": "Sepolia Testnet",
                        "rpcUsed": used_rpc,
                        "verifiedAt": now_iso,
                    }
                return {
                    "isValid": bool(on_chain_valid),
                    "status": "valid" if on_chain_valid else "invalid",
                    "verificationStatus": "VERIFIED" if on_chain_valid else "TAMPERED",
                    "currentHash": current_hash,
                    "storedHash": stored_hash,
                    "onChainHash": current_hash if on_chain_valid else stored_hash,
                    "txHash": tx_hash,
                    "txStatus": "CONFIRMED",
                    "blockNumber": rec_block,
                    "network": "Sepolia Testnet",
                    "rpcUsed": used_rpc,
                    "verifiedAt": now_iso,
                }
            except Exception as e:
                logger.warning(f"[BlockchainService] verifyBatch RPC/Contract error for {batch_code}: {e}")
                return {
                    "isValid": False,
                    "status": "verification_unavailable",
                    "verificationStatus": "UNAVAILABLE",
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

        # Có txHash nhưng thiếu CONTRACT_ADDRESS để đọc trực tiếp on-chain
        return {
            "isValid": False,
            "status": "verification_unavailable",
            "verificationStatus": "UNAVAILABLE",
            "currentHash": current_hash,
            "storedHash": stored_hash,
            "onChainHash": None,
            "txHash": tx_hash,
            "txStatus": tx_status,
            "blockNumber": blockchain_info.get("blockNumber"),
            "network": blockchain_info.get("network", "Sepolia Testnet"),
            "error": "Chưa cấu hình CONTRACT_ADDRESS để đối soát trực tiếp trên Sepolia.",
            "verifiedAt": now_iso,
        }
