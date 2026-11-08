"""
YOLO Dataset Training Manager
Handles background subprocess training, streaming unzip, pre-flight validation,
single-job locking, CPU throttling, auto-export to ONNX, and hot-reloading.
"""

import os
import re
import sys
import time
import yaml
import shutil
import zipfile
import logging
import threading
import subprocess
from datetime import datetime
from typing import Dict, Any, Optional

logger = logging.getLogger(__name__)

# Global Training State
_training_lock = threading.Lock()
_current_job: Optional[Dict[str, Any]] = None
_training_process: Optional[subprocess.Popen] = None


def get_base_dir() -> str:
    """Returns absolute path to Backend_GreenHouse_Django"""
    return os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def validate_dataset_zip(zip_path: str, staging_dir: Optional[str] = None) -> Dict[str, Any]:
    """
    Pre-flight validation for uploaded dataset zip:
    1. Checks zip integrity without exploding RAM (streaming)
    2. Validates presence and structure of data.yaml
    3. Counts number of images and labels
    4. Checks available disk space
    """
    if not os.path.exists(zip_path):
        return {"valid": False, "error": f"Không tìm thấy file zip: {zip_path}"}

    # 1. Check file size (Max 350MB)
    size_mb = os.path.getsize(zip_path) / (1024 * 1024)
    if size_mb > 350:
        return {"valid": False, "error": f"Dung lượng file zip ({size_mb:.1f}MB) vượt quá giới hạn an toàn 350MB."}

    # 2. Check free disk space (At least 1.5GB)
    free_bytes = shutil.disk_usage(os.path.dirname(zip_path)).free
    if free_bytes < 1.5 * 1024 * 1024 * 1024:
        return {"valid": False, "error": "Ổ cứng máy chủ còn dưới 1.5GB trống, không đủ an toàn để giải nén."}

    base_dir = get_base_dir()
    extract_to = staging_dir or os.path.join(base_dir, "tmp", "datasets", f"staging_{int(time.time())}")
    os.makedirs(extract_to, exist_ok=True)

    try:
        # 3. Streamed Unzip
        with zipfile.ZipFile(zip_path, 'r') as zip_ref:
            # Check for zip bomb (Max uncompressed size 1.5GB)
            total_uncompressed = sum(info.file_size for info in zip_ref.infolist())
            if total_uncompressed > 1.5 * 1024 * 1024 * 1024:
                return {"valid": False, "error": "Cảnh báo bảo mật: Tập tin giải nén vượt quá 1.5GB (Zip bomb risk)."}
            zip_ref.extractall(extract_to)

        # 4. Search for data.yaml
        yaml_path = None
        for root, _, files in os.walk(extract_to):
            for f in files:
                if f.lower() in ("data.yaml", "dataset.yaml", "data.yml"):
                    yaml_path = os.path.join(root, f)
                    break
            if yaml_path:
                break

        if not yaml_path:
            return {
                "valid": False,
                "error": "Không tìm thấy file 'data.yaml' trong thư mục gốc của dataset. Vui lòng đảm bảo cấu trúc thư mục chứa file data.yaml và hình ảnh hợp lệ."
            }

        # 5. Parse data.yaml
        with open(yaml_path, 'r', encoding='utf-8') as f:
            yaml_data = yaml.safe_load(f)

        names = yaml_data.get("names", [])
        if isinstance(names, dict):
            class_names = list(names.values())
        elif isinstance(names, list):
            class_names = names
        else:
            class_names = []

        if not class_names:
            return {"valid": False, "error": "File data.yaml không chứa danh sách các lớp bệnh (names: [])."}

        # 6. Count images
        valid_extensions = ('.jpg', '.jpeg', '.png', '.webp', '.bmp')
        img_count = 0
        for root, _, files in os.walk(extract_to):
            for file in files:
                if file.lower().endswith(valid_extensions):
                    img_count += 1

        if img_count < 10:
            return {
                "valid": False,
                "error": f"Tập dữ liệu chỉ có {img_count} bức ảnh. Yêu cầu tối thiểu 10 bức ảnh để huấn luyện."
            }

        return {
            "valid": True,
            "staging_dir": extract_to,
            "yaml_path": yaml_path,
            "class_count": len(class_names),
            "classes": class_names,
            "image_count": img_count,
            "size_mb": round(size_mb, 2)
        }

    except zipfile.BadZipFile:
        return {"valid": False, "error": "File zip bị lỗi định dạng hoặc bị hỏng trong quá trình truyền tải."}
    except Exception as e:
        logger.error(f"[Dataset Validation] Error: {e}", exc_info=True)
        return {"valid": False, "error": f"Lỗi kiểm định dataset: {str(e)}"}


def get_current_training_status() -> Dict[str, Any]:
    """Returns status of currently active training job"""
    global _current_job
    with _training_lock:
        if not _current_job:
            return {"is_training": False, "status": "idle", "message": "Không có tiến trình huấn luyện nào đang chạy."}
        return {
            "is_training": _current_job.get("status") == "training",
            **_current_job
        }


def cancel_active_training(admin_username: str = "admin") -> Dict[str, Any]:
    """Cancels the current training job safely"""
    global _current_job, _training_process
    with _training_lock:
        if not _current_job or _current_job.get("status") != "training":
            return {"success": False, "message": "Hiện không có tiến trình train nào đang chạy."}

        try:
            if _training_process and _training_process.poll() is None:
                _training_process.terminate()
                _training_process.wait(timeout=5)
        except Exception as e:
            try:
                _training_process.kill()
            except Exception:
                pass

        _current_job["status"] = "cancelled"
        _current_job["message"] = f"Tiến trình huấn luyện đã bị hủy bởi {admin_username}."
        _current_job["completed_at"] = datetime.now().isoformat()
        return {"success": True, "message": "Đã hủy tiến trình huấn luyện thành công."}


def _run_training_subprocess(
    job_id: str,
    yaml_path: str,
    epochs: int,
    imgsz: int,
    batch_size: int,
    device: str,
    admin_user: str
):
    """
    Background worker running YOLO in an isolated OS subprocess.
    Uses low CPU priority and throttled threads so web requests are never blocked.
    """
    global _current_job, _training_process
    base_dir = get_base_dir()
    venv_python = sys.executable  # Use current Python interpreter from venv

    output_dir = os.path.join(base_dir, "runs", "train", job_id)
    os.makedirs(output_dir, exist_ok=True)
    log_file_path = os.path.join(output_dir, "training.log")

    # Command to run YOLO via Ultralytics CLI or Python inline
    # CPU throttling: OMP_NUM_THREADS=2 so it doesn't take 100% CPU
    env = os.environ.copy()
    env["OMP_NUM_THREADS"] = "2"
    env["MKL_NUM_THREADS"] = "2"
    env["PYTHONUNBUFFERED"] = "1"

    # Python runner script
    train_script = f"""
import os, sys
os.environ['OMP_NUM_THREADS'] = '2'
from ultralytics import YOLO

print('--- STARTING YOLO TRAINING WORKER ---')
model = YOLO('yolo11s.pt')
results = model.train(
    data=r'{yaml_path}',
    epochs={epochs},
    imgsz={imgsz},
    batch={batch_size},
    device='{device}',
    project=r'{output_dir}',
    name='weights',
    workers=2,
    save=True,
    verbose=True
)

print('--- EXPORTING BEST WEIGHTS TO ONNX ---')
best_pt = os.path.join(r'{output_dir}', 'weights', 'weights', 'best.pt')
if not os.path.exists(best_pt):
    best_pt = os.path.join(r'{output_dir}', 'weights', 'best.pt')

if os.path.exists(best_pt):
    m = YOLO(best_pt)
    m.export(format='onnx', dynamic=True, simplify=True)
    print('--- EXPORT ONNX COMPLETE ---')
else:
    print('Warning: best.pt not found')
"""

    creation_flags = 0
    # On Windows, run with BELOW_NORMAL_PRIORITY_CLASS to protect Web Server
    if sys.platform == "win32":
        creation_flags = subprocess.BELOW_NORMAL_PRIORITY_CLASS

    try:
        with open(log_file_path, "w", encoding="utf-8") as log_f:
            _training_process = subprocess.Popen(
                [venv_python, "-c", train_script],
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                env=env,
                creationflags=creation_flags,
                text=True,
                encoding='utf-8',
                errors='replace'
            )

            # Monitor progress line by line
            epoch_pattern = re.compile(r'(\d+)/(\d+)\s+([\d\.]+)G?\s+([\d\.]+)')
            for line in _training_process.stdout:
                log_f.write(line)
                log_f.flush()

                # Parse epochs and loss
                if "Epoch" in line or "/" in line:
                    match = epoch_pattern.search(line)
                    if match:
                        cur_ep = int(match.group(1))
                        tot_ep = int(match.group(2))
                        loss_val = float(match.group(4))
                        with _training_lock:
                            if _current_job and _current_job["job_id"] == job_id:
                                _current_job["current_epoch"] = cur_ep
                                _current_job["total_epochs"] = tot_ep
                                _current_job["loss"] = loss_val
                                _current_job["progress"] = round((cur_ep / tot_ep) * 100, 1)

            _training_process.wait()
            ret_code = _training_process.returncode

        with _training_lock:
            if not _current_job or _current_job["job_id"] != job_id:
                return

            if ret_code == 0:
                # Find exported onnx file
                onnx_dest = os.path.join(base_dir, "models", "yolo", "crop_disease_yolo.onnx")
                os.makedirs(os.path.dirname(onnx_dest), exist_ok=True)

                found_onnx = None
                for root, _, files in os.walk(output_dir):
                    for f in files:
                        if f.endswith(".onnx"):
                            found_onnx = os.path.join(root, f)
                            break
                    if found_onnx:
                        break

                if found_onnx:
                    shutil.copy2(found_onnx, onnx_dest)
                    logger.info(f"[Training Manager] Successfully copied new weights to {onnx_dest}")

                    # HOT-RELOAD MODEL IN MEMORY
                    try:
                        from common.yolo_detector import get_yolo_detector
                        detector = get_yolo_detector()
                        detector.model_path = onnx_dest
                        detector._initialize_backend()
                        logger.info(f"[Training Manager] Hot-reloaded model. Backend: {detector.backend}")
                    except Exception as re_err:
                        logger.warning(f"[Training Manager] Hot-reload error: {re_err}")

                # Đọc kết quả đánh giá mô hình từ results.csv nếu có
                metrics_dict = {}
                for r, _, files in os.walk(output_dir):
                    if "results.csv" in files:
                        try:
                            import csv
                            csv_file = os.path.join(r, "results.csv")
                            with open(csv_file, mode="r", encoding="utf-8") as rf:
                                reader = list(csv.DictReader(rf))
                                if reader:
                                    last_row = {k.strip(): v.strip() for k, v in reader[-1].items()}
                                    metrics_dict = {
                                        "mAP50": last_row.get("metrics/mAP50(B)", "N/A"),
                                        "mAP50_95": last_row.get("metrics/mAP50-95(B)", "N/A"),
                                        "precision": last_row.get("metrics/precision(B)", "N/A"),
                                        "recall": last_row.get("metrics/recall(B)", "N/A")
                                    }
                        except Exception as m_err:
                            logger.warning(f"Lỗi đọc metrics từ results.csv: {m_err}")
                        break

                _current_job["status"] = "completed"
                _current_job["progress"] = 100.0
                _current_job["metrics"] = metrics_dict
                _current_job["completed_at"] = datetime.now().isoformat()
                eval_str = f" [mAP50: {metrics_dict.get('mAP50', 'N/A')}, Precision: {metrics_dict.get('precision', 'N/A')}]" if metrics_dict else ""
                _current_job["message"] = f"🎉 Huấn luyện thành công! Mô hình AI mới đã được cập nhật trực tiếp vào hệ thống.{eval_str}"
            else:
                _current_job["status"] = "failed"
                _current_job["message"] = f"Huấn luyện thất bại với mã lỗi {ret_code}. Xem chi tiết trong log."
                _current_job["completed_at"] = datetime.now().isoformat()

    except Exception as e:
        logger.error(f"[Training Manager] Subprocess execution error: {e}", exc_info=True)
        with _training_lock:
            if _current_job and _current_job["job_id"] == job_id:
                _current_job["status"] = "failed"
                _current_job["message"] = f"Lỗi tiến trình: {str(e)}"
                _current_job["completed_at"] = datetime.now().isoformat()


def start_training_job(
    yaml_path: str,
    admin_user: str,
    epochs: int = 50,
    imgsz: int = 640,
    batch_size: int = 16,
    device: Optional[str] = None
) -> Dict[str, Any]:
    """
    Acquires single-job lock and kicks off background training.
    """
    global _current_job
    with _training_lock:
        if _current_job and _current_job.get("status") == "training":
            return {
                "success": False,
                "error": f"Đang có phiên huấn luyện {_current_job['job_id']} chạy ngầm (Epoch {_current_job.get('current_epoch')}/{_current_job.get('total_epochs')}). Không thể chạy 2 phiên cùng lúc."
            }

        # Auto-detect CUDA device
        if device is None:
            try:
                import torch
                device = "0" if torch.cuda.is_available() else "cpu"
            except Exception:
                device = "cpu"

        job_id = f"JOB-{datetime.now().strftime('%Y%m%d-%H%M%S')}"
        _current_job = {
            "job_id": job_id,
            "status": "training",
            "progress": 0.0,
            "current_epoch": 0,
            "total_epochs": epochs,
            "loss": 0.0,
            "device": device,
            "started_by": admin_user,
            "started_at": datetime.now().isoformat(),
            "yaml_path": yaml_path,
            "message": f"Đang huấn luyện mô hình AI trên thiết bị {device.upper()}..."
        }

        # Launch background thread to supervise the subprocess
        worker_thread = threading.Thread(
            target=_run_training_subprocess,
            args=(job_id, yaml_path, epochs, imgsz, batch_size, device, admin_user),
            daemon=True
        )
        worker_thread.start()

        return {
            "success": True,
            "job_id": job_id,
            "device": device,
            "total_epochs": epochs,
            "message": f"🚀 Đã khởi động phiên huấn luyện ngầm {job_id} thành công!"
        }
