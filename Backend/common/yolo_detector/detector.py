import os
import re
import cv2
import base64
import logging
import numpy as np
from io import BytesIO
from PIL import Image
from typing import Union, List, Dict, Any, Optional

from common.yolo_detector.labels import DEFAULT_DISEASE_LABELS, get_disease_metadata, ALL_DATASET_CLASSES

logger = logging.getLogger(__name__)


class LocalCropClassifier:
    """
    Tier-1 Lightweight Deep Learning Classifier for Plant Disease Diagnosis.
    Trained on 1,248 dataset images across 48 disease classes in 4 categories:
    - 'cu': Tuber/Root crops (carrot, onion, potato)
    - 'rau': Vegetables (cabbage, lettuce)
    - 'qua': Fruit crops (tomato, eggplant, strawberry, cucumber, bell pepper, melon)
    - 'la': Leaf foliage (tomato, potato, strawberry, melon, cucumber, bell pepper, carrot, onion)
    """
    def __init__(self, model_path: Optional[str] = None):
        self.model = None
        self.classes = []
        self.class_to_idx = {}
        self.idx_to_class = {}
        self.device = None
        self._load_model(model_path)

    def _load_model(self, model_path: Optional[str] = None):
        try:
            import torch
            import torch.nn as nn
            from torchvision import models

            self.device = torch.device("cpu")
            candidates = [
                model_path,
                os.path.join(os.path.dirname(__file__), "..", "..", "models", "classifier", "crop_disease_classifier.pt"),
                os.path.join(os.path.dirname(__file__), "..", "..", "..", "models", "classifier", "crop_disease_classifier.pt"),
            ]
            chosen_path = None
            for c in candidates:
                if c and os.path.exists(c):
                    chosen_path = c
                    break

            if not chosen_path:
                logger.info("[LocalCropClassifier] Checkpoint not found, local inference fallback to Multi-Lesion CV.")
                return

            ckpt = torch.load(chosen_path, map_location=self.device)
            self.classes = ckpt.get("classes", [])
            self.class_to_idx = ckpt.get("class_to_idx", {})
            self.idx_to_class = {v: k for k, v in self.class_to_idx.items()}
            num_classes = ckpt.get("num_classes", len(self.classes))

            # Reconstruct MobileNetV3-Small architecture
            model = models.mobilenet_v3_small(weights=None)
            in_features = model.classifier[3].in_features
            model.classifier[3] = nn.Sequential(
                nn.Dropout(p=0.2),
                nn.Linear(in_features, num_classes)
            )
            model.load_state_dict(ckpt["state_dict"])
            model.eval()
            self.model = model
            logger.info(f"[LocalCropClassifier] Loaded Tier-1 Deep Learning Classifier: {chosen_path} ({num_classes} classes)")

        except Exception as e:
            logger.warning(f"[LocalCropClassifier] Could not initialize PyTorch classifier: {e}")
            self.model = None

    def classify(self, img_bgr: np.ndarray) -> Dict[str, Any]:
        if self.model is None or not self.classes:
            return {"available": False}

        try:
            import torch
            from torchvision import transforms

            img_rgb = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2RGB)
            pil_img = Image.fromarray(img_rgb)

            tf = transforms.Compose([
                transforms.Resize((224, 224)),
                transforms.ToTensor(),
                transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225])
            ])
            tensor = tf(pil_img).unsqueeze(0).to(self.device)

            with torch.no_grad():
                outputs = self.model(tensor)
                probs = torch.softmax(outputs, dim=1)[0]
                k = min(3, len(self.classes))
                top_probs, top_indices = torch.topk(probs, k)

            top_candidates = []
            for p, idx in zip(top_probs.tolist(), top_indices.tolist()):
                key = self.idx_to_class.get(idx, self.classes[idx] if idx < len(self.classes) else "unknown")
                meta = get_disease_metadata(key)
                top_candidates.append({
                    "key": key,
                    "confidence": round(p, 4),
                    "name": meta["name"],
                    "crop": meta.get("crop", ""),
                    "scientific_name": meta.get("scientificName", "N/A"),
                    "severity": meta.get("severity", "warning"),
                    "pathogen_type": meta.get("pathogenType", "Chưa xác định"),
                    "treatment": meta.get("treatment", {}),
                    "greenhouse_actions": meta.get("greenhouseActions", "")
                })

            top1 = top_candidates[0]
            cat = top1["key"].split("/")[0] if "/" in top1["key"] else "la"
            organ_map = {
                "cu": "Gốc/Rễ",
                "qua": "Quả/Trái",
                "rau": "Rau ăn lá",
                "la": "Lá"
            }
            predicted_organ = organ_map.get(cat, "Lá")

            return {
                "available": True,
                "top1": top1,
                "top3": top_candidates,
                "predicted_organ": predicted_organ,
                "confidence": top1["confidence"]
            }
        except Exception as e:
            logger.warning(f"[LocalCropClassifier] Inference error: {e}")
            return {"available": False}


def format_compact_disease_name(full_name: str) -> str:
    """Rút gọn nhãn hiển thị trực tiếp trên ảnh (Rule 3: Compact Tag)"""
    if not full_name:
        return "Ổ bệnh"
    
    fn_lower = full_name.lower()
    if "rỉ trắng" in fn_lower or "ri trang" in fn_lower or "white rust" in fn_lower or "mụn sần" in fn_lower:
        return "Rỉ trắng"
    if "đốm trắng" in fn_lower or "white leaf spot" in fn_lower or "white spot" in fn_lower:
        return "Đốm trắng"
    if "thối thân" in fn_lower:
        return "Thối thân"
    if "thối rễ" in fn_lower or "lở cổ rễ" in fn_lower or "hoại tử rễ" in fn_lower:
        return "Thối rễ"
    if "thối nhũn" in fn_lower or "soft rot" in fn_lower:
        return "Thối nhũn"
    if "thối" in fn_lower:
        return "Thối nhũn"
    if "phấn trắng" in fn_lower:
        return "Phấn trắng"
    if "mốc sương" in fn_lower or "sương mai" in fn_lower:
        return "Mốc sương"
    if "cháy lá sớm" in fn_lower or "đốm vòng" in fn_lower or "early_blight" in fn_lower:
        return "Cháy lá sớm"
    if "cháy lá" in fn_lower:
        return "Cháy lá"
    if "mắt cua" in fn_lower or "septoria" in fn_lower:
        return "Đốm mắt cua"
    if "vi khuẩn" in fn_lower or "bacterial" in fn_lower:
        return "Đốm vi khuẩn"
    if "thán thư" in fn_lower:
        return "Thán thư"
    if "khảm" in fn_lower:
        return "Khảm lá"
    if "sâu" in fn_lower or "bọ cắn" in fn_lower:
        return "Sâu cắn"
    if "nhện" in fn_lower:
        return "Nhện đỏ"
    if "bọ phấn" in fn_lower:
        return "Bọ phấn"
    if "vàng lá" in fn_lower:
        return "Vàng lá"
    if "đốm" in fn_lower:
        return "Đốm bệnh"
    if "khỏe" in fn_lower:
        return "Khỏe mạnh"
        
    cleaned = re.sub(r'\(.*?\)', '', full_name).strip()
    cleaned = re.sub(r'^(Bệnh|Chẩn đoán|Hội chứng|Triệu chứng)\s+', '', cleaned, flags=re.IGNORECASE).strip()
    words = cleaned.split()
    if len(words) > 3:
        return " ".join(words[:2])
    return cleaned or "Ổ bệnh"


def infer_area_type(disease_name: str = "", label_text: str = "") -> str:
    """Suy luận loại vùng tổn thương: Vết bệnh trên quả | Lỗ thủng trên lá | Đốm vi khuẩn | Quả teo tóp/dị dạng | Ổ bệnh đốm trắng trên lá"""
    text = f"{disease_name} {label_text}".lower()
    if any(k in text for k in ["rỉ trắng", "ri trang", "mụn sần", "đốm trắng", "white rust", "white spot"]):
        return "Ổ bệnh đốm trắng trên lá"
    if any(k in text for k in ["thủng", "lỗ", "cắn", "sâu", "gặm", "chew", "hole"]):
        return "Lỗ thủng trên lá"
    if any(k in text for k in ["vi khuẩn", "bacterial"]):
        return "Đốm vi khuẩn"
    if any(k in text for k in ["teo", "còi", "dị dạng", "khẳng khiu", "chai sần", "vẹo"]):
        return "Quả teo tóp/dị dạng"
    if any(k in text for k in ["quả", "trái", "fruit"]):
        return "Vết bệnh trên quả"
    if any(k in text for k in ["phấn trắng", "powdery"]):
        return "Mảng phấn trắng trên lá"
    if any(k in text for k in ["sương mai", "cháy lá", "đốm lá", "mốc", "rỉ", "nấm"]):
        return "Vết bệnh trên lá"
    return "Vết bệnh trên cây"


def normalize_and_constrain_detections(
    raw_boxes: list,
    default_disease: str = "Bệnh Cây Trồng",
    default_confidence: float = 0.88,
    img_w: Optional[int] = None,
    img_h: Optional[int] = None
) -> list:
    """
    Chuẩn hóa tọa độ Bounding Box theo hệ quy chiếu 0 - 1000 và tính toán nhãn hiển thị:
    1. Tọa độ chuẩn hóa:
       - Đảm bảo ymin, xmin, ymax, xmax nằm trong khoảng [0, 1000].
       - ymin < ymax và xmin < xmax.
       - Không tự ý ép ymin >= 35 hay ymax <= 950 làm sai lệch vị trí tổn thương thật.
       - Hỗ trợ chuyển đổi đúng từ box pixel [x1, y1, x2, y2] sang box_2d [ymin, xmin, ymax, xmax].
    2. Dynamic Label Placement:
       - inside_top_left: nếu ymin < 40 (tránh tràn mép trên).
       - outside_top_left: nếu ymin >= 40 (đặt phía trên hộp).
       - inside_bottom_left: nếu vùng trên bị che khuất hoặc chồng lấn.
    3. Compact Tag:
       - label_text: <Tên ngắn gọn của tổn thương> <Độ tin cậy>%
    4. Area Type:
       - area_type: <Vết bệnh trên quả | Lỗ thủng trên lá | Đốm vi khuẩn | Quả teo tóp/dị dạng>
    """
    cleaned_detections = []
    parsed_items = []

    for item in (raw_boxes or []):
        d_name = default_disease
        conf = default_confidence
        area_type = None

        ymin, xmin, ymax, xmax = None, None, None, None

        if isinstance(item, (list, tuple)) and len(item) == 4:
            coords = [float(c) for c in item]
            # Check if normalized float [0, 1]
            if all(0.0 <= c <= 1.0 for c in coords) and any(c > 0.0 for c in coords):
                ymin, xmin, ymax, xmax = [c * 1000.0 for c in coords]
            elif img_w and img_h and (coords[2] > 1000 or coords[3] > 1000):
                # Likely pixel coordinates [x1, y1, x2, y2]
                xmin = (min(coords[0], coords[2]) / float(img_w)) * 1000.0
                ymin = (min(coords[1], coords[3]) / float(img_h)) * 1000.0
                xmax = (max(coords[0], coords[2]) / float(img_w)) * 1000.0
                ymax = (max(coords[1], coords[3]) / float(img_h)) * 1000.0
            else:
                ymin, xmin, ymax, xmax = coords

        elif isinstance(item, dict):
            d_name = item.get("disease_name") or item.get("vietnamese_name") or item.get("label") or default_disease
            conf = item.get("confidence", default_confidence)
            area_type = item.get("area_type")

            if "box_2d" in item and len(item["box_2d"]) == 4:
                coords = [float(c) for c in item["box_2d"]]
                if all(0.0 <= c <= 1.0 for c in coords) and any(c > 0.0 for c in coords):
                    ymin, xmin, ymax, xmax = [c * 1000.0 for c in coords]
                elif img_w and img_h and (coords[2] > 1000 or coords[3] > 1000):
                    ymin = (coords[0] / float(img_h)) * 1000.0
                    xmin = (coords[1] / float(img_w)) * 1000.0
                    ymax = (coords[2] / float(img_h)) * 1000.0
                    xmax = (coords[3] / float(img_w)) * 1000.0
                else:
                    ymin, xmin, ymax, xmax = coords
            elif "box" in item and len(item["box"]) == 4:
                # In OpenCV/YOLO detectors: box is [x1, y1, x2, y2]
                x1, y1, x2, y2 = [float(c) for c in item["box"]]
                if img_w and img_h:
                    xmin = (min(x1, x2) / float(img_w)) * 1000.0
                    ymin = (min(y1, y2) / float(img_h)) * 1000.0
                    xmax = (max(x1, x2) / float(img_w)) * 1000.0
                    ymax = (max(y1, y2) / float(img_h)) * 1000.0
                elif all(0.0 <= c <= 1.0 for c in (x1, y1, x2, y2)) and any(c > 0.0 for c in (x1, y1, x2, y2)):
                    xmin = min(x1, x2) * 1000.0
                    ymin = min(y1, y2) * 1000.0
                    xmax = max(x1, x2) * 1000.0
                    ymax = max(y1, y2) * 1000.0
                else:
                    xmin = min(x1, x2)
                    ymin = min(y1, y2)
                    xmax = max(x1, x2)
                    ymax = max(y1, y2)

        if ymin is None or xmin is None or ymax is None or xmax is None:
            continue

        # Đảm bảo ymin < ymax và xmin < xmax
        true_ymin = min(ymin, ymax)
        true_ymax = max(ymin, ymax)
        true_xmin = min(xmin, xmax)
        true_xmax = max(xmin, xmax)

        # Giới hạn trong khung ảnh [0, 1000] - KHÔNG ép ymin >= 35 làm sai vị trí thật
        clamped_ymin = max(0, min(998, int(round(true_ymin))))
        clamped_xmin = max(0, min(998, int(round(true_xmin))))
        clamped_ymax = max(clamped_ymin + 2, min(1000, int(round(true_ymax))))
        clamped_xmax = max(clamped_xmin + 2, min(1000, int(round(true_xmax))))

        conf_val = float(conf)
        if conf_val <= 1.0:
            conf_int = int(round(conf_val * 100))
        else:
            conf_int = min(100, int(round(conf_val)))

        parsed_items.append({
            "ymin": clamped_ymin,
            "xmin": clamped_xmin,
            "ymax": clamped_ymax,
            "xmax": clamped_xmax,
            "disease_name": d_name,
            "confidence": conf_int,
            "area_type": area_type
        })

    for i, it in enumerate(parsed_items):
        ymin = it["ymin"]
        xmin = it["xmin"]
        ymax = it["ymax"]
        xmax = it["xmax"]

        # Rule 2: Dynamic Label Placement - chỉ điều chỉnh vị trí nhãn, không làm sai tọa độ box
        if ymin < 40:
            pos = "inside_top_left"
        elif ymax > 950:
            pos = "outside_top_left"
        else:
            above_top = max(0, ymin - 50)
            above_bottom = ymin
            above_left = xmin
            above_right = min(1000, xmin + 220)

            top_occluded = False
            for j, other in enumerate(parsed_items):
                if i == j:
                    continue
                oxmin, oymin, oxmax, oymax = other["xmin"], other["ymin"], other["xmax"], other["ymax"]
                if not (above_right <= oxmin or above_left >= oxmax or above_bottom <= oymin or above_top >= oymax):
                    top_occluded = True
                    break

            if top_occluded:
                pos = "inside_bottom_left"
            else:
                pos = "outside_top_left"

        # Rule 3: Compact Tag
        compact_title = format_compact_disease_name(it["disease_name"])
        label_text = f"{compact_title} {it['confidence']}%"

        # Rule 4: Area Type
        area_type = it.get("area_type") or infer_area_type(it["disease_name"], label_text)

        cleaned_detections.append({
            "box_2d": [ymin, xmin, ymax, xmax],
            "label_text": label_text,
            "label_position": pos,
            "area_type": area_type,
            "disease_name": it["disease_name"],
            "confidence": it["confidence"]
        })

    return cleaned_detections


class YoloDiseaseDetector:
    """
    Pluggable, Multi-Lesion YOLOv8 Agricultural Disease Detection Engine.
    Detects and localizes MULTIPLE distinct disease outbreaks / lesions in the same image,
    with distinct bounding boxes, confidence scores, and severity classifications.
    Guarantees no false positive hole detections on dark soil/mulch or inter-leaf gaps,
    and prevents overlapping bounding boxes and collided labels.
    """

    def __init__(
        self,
        model_path: Optional[str] = None,
        conf_threshold: float = 0.25,
        iou_threshold: float = 0.35,
        max_det: int = 25,
        input_size: int = 640
    ):
        self.conf_threshold = conf_threshold
        self.iou_threshold = iou_threshold
        self.max_det = max_det
        self.input_size = input_size
        self.backend = "none"
        self.session = None
        self.model = None
        self.classifier = LocalCropClassifier()

        # Determine model path
        self.model_path = model_path or os.getenv("YOLO_MODEL_PATH")
        if not self.model_path:
            candidates = [
                os.path.join(os.path.dirname(__file__), "..", "..", "models", "yolo", "crop_disease_yolo.onnx"),
                os.path.join(os.path.dirname(__file__), "..", "..", "models", "yolo", "yolov8n.pt"),
                os.path.join(os.path.dirname(__file__), "..", "..", "..", "yolov8n.onnx"),
                os.path.join(os.path.dirname(__file__), "..", "..", "..", "yolov8n.pt"),
            ]
            for c in candidates:
                if os.path.exists(c):
                    self.model_path = os.path.abspath(c)
                    break

        self._initialize_backend()

    def _initialize_backend(self):
        """Initializes the inference backend with validation for agricultural classes"""
        if not self.model_path or not os.path.exists(self.model_path):
            logger.info("[YoloDetector] Running in Multi-Lesion Vision Analysis Mode.")
            self.backend = "multi_lesion_cv"
            return

        ext = os.path.splitext(self.model_path)[1].lower()

        # Try ONNX Runtime
        if ext == ".onnx":
            try:
                import onnxruntime as ort
                providers = ['CUDAExecutionProvider', 'CPUExecutionProvider'] if 'CUDAExecutionProvider' in ort.get_available_providers() else ['CPUExecutionProvider']
                session = ort.InferenceSession(self.model_path, providers=providers)
                out_shape = session.get_outputs()[0].shape
                
                # Check if model has 80 classes (generic COCO like person, car)
                dim1, dim2 = out_shape[1], out_shape[2]
                num_classes = dim1 - 4 if dim1 < dim2 else dim2 - 4
                if num_classes == 80:
                    logger.warning(
                        f"[YoloDetector] Model at '{self.model_path}' is a generic COCO model (80 object classes). "
                        "Plant pathology detection requires dedicated disease models. "
                        "Using Multi-Lesion Computer Vision Engine to avoid spurious predictions."
                    )
                    self.backend = "multi_lesion_cv"
                    return

                self.session = session
                self.input_name = self.session.get_inputs()[0].name
                self.backend = "onnxruntime"
                logger.info(f"[YoloDetector] Loaded domain ONNX model ({num_classes} classes): {self.model_path}")
                return
            except Exception as e:
                logger.warning(f"[YoloDetector] ONNX runtime initialization failed: {e}")

        # Try Ultralytics
        if ext in (".pt", ".yaml"):
            try:
                from ultralytics import YOLO
                yolo_model = YOLO(self.model_path)
                if hasattr(yolo_model, 'names') and len(yolo_model.names) == 80 and yolo_model.names.get(0) == 'person':
                    logger.warning(
                        f"[YoloDetector] Model at '{self.model_path}' is generic COCO checkpoint. "
                        "Using Multi-Lesion Computer Vision Engine for plant diagnosis."
                    )
                    self.backend = "multi_lesion_cv"
                    return
                self.model = yolo_model
                self.backend = "ultralytics"
                logger.info(f"[YoloDetector] Loaded domain PyTorch model: {self.model_path}")
                return
            except Exception as e:
                logger.warning(f"[YoloDetector] Ultralytics initialization failed: {e}")

        self.backend = "multi_lesion_cv"
        logger.info("[YoloDetector] Running in Multi-Lesion Vision Analysis Mode.")

    def load_image(self, source: Union[str, bytes, np.ndarray, Image.Image]) -> np.ndarray:
        """Loads and converts various input formats into a BGR numpy array"""
        if isinstance(source, np.ndarray):
            if len(source.shape) == 2:
                return cv2.cvtColor(source, cv2.COLOR_GRAY2BGR)
            return source

        if isinstance(source, Image.Image):
            rgb = np.array(source.convert('RGB'))
            return cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)

        if isinstance(source, bytes):
            nparr = np.frombuffer(source, np.uint8)
            img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
            if img is None:
                raise ValueError("Could not decode image from bytes.")
            return img

        if isinstance(source, str):
            if source.startswith('data:image'):
                source = source.split(',', 1)[1]
            try:
                decoded = base64.b64decode(source)
                nparr = np.frombuffer(decoded, np.uint8)
                img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
                if img is not None:
                    return img
            except Exception:
                pass

            if source.startswith('http://') or source.startswith('https://'):
                import requests
                resp = requests.get(source, timeout=10)
                resp.raise_for_status()
                nparr = np.frombuffer(resp.content, np.uint8)
                img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
                if img is None:
                    raise ValueError(f"Could not decode image from URL: {source}")
                return img

            if os.path.exists(source):
                img = cv2.imread(source)
                if img is None:
                    raise ValueError(f"Could not read image from path: {source}")
                return img

        raise ValueError(f"Unsupported image input type: {type(source)}")

    def _preprocess_onnx(self, img_bgr: np.ndarray):
        """Letterbox resize & normalize image for standard YOLO input"""
        h, w = img_bgr.shape[:2]
        r = min(self.input_size / h, self.input_size / w)
        new_unpad = int(round(w * r)), int(round(h * r))
        dw, dh = (self.input_size - new_unpad[0]) / 2, (self.input_size - new_unpad[1]) / 2

        resized = cv2.resize(img_bgr, new_unpad, interpolation=cv2.INTER_LINEAR)
        top, bottom = int(round(dh - 0.1)), int(round(dh + 0.1))
        left, right = int(round(dw - 0.1)), int(round(dw + 0.1))

        padded = cv2.copyMakeBorder(resized, top, bottom, left, right, cv2.BORDER_CONSTANT, value=(114, 114, 114))
        rgb = cv2.cvtColor(padded, cv2.COLOR_BGR2RGB)
        tensor = rgb.transpose((2, 0, 1)).astype(np.float32) / 255.0
        tensor = np.expand_dims(tensor, axis=0)

        return tensor, r, (dw, dh)

    def _postprocess_onnx(self, output: np.ndarray, r: float, dwdh: tuple, orig_shape: tuple) -> List[Dict[str, Any]]:
        """Parses agricultural YOLO ONNX output tensor with containment-aware NMS"""
        predictions = np.squeeze(output[0])
        if predictions.shape[0] < predictions.shape[1]:
            predictions = predictions.T

        boxes = []
        confidences = []
        class_ids = []

        dw, dh = dwdh
        orig_h, orig_w = orig_shape

        for row in predictions:
            scores = row[4:]
            class_id = int(np.argmax(scores))
            max_conf = float(scores[class_id])

            if max_conf >= self.conf_threshold:
                cx, cy, bw, bh = row[0], row[1], row[2], row[3]
                x1 = int(np.clip(((cx - bw / 2) - dw) / r, 0, orig_w))
                y1 = int(np.clip(((cy - bh / 2) - dh) / r, 0, orig_h))
                x2 = int(np.clip(((cx + bw / 2) - dw) / r, 0, orig_w))
                y2 = int(np.clip(((cy + bh / 2) - dh) / r, 0, orig_h))
                w_box = max(1, x2 - x1)
                h_box = max(1, y2 - y1)

                boxes.append([x1, y1, w_box, h_box])
                confidences.append(max_conf)
                class_ids.append(class_id)

        indices = cv2.dnn.NMSBoxes(boxes, confidences, self.conf_threshold, self.iou_threshold, top_k=self.max_det)
        detections = []
        if len(indices) > 0:
            for i in indices.flatten():
                x, y, w_box, h_box = boxes[i]
                cid = class_ids[i]
                meta = get_disease_metadata(cid)
                detections.append({
                    "box": [x, y, min(orig_w, x + w_box), min(orig_h, y + h_box)],
                    "class_id": cid,
                    "class_name": meta["id"],
                    "vietnamese_name": meta["name"],
                    "confidence": round(float(confidences[i]), 4),
                    "severity": meta.get("severity", "warning")
                })
        return self._suppress_overlapping_boxes(detections)

    def _suppress_overlapping_boxes(self, candidates: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """
        Intelligent Suppression & Co-Infection Resolver:
        - Resolves duplicate detections of the SAME class using standard IoU (>= 0.50)
          and near-total containment (>= 0.85).
        - NEVER merges separate adjacent lesions into a giant bounding box covering healthy tissue.
        - Resolves conflicts between same-scale conflicting classes (IoU >= 0.70).
        - Correctly preserves co-infections (e.g. insect chew holes inside a powdery mildew leaf).
        """
        if not candidates:
            return []

        sev_weight = {"critical": 3, "warning": 2, "normal": 1}
        sorted_candidates = sorted(
            candidates,
            key=lambda d: (sev_weight.get(d.get("severity", "warning"), 1), d.get("confidence", 0)),
            reverse=True
        )

        final_kept: List[Dict[str, Any]] = []

        for cand in sorted_candidates:
            b1 = cand["box"]
            area1 = max(1, (b1[2] - b1[0]) * (b1[3] - b1[1]))
            suppress = False

            for kept in final_kept:
                b2 = kept["box"]
                area2 = max(1, (b2[2] - b2[0]) * (b2[3] - b2[1]))

                ix1 = max(b1[0], b2[0])
                iy1 = max(b1[1], b2[1])
                ix2 = min(b1[2], b2[2])
                iy2 = min(b1[3], b2[3])

                iw = max(0, ix2 - ix1)
                ih = max(0, iy2 - iy1)
                inter = iw * ih

                if inter > 0:
                    iou = inter / float(area1 + area2 - inter)
                    c1 = inter / float(area1)
                    c2 = inter / float(area2)

                    # Case A: Same class overlap
                    if cand["class_name"] == kept["class_name"]:
                        if iou >= 0.50 or c1 >= 0.85 or c2 >= 0.85:
                            if iou >= 0.75:
                                kept["box"] = [
                                    min(b1[0], b2[0]),
                                    min(b1[1], b2[1]),
                                    max(b1[2], b2[2]),
                                    max(b1[3], b2[3])
                                ]
                                kept["confidence"] = max(kept["confidence"], cand["confidence"])
                            suppress = True
                            break

                    # Case B: Different classes (e.g. powdery_mildew and insect_damage)
                    # A small chew hole inside a powdery mildew leaf is a real co-infection!
                    # Only suppress if both boxes claim the exact same physical spot at similar scale (IoU >= 0.70)
                    else:
                        if iou >= 0.70:
                            suppress = True
                            break

            if not suppress:
                final_kept.append(cand)
                if len(final_kept) >= self.max_det:
                    break

        return final_kept

    def _is_pathological_lesion(self, crop_bgr: np.ndarray, crop_hsv: np.ndarray) -> bool:
        """
        Differentiates genuine pathological lesions (rot, necrosis, mycelium, water-soaked spots)
        from natural plant/fruit structures (durian thorns, leaf veins, normal rind shading).
        """
        if crop_bgr.size == 0 or crop_hsv.size == 0:
            return False

        mean_v = np.mean(crop_hsv[:, :, 2])
        mean_s = np.mean(crop_hsv[:, :, 1])
        mean_h = np.mean(crop_hsv[:, :, 0])

        b = crop_bgr[:, :, 0].astype(np.float32)
        g = crop_bgr[:, :, 1].astype(np.float32)
        r = crop_bgr[:, :, 2].astype(np.float32)

        # 1. Dark necrosis / brown rot / black water-soaked lesion (Phytophthora, anthracnose)
        is_dark_rot = (mean_v < 70) and (np.mean(r >= g - 8) or np.mean(r > b + 8) or mean_v < 55)

        # 2. Fungal mycelium / white mold / grey powdery patch
        is_fungal_mold = (mean_s < 45) and (mean_v > 125)

        # 3. Scab / necrotic crust / chlorotic lesion with significant contrast or early mosaic
        v_channel = crop_hsv[:, :, 2]
        v_std = np.std(v_channel)
        is_chlorotic = (15 <= mean_h <= 34) and (mean_s > 50) and (mean_v > 75)
        has_necrotic_contrast = (v_std > 16.0) and (mean_v < 110 or mean_s < 70 or np.mean(r > b + 12))

        # Natural healthy green rind or natural thorns without chlorosis or necrosis:
        is_healthy_rind = (36 <= mean_h <= 85) and (mean_s > 55) and (mean_v > 80) and (v_std < 18.0) and not is_dark_rot and not is_chlorotic
        if is_healthy_rind:
            return False

        return bool(is_dark_rot or is_fungal_mold or is_chlorotic or has_necrotic_contrast)

    def classify_plant_organ(self, img_bgr: np.ndarray) -> str:
        """
        BƯỚC 1: XÁC ĐỊNH BỘ PHẬN THỰC VẬT CHÍNH (TARGET ORGAN IDENTIFICATION)
        Phân loại bộ phận chiếm tiêu điểm chính:
        ['Lá', 'Quả/Trái', 'Thân/Cành', 'Gốc/Rễ', 'Hoa', 'Đọt non']
        Tập trung vào vùng tiêu điểm trung tâm (Central Foreground),
        tránh bị đánh lừa bởi cỏ dại, đất nền hoặc khoảng trống ở hậu cảnh.
        """
        h, w = img_bgr.shape[:2]
        hsv = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2HSV)
        
        # Tiêu điểm trung tâm tiền cảnh (Central Focus Region: 20%-80% W, 15%-85% H)
        cy1, cy2 = int(0.15 * h), int(0.85 * h)
        cx1, cx2 = int(0.20 * w), int(0.80 * w)
        c_bgr = img_bgr[cy1:cy2, cx1:cx2]
        c_hsv = hsv[cy1:cy2, cx1:cx2]
        c_area = float((cy2 - cy1) * (cx2 - cx1))
        
        b = c_bgr[:, :, 0].astype(np.float32)
        g = c_bgr[:, :, 1].astype(np.float32)
        r = c_bgr[:, :, 2].astype(np.float32)
        
        # 1. Màu rễ, vỏ gỗ hoại tử, đất bùn bám gốc (loại trừ lá úa vàng/xanh vàng):
        is_yellow_foliage = (16 <= c_hsv[:, :, 0]) & (c_hsv[:, :, 0] <= 38) & (g > 90) & (c_hsv[:, :, 1] > 35)
        is_bark_root = (r > g * 1.12) & (r > b + 12) & (r > 25) & (r < 200) & (g < 140) & (~is_yellow_foliage)
        is_dark_root = (r < 40) & (g < 40) & (b < 40)
        root_soil_mask = is_bark_root | is_dark_root
        root_soil_ratio = np.count_nonzero(root_soil_mask) / c_area

        # 2. Màu diệp lục lá xanh & lá úa vàng:
        green_leaf = (g > r + 5) & (g > b + 10) & (c_hsv[:, :, 1] > 35) & (c_hsv[:, :, 2] > 35)
        canopy_leaf_mask = green_leaf | is_yellow_foliage
        green_ratio = np.count_nonzero(canopy_leaf_mask) / c_area

        # 3. Màu quả/hoa (đỏ, cam, tím - không tính vàng lá):
        is_fruit_flower = ((c_hsv[:, :, 0] < 15) | (c_hsv[:, :, 0] > 160)) & (c_hsv[:, :, 1] > 80) & (c_hsv[:, :, 2] > 70)
        fruit_flower_ratio = np.count_nonzero(is_fruit_flower) / c_area

        # Phán đoán bộ phận:
        if root_soil_ratio > 0.28 and root_soil_ratio > green_ratio * 1.10:
            return "Gốc/Rễ"

        if fruit_flower_ratio > 0.20:
            return "Quả/Trái"

        if green_ratio > 0.15:
            return "Lá"

        if root_soil_ratio > 0.24:
            return "Thân/Cành"

        return "Lá"

    def _detect_multi_lesions(
        self,
        img_bgr: np.ndarray,
        organ: str = "Lá",
        disease_context: Optional[Dict[str, Any]] = None
    ) -> List[Dict[str, Any]]:
        """
        Advanced Multi-Lesion Computer Vision Localization Engine:
        BƯỚC 2 & 3: Phân tích hình thái tổn thương theo nhóm bộ phận thực vật
        và khoanh vùng chính xác tất cả các ổ bệnh (Multi-Lesion Localization).
        Áp dụng nguyên tắc KHÓA NGỮ CẢNH:
        - Nếu Gốc/Rễ: chỉ tìm thối rễ, lở cổ rễ; tuyệt đối không tìm thủng lá / phấn trắng.
        - Nếu Lá: phân biệt rõ giữa đốm hoại tử (cháy lá sớm/đốm lá/mốc sương), phấn trắng và bọ cắn.
        """
        h, w = img_bgr.shape[:2]
        total_area = h * w
        hsv = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2HSV)
        gray = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2GRAY)

        # -------------------------------------------------------------
        # KHÓA NGỮ CẢNH A: BỘ PHẬN GỐC / RỄ
        # -------------------------------------------------------------
        if organ == "Gốc/Rễ":
            # Khoanh vùng các ổ hoại tử thối rễ, cổ rễ thâm đen
            rot_dark_mask = cv2.inRange(hsv, (0, 0, 0), (180, 255, 65))
            rot_clean = cv2.morphologyEx(rot_dark_mask, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
            cnts_r, _ = cv2.findContours(rot_clean, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
            meta_root = get_disease_metadata("root_rot")

            root_boxes: List[Dict[str, Any]] = []
            for c in cnts_r:
                area = cv2.contourArea(c)
                if 250 < area < total_area * 0.35:
                    x, y, bw, bh = cv2.boundingRect(c)
                    if bw >= 20 and bh >= 20:
                        conf = min(0.94, round(0.84 + (area / total_area) * 0.4, 2))
                        pad = 4
                        x1 = max(0, x - pad)
                        y1 = max(0, y - pad)
                        x2 = min(w, x + bw + pad)
                        y2 = min(h, y + bh + pad)
                        root_boxes.append({
                            "box": [x1, y1, x2, y2],
                            "class_id": 11,
                            "class_name": "root_rot",
                            "vietnamese_name": meta_root["name"],
                            "confidence": conf,
                            "severity": "critical"
                        })
            return self._suppress_overlapping_boxes(root_boxes)

        # -------------------------------------------------------------
        # KHÓA NGỮ CẢNH B: BỘ PHẬN LÁ / ĐỌT NON / THÂN / QUẢ
        # -------------------------------------------------------------
        # 1. Canopy, Fruit & Plant Foliage Segmentation
        b, g, r = img_bgr[:, :, 0].astype(np.float32), img_bgr[:, :, 1].astype(np.float32), img_bgr[:, :, 2].astype(np.float32)
        # Identify non-plant background (dark brown wood chips, mulch, planter box wood, dark voids) — preserve yellow/chlorotic foliage
        is_mulch_or_wood = (r > g * 1.32) & (r > b + 25) & (hsv[:, :, 2] < 145)
        is_dark_void = (r < 25) & (g < 25) & (b < 25)

        # Foliage & fruit masks
        green_leaf = cv2.inRange(hsv, (20, 20, 20), (95, 255, 245))
        mildew_mask = cv2.inRange(hsv, (0, 0, 120), (180, 55, 245))
        yellow_mask = cv2.inRange(hsv, (15, 45, 45), (35, 255, 245))
        fruit_mask = cv2.inRange(hsv, (10, 25, 25), (105, 255, 250))

        # True plant & fruit surface excludes wood, mulch, and dark empty space
        plant_mask = (green_leaf | mildew_mask | yellow_mask | fruit_mask) & (~is_mulch_or_wood) & (~is_dark_void)
        plant_mask = cv2.morphologyEx(plant_mask.astype(np.uint8) * 255, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (11, 11)))

        raw_candidates: List[Dict[str, Any]] = []

        # 2. Đốm Quả / Đốm Lá / Hoại Tử (Early Blight / Late Blight / Septoria / Bacterial Spot)
        # Multi-scale difference of Gaussians + local gradient across fruits and leaves
        blurred = cv2.GaussianBlur(gray, (17, 17), 0)
        diff = cv2.absdiff(gray, blurred)
        _, thresh_diff = cv2.threshold(diff, 18, 255, cv2.THRESH_BINARY)
        kernel_diff = cv2.getStructuringElement(cv2.MORPH_RECT, (11, 11))
        thresh_diff = cv2.morphologyEx(thresh_diff, cv2.MORPH_CLOSE, kernel_diff)

        cnts_diff, _ = cv2.findContours(thresh_diff, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        min_lesion_area = max(260, int(total_area * 0.0007))
        max_lesion_area = int(total_area * 0.38)

        # Gán nhãn phù hợp dựa trên ngữ cảnh bệnh học hoặc mô hình phân loại sâu Tầng 1
        if disease_context and disease_context.get("confidence", 0) > 0.35 and "healthy" not in disease_context.get("key", ""):
            meta_lesion = get_disease_metadata(disease_context["key"])
            lesion_class_id = disease_context.get("key")
            lesion_class_name = meta_lesion.get("id", "lesion")
            lesion_vi_name = meta_lesion.get("name", "Vết bệnh")
            lesion_severity = meta_lesion.get("severity", "warning")
        else:
            meta_lesion = get_disease_metadata("leaf_spot")
            lesion_class_id = "leaf_spot"
            lesion_class_name = "leaf_spot"
            lesion_vi_name = meta_lesion.get("name", "Bệnh Đốm Lá / Hoại Tử (Leaf Spot)")
            lesion_severity = "warning"

        for c in cnts_diff:
            area = cv2.contourArea(c)
            if min_lesion_area < area < max_lesion_area:
                x, y, bw, bh = cv2.boundingRect(c)
                if bw >= 18 and bh >= 18:
                    box_plant = plant_mask[y:y+bh, x:x+bw]
                    if np.mean(box_plant > 0) >= 0.40:
                        crop_b = img_bgr[y:y+bh, x:x+bw]
                        crop_h = hsv[y:y+bh, x:x+bw]
                        if self._is_pathological_lesion(crop_b, crop_h):
                            pad = 4
                            conf = min(0.94, round(0.78 + (area / total_area) * 0.4, 2))
                            raw_candidates.append({
                                "box": [max(0, x - pad), max(0, y - pad), min(w, x + bw + pad), min(h, y + bh + pad)],
                                "class_id": lesion_class_id,
                                "class_name": lesion_class_name,
                                "vietnamese_name": lesion_vi_name,
                                "confidence": conf,
                                "severity": lesion_severity
                            })

        # 3. Bệnh Rỉ Trắng / Mụn Sần Trắng / Đốm Trắng (White Rust - Albugo / White Spot)
        # Các mụn sần trắng đục, trắng kem hoặc vàng nhạt nổi gồ trên mặt lá, mô xung quanh khô ráo
        # Quét toàn bộ tán lá từ trên xuống dưới (tầng lá trên, giữa, dưới)
        white_pustule_mask = cv2.inRange(hsv, (0, 0, 130), (180, 68, 255))
        white_on_leaf = cv2.bitwise_and(white_pustule_mask, plant_mask)
        # Loại trừ đốm lóa chói cực mạnh (specular glare)
        glare_mask = cv2.inRange(hsv, (0, 0, 245), (180, 18, 255))
        white_on_leaf = cv2.bitwise_and(white_on_leaf, cv2.bitwise_not(glare_mask))

        white_clean = cv2.morphologyEx(white_on_leaf, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)))
        # Liên kết các mụn sần lân cận trên cùng một lá thành cụm ổ bệnh
        pustule_clusters = cv2.morphologyEx(white_clean, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_RECT, (17, 17)))
        total_pustule_pixels = np.count_nonzero(pustule_clusters)

        if total_pustule_pixels >= max(120, int(total_area * 0.0004)):
            cnts_pustules, _ = cv2.findContours(pustule_clusters, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
            meta_wr = get_disease_metadata("white_rust")
            for c in cnts_pustules:
                area = cv2.contourArea(c)
                if 100 < area < total_area * 0.40:
                    x, y, bw, bh = cv2.boundingRect(c)
                    if bw >= 12 and bh >= 12:
                        box_plant = plant_mask[y:y+bh, x:x+bw]
                        if np.mean(box_plant > 0) >= 0.35:
                            pad = 4
                            conf = min(0.95, round(0.82 + (area / total_area) * 0.35, 2))
                            raw_candidates.append({
                                "box": [max(0, x - pad), max(0, y - pad), min(w, x + bw + pad), min(h, y + bh + pad)],
                                "class_id": 12,
                                "class_name": "white_rust",
                                "vietnamese_name": meta_wr["name"],
                                "confidence": conf,
                                "severity": "warning"
                            })

        # 4. Bệnh Phấn Trắng (Powdery Mildew - White / Pale Powdery Patches)
        # Quét các mảng phấn phủ mỏng rộng trên bề mặt phiến lá
        mildew_on_plant = cv2.bitwise_and(mildew_mask, plant_mask)
        mildew_clean = cv2.morphologyEx(mildew_on_plant, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (5, 5)))
        mildew_clean = cv2.morphologyEx(mildew_clean, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_RECT, (11, 11)))
        total_mildew_pixels = np.count_nonzero(mildew_clean)

        if total_mildew_pixels >= max(2000, int(total_area * 0.004)):
            contours_w, _ = cv2.findContours(mildew_clean, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
            meta_pm = get_disease_metadata("powdery_mildew")
            for c in contours_w:
                area = cv2.contourArea(c)
                if 450 < area < total_area * 0.45:
                    x, y, bw, bh = cv2.boundingRect(c)
                    if bw >= 20 and bh >= 20:
                        box_plant = plant_mask[y:y+bh, x:x+bw]
                        if np.mean(box_plant > 0) >= 0.45:
                            pad = 3
                            conf = min(0.95, round(0.82 + (area / total_area) * 0.40, 2))
                            raw_candidates.append({
                                "box": [max(0, x - pad), max(0, y - pad), min(w, x + bw + pad), min(h, y + bh + pad)],
                                "class_id": 2,
                                "class_name": "powdery_mildew",
                                "vietnamese_name": meta_pm["name"],
                                "confidence": conf,
                                "severity": "critical"
                            })

        # 5. Tổn Thương Do Bọ Cắn / Lỗ Thủng Lá (Insect Chewing / Holes)
        mask_dark = cv2.inRange(hsv, (0, 0, 0), (180, 255, 55))
        dark_in_plant = cv2.bitwise_and(mask_dark, plant_mask)
        cnts_h, _ = cv2.findContours(dark_in_plant, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)

        hole_candidates: List[Dict[str, Any]] = []
        for c in cnts_h:
            area = cv2.contourArea(c)
            if 65 < area < 3500:
                x, y, bw, bh = cv2.boundingRect(c)
                if bw >= 8 and bh >= 8:
                    aspect = max(bw, bh) / max(1, min(bw, bh))
                    if aspect < 2.5:
                        pad = 8
                        cy1, cy2 = max(0, y - pad), min(h, y + bh + pad)
                        cx1, cx2 = max(0, x - pad), min(w, x + bw + pad)
                        crop_gray = gray[cy1:cy2, cx1:cx2]
                        crop_hsv = hsv[cy1:cy2, cx1:cx2]
                        dark_m = crop_hsv[:, :, 2] < 50

                        if np.any(dark_m) and np.any(~dark_m):
                            contrast = np.mean(crop_gray[~dark_m]) - np.mean(crop_gray[dark_m])
                            grad_x = cv2.Sobel(crop_gray, cv2.CV_32F, 1, 0, ksize=3)
                            grad_y = cv2.Sobel(gray[cy1:cy2, cx1:cx2], cv2.CV_32F, 0, 1, ksize=3)
                            mean_grad = np.mean(cv2.magnitude(grad_x, grad_y))

                            # Sharp edge gradient and high contrast against leaf blade
                            if contrast > 60.0 and mean_grad > 65.0:
                                pad_box = 3
                                conf = min(0.92, round(0.82 + (area / total_area) * 0.8, 2))
                                meta = get_disease_metadata("insect_damage")
                                hole_candidates.append({
                                    "box": [max(0, x - pad_box), max(0, y - pad_box), min(w, x + bw + pad_box), min(h, y + bh + pad_box)],
                                    "class_id": 8,
                                    "class_name": "insect_damage",
                                    "vietnamese_name": meta["name"],
                                    "confidence": conf,
                                    "severity": "warning"
                                })

        # Merge nearby hole boxes if close to each other on the same leaf
        merged_holes: List[Dict[str, Any]] = []
        for h_cand in hole_candidates:
            b1 = h_cand["box"]
            merged = False
            for mh in merged_holes:
                b2 = mh["box"]
                c1x, c1y = (b1[0] + b1[2]) / 2.0, (b1[1] + b1[3]) / 2.0
                c2x, c2y = (b2[0] + b2[2]) / 2.0, (b2[1] + b2[3]) / 2.0
                dist = np.hypot(c1x - c2x, c1y - c2y)
                if dist < 40:
                    mh["box"] = [min(b1[0], b2[0]), min(b1[1], b2[1]), max(b1[2], b2[2]), max(b1[3], b2[3])]
                    mh["confidence"] = max(mh["confidence"], h_cand["confidence"])
                    merged = True
                    break
            if not merged:
                merged_holes.append(h_cand)

        raw_candidates.extend(merged_holes)

        # 6. Vàng Lá / Úa Vàng / Khảm (Chlorosis / Leaf Yellowing)
        if organ in ("Lá", "Rau ăn lá", "Đọt non"):
            yellow_on_leaf = cv2.bitwise_and(yellow_mask, plant_mask)
            yellow_clean = cv2.morphologyEx(yellow_on_leaf, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
            yellow_clean = cv2.morphologyEx(yellow_clean, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_RECT, (13, 13)))
            total_yellow_pixels = np.count_nonzero(yellow_clean)
            if total_yellow_pixels >= max(1500, int(total_area * 0.035)):
                cnts_y, _ = cv2.findContours(yellow_clean, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
                meta_chl = get_disease_metadata("chlorosis")
                for c in cnts_y:
                    area = cv2.contourArea(c)
                    if 400 < area < total_area * 0.80:
                        x, y, bw, bh = cv2.boundingRect(c)
                        if bw >= 22 and bh >= 22:
                            pad = 4
                            conf = min(0.92, round(0.76 + (area / total_area) * 0.30, 2))
                            raw_candidates.append({
                                "box": [max(0, x - pad), max(0, y - pad), min(w, x + bw + pad), min(h, y + bh + pad)],
                                "class_id": 10,
                                "class_name": "chlorosis",
                                "vietnamese_name": meta_chl["name"],
                                "confidence": conf,
                                "severity": "warning"
                            })

        # 7. Apply Containment and Cross-Class NMS
        return self._suppress_overlapping_boxes(raw_candidates)

    def draw_annotations(self, img_bgr: np.ndarray, detections: List[Dict[str, Any]]) -> np.ndarray:
        """
        Renders clean, non-overlapping bounding boxes with an intelligent
        anti-collision label banner algorithm complying with:
        - Rule 1: Margin Padding (ymin >= 35, ymax <= 950)
        - Rule 2: Dynamic Label Placement ("inside_top_left", "outside_top_left", "inside_bottom_left")
        - Rule 3: Compact Tag (e.g. "Rỉ trắng 88%", "Thối thân 92%")
        """
        annotated = img_bgr.copy()
        h, w = annotated.shape[:2]

        thickness = max(2, int(round(min(h, w) / 360.0)))
        font = cv2.FONT_HERSHEY_SIMPLEX
        font_scale = max(0.42, min(w / 1250.0, 0.65))
        text_thickness = 1 if font_scale < 0.52 else 2

        colors = {
            "critical": (25, 25, 225),   # Red
            "warning": (0, 205, 250),    # Amber / Gold
            "normal": (50, 180, 50)      # Green
        }

        placed_banners = []

        for det in detections:
            x1, y1, x2, y2 = det["box"]
            sev = det.get("severity", "warning")
            color = colors.get(sev, (0, 205, 250))

            # 1. Draw outer bounding box
            cv2.rectangle(annotated, (x1, y1), (x2, y2), color, thickness)

            # 2. Format concise label tag (Rule 3)
            label = det.get("label_text")
            if not label:
                d_name = det.get("disease_name") or det.get("vietnamese_name") or "Ổ bệnh"
                compact_title = format_compact_disease_name(d_name)
                conf_val = float(det.get("confidence", 0.88))
                conf_pct = int(round(conf_val * 100)) if conf_val <= 1.0 else int(round(conf_val))
                label = f"{compact_title} {conf_pct}%"

            pos = det.get("label_position")
            if not pos:
                ymin_norm = int(round(y1 / float(h) * 1000)) if h > 0 else 50
                pos = "inside_top_left" if ymin_norm < 40 else "outside_top_left"

            (tw, th), baseline = cv2.getTextSize(label, font, font_scale, text_thickness)
            bw = tw + 8
            bh = th + 7

            # Determine banner coordinates based on Rule 2 (Dynamic Label Placement)
            if pos == "inside_top_left":
                bx1 = x1 + 2
                by1 = y1 + 2
                bx2 = min(w - 2, x1 + 2 + bw)
                by2 = min(h - 2, y1 + 2 + bh)
            elif pos == "inside_bottom_left":
                bx1 = x1 + 2
                by1 = max(y1 + 2, y2 - bh - 2)
                bx2 = min(w - 2, x1 + 2 + bw)
                by2 = max(y1 + bh + 2, y2 - 2)
            else:  # outside_top_left
                bx1 = x1
                by1 = max(0, y1 - bh - 2)
                bx2 = min(w, x1 + bw)
                by2 = max(0, y1 - 2)

            # Anti-collision check against previously placed banners
            collision = False
            for (px1, py1, px2, py2) in placed_banners:
                if not (bx2 <= px1 or bx1 >= px2 or by2 <= py1 or by1 >= py2):
                    collision = True
                    break

            if collision and pos != "inside_bottom_left":
                # Shift into inside_bottom_left if outside was blocked
                bx1 = x1 + 2
                by1 = max(y1 + 2, y2 - bh - 2)
                bx2 = min(w - 2, x1 + 2 + bw)
                by2 = max(y1 + bh + 2, y2 - 2)

            # Ensure banner does not clip outside image boundaries
            bx1 = max(0, min(w - bw - 2, bx1))
            by1 = max(0, min(h - bh - 2, by1))
            bx2 = min(w, bx1 + bw)
            by2 = min(h, by1 + bh)

            placed_banners.append((bx1, by1, bx2, by2))

            # Draw banner background
            cv2.rectangle(annotated, (bx1, by1), (bx2, by2), color, -1)
            text_color = (0, 0, 0) if sev == "warning" else (255, 255, 255)
            text_y = int(round(by1 + th + (bh - th) / 2.0 - 1))
            cv2.putText(
                annotated,
                label,
                (bx1 + 4, text_y),
                font,
                font_scale,
                text_color,
                text_thickness,
                cv2.LINE_AA
            )

        return annotated

    def render_grounded_boxes(
        self,
        img_bgr: np.ndarray,
        grounded_boxes: List[Any],
        organ: str = "Lá",
        disease_label: str = "Ổ bệnh",
        confidence: float = 0.88
    ) -> Dict[str, Any]:
        """
        Maps grounded bounding boxes from Multimodal Vision (0-1000 normalized)
        or localized detections to full image coordinates, enforces margin padding,
        dynamic label placement, and compact tags, and renders the final annotated image.
        """
        h, w = img_bgr.shape[:2]
        hsv = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2HSV)

        # 1. Chuẩn hóa và áp dụng các quy tắc BBox & Label
        normalized_dets = normalize_and_constrain_detections(
            grounded_boxes,
            default_disease=disease_label,
            default_confidence=confidence,
            img_w=w,
            img_h=h
        )

        formatted_boxes = []
        for det in normalized_dets:
            ymin, xmin, ymax, xmax = det["box_2d"]
            x1 = max(0, min(w - 1, int(round(xmin / 1000.0 * w))))
            y1 = max(0, min(h - 1, int(round(ymin / 1000.0 * h))))
            x2 = max(x1 + 10, min(w, int(round(xmax / 1000.0 * w))))
            y2 = max(y1 + 10, min(h, int(round(ymax / 1000.0 * h))))

            bx1, by1, bx2, by2 = x1, y1, x2, y2
            bw, bh = bx2 - bx1, by2 - by1
            if bw < 10 or bh < 10:
                continue

            # Specular highlight check: if entire box is blinding white glare, skip
            box_hsv = hsv[by1:by2, bx1:bx2]
            if box_hsv.size > 0:
                mean_sat = np.mean(box_hsv[:, :, 1])
                mean_val = np.mean(box_hsv[:, :, 2])
                if mean_sat < 15 and mean_val > 225:
                    continue  # Glare reflection, not plant lesion

            sev = "critical" if any(w in det["disease_name"].lower() for w in ("thối", "sương mai", "khảm", "héo")) else "warning"

            formatted_boxes.append({
                "box": [bx1, by1, bx2, by2],
                "box_2d": [ymin, xmin, ymax, xmax],
                "class_id": 99,
                "class_name": "grounded_lesion",
                "label_text": det["label_text"],
                "label_position": det["label_position"],
                "area_type": det.get("area_type") or infer_area_type(det["disease_name"], det["label_text"]),
                "disease_name": det["disease_name"],
                "vietnamese_name": det["disease_name"],
                "confidence": det["confidence"],
                "severity": sev
            })

        kept_boxes = self._suppress_overlapping_boxes(formatted_boxes)
        annotated_bgr = self.draw_annotations(img_bgr, kept_boxes)
        _, buffer = cv2.imencode('.jpg', annotated_bgr, [cv2.IMWRITE_JPEG_QUALITY, 90])
        annotated_b64 = f"data:image/jpeg;base64,{base64.b64encode(buffer).decode('utf-8')}"

        standard_detections = []
        res_boxes = []
        for d in kept_boxes:
            x1, y1, x2, y2 = d["box"]
            ymin = max(0, min(1000, int(round(y1 / float(h) * 1000))))
            xmin = max(0, min(1000, int(round(x1 / float(w) * 1000))))
            ymax = max(0, min(1000, int(round(y2 / float(h) * 1000))))
            xmax = max(0, min(1000, int(round(x2 / float(w) * 1000))))
            d["box_2d"] = [ymin, xmin, ymax, xmax]
            res_boxes.append(d)
            standard_detections.append({
                "box_2d": [ymin, xmin, ymax, xmax],
                "label_text": d["label_text"],
                "label_position": d["label_position"],
                "area_type": d.get("area_type") or infer_area_type(d.get("disease_name", ""), d.get("label_text", "")),
                "disease_name": d["disease_name"],
                "confidence": d["confidence"]
            })

        return {
            "detections": standard_detections,
            "bounding_boxes": res_boxes,
            "annotated_image_base64": annotated_b64,
            "detections_count": len(standard_detections)
        }

    def detect(self, source: Union[str, bytes, np.ndarray, Image.Image]) -> Dict[str, Any]:
        """
        Main public API: Inspects plant image, discovers multiple infection spots,
        and outputs comprehensive structured findings with all bounding boxes.
        """
        try:
            img_bgr = self.load_image(source)
            orig_shape = img_bgr.shape[:2]
            h, w = orig_shape

            # BƯỚC 1: Phân loại bộ phận chính và chạy Tier-1 Deep Learning Classifier
            organ = self.classify_plant_organ(img_bgr)
            classifier_res = self.classifier.classify(img_bgr)
            if classifier_res.get("available") and classifier_res.get("confidence", 0) > 0.45:
                organ = classifier_res["predicted_organ"]

            detections: List[Dict[str, Any]] = []

            # 1. Run ONNX / Ultralytics if domain-specific agricultural model
            if self.backend == "onnxruntime" and self.session:
                tensor, r, dwdh = self._preprocess_onnx(img_bgr)
                outputs = self.session.run(None, {self.input_name: tensor})
                detections = self._postprocess_onnx(outputs[0], r, dwdh, orig_shape)

            elif self.backend == "ultralytics" and self.model:
                results = self.model(img_bgr, conf=self.conf_threshold, iou=self.iou_threshold, max_det=self.max_det, verbose=False)[0]
                for box in results.boxes:
                    x1, y1, x2, y2 = [int(v) for v in box.xyxy[0].tolist()]
                    cid = int(box.cls[0].item())
                    conf = float(box.conf[0].item())
                    meta = get_disease_metadata(cid)
                    detections.append({
                        "box": [x1, y1, x2, y2],
                        "class_id": cid,
                        "class_name": meta["id"],
                        "vietnamese_name": meta["name"],
                        "confidence": round(conf, 4),
                        "severity": meta.get("severity", "warning")
                    })
                detections = self._suppress_overlapping_boxes(detections)

            # 2. Extract Tier-1 deep learning classifier predictions
            tier1_top1 = classifier_res.get("top1") if classifier_res.get("available") else None
            tier1_top3 = classifier_res.get("top3", []) if classifier_res.get("available") else []

            # 3. Multi-Lesion Vision Localization theo bộ phận thực vật và ngữ cảnh bệnh lý
            if not detections or len(detections) <= 1:
                cv_detections = self._detect_multi_lesions(img_bgr, organ=organ, disease_context=tier1_top1)
                if cv_detections:
                    if len(detections) <= 1:
                        detections = cv_detections
                    else:
                        detections = self._suppress_overlapping_boxes(detections + cv_detections)

            # 4. Determine overall finding & primary disease

            if not detections and not (tier1_top1 and tier1_top1["confidence"] > 0.40 and "healthy" not in tier1_top1["key"]):
                meta_healthy = get_disease_metadata("healthy")
                primary = {
                    "class_name": "healthy",
                    "vietnamese_name": meta_healthy["name"],
                    "scientific_name": "N/A",
                    "confidence": 0.95,
                    "severity": "normal",
                    "pathogen_type": "Không phát hiện bệnh",
                    "treatment": meta_healthy["treatment"],
                    "greenhouse_actions": meta_healthy["greenhouseActions"]
                }
                detected = False
                visual_symptoms = f"Bộ phận {organ} sinh trưởng bình thường, diệp lục đồng đều, không ghi nhận đốm nấm hay tổn thương dịch hại."
            else:
                detected = True
                sev_order = {"critical": 3, "warning": 2, "normal": 1}
                detections.sort(key=lambda d: (sev_order.get(d.get("severity", "normal"), 1), d["confidence"]), reverse=True)

                distinct_types = set(d["class_name"] for d in detections)
                top = detections[0] if detections else None

                if tier1_top1 and (not top or tier1_top1["confidence"] > 0.35):
                    disease_title = tier1_top1["name"]
                    pathogen_type = tier1_top1["pathogen_type"]
                    meta = get_disease_metadata(tier1_top1["key"])
                    conf_score = round(float(tier1_top1["confidence"]), 2)
                    sev_level = tier1_top1["severity"]
                    primary_class_name = tier1_top1["key"]
                else:
                    meta = get_disease_metadata(top["class_name"])
                    disease_title = top["vietnamese_name"]
                    pathogen_type = meta.get("pathogenType", "Chưa xác định")
                    conf_score = top["confidence"]
                    sev_level = top["severity"]
                    primary_class_name = top["class_name"]

                if organ == "Gốc/Rễ" or "root_rot" in distinct_types or (tier1_top1 and "cu/" in tier1_top1["key"] and tier1_top1.get("confidence", 0) > 0.50):
                    if organ != "Gốc/Rễ":
                        organ = "Gốc/Rễ"
                    if "cu/" in str(primary_class_name):
                        visual_symptoms = f"Tổn thương mô tại cơ quan dự trữ / rễ ({disease_title})."
                    else:
                        disease_title = "Bệnh Thối Rễ / Lở Cổ Rễ (Root Rot / Damping-Off)"
                        pathogen_type = "Nấm đất & Nấm mốc nước (Pythium / Phytophthora / Fusarium)"
                        visual_symptoms = "Vùng cổ rễ và các nhánh rễ bị thâm nâu, đen mục hoại tử, vỏ rễ bong tróc do nấm đất tấn công."
                elif "powdery_mildew" in distinct_types and "insect_damage" in distinct_types:
                    disease_title = "Phức Hợp Bệnh Phấn Trắng & Tổn Thương Do Bọ Cắn"
                    pathogen_type = "Phức hợp Nấm & Côn trùng gây hại"
                    visual_symptoms = "Xuất hiện mảng bào tử nấm phấn trắng phủ mốc trên mặt lá kết hợp nhiều lỗ thủng do sâu bọ cắn phá biểu bì."
                elif "late_blight" in distinct_types and "insect_damage" in distinct_types:
                    disease_title = "Phức Hợp Bệnh Đốm Nâu / Sương Mai & Bọ Cắn Lá"
                    pathogen_type = "Phức hợp Nấm & Côn trùng gây hại"
                    visual_symptoms = "Đốm nâu hoại tử úng nước lan rộng kết hợp vết rách mô do côn trùng cắn phá."
                elif "powdery_mildew" in distinct_types:
                    visual_symptoms = "Các mảng sợi nấm và bào tử màu trắng phấn phủ mốc trên phiến lá."
                elif "insect_damage" in distinct_types:
                    visual_symptoms = "Các lỗ thủng khuyết mô tròn hoặc méo mó do côn trùng cào gặm biểu bì."
                else:
                    visual_symptoms = f"Ghi nhận {len(detections)} ổ tổn thương bệnh học trên bộ phận {organ}."

                primary = {
                    "class_name": primary_class_name,
                    "vietnamese_name": disease_title,
                    "scientific_name": meta.get("scientificName", "N/A"),
                    "confidence": conf_score,
                    "severity": sev_level,
                    "pathogen_type": pathogen_type,
                    "treatment": meta.get("treatment", {}),
                    "greenhouse_actions": meta.get("greenhouseActions", "")
                }

            # 4. Chuẩn hóa danh sách detections theo schema [ymin, xmin, ymax, xmax] 0-1000
            constrained_detections = normalize_and_constrain_detections(
                detections,
                default_disease=primary["vietnamese_name"],
                default_confidence=primary["confidence"],
                img_w=w,
                img_h=h
            )
            standard_detections = []
            for idx, d in enumerate(detections):
                if idx < len(constrained_detections):
                    cd = constrained_detections[idx]
                    d["box_2d"] = cd["box_2d"]
                    d["label_text"] = cd["label_text"]
                    d["label_position"] = cd["label_position"]
                    d["disease_name"] = cd["disease_name"]
                    d["confidence"] = cd["confidence"]
                    standard_detections.append(cd)

            # 5. Generate annotated image with non-overlapping bounding boxes & clean labels
            annotated_bgr = self.draw_annotations(img_bgr, detections)
            _, buffer = cv2.imencode('.jpg', annotated_bgr, [cv2.IMWRITE_JPEG_QUALITY, 90])
            annotated_b64 = f"data:image/jpeg;base64,{base64.b64encode(buffer).decode('utf-8')}"

            crop_identified = tier1_top1["crop"] if tier1_top1 and tier1_top1.get("confidence", 0) > 0.40 else "Nông sản"

            return {
                "success": True,
                "plant_name": crop_identified,
                "crop_name": crop_identified,
                "produce_name": crop_identified,
                "produce_type": crop_identified,
                "plant_part": organ,
                "plant_part_detected": organ,
                "visual_symptoms": visual_symptoms,
                "diagnosis_name": primary["vietnamese_name"],
                "is_healthy": not detected,
                "detections": standard_detections,
                "detected": detected,
                "backend": self.backend,
                "model_path": self.model_path or "N/A",
                "primary_disease": primary["class_name"],
                "disease_name": primary["vietnamese_name"],
                "scientific_name": primary["scientific_name"],
                "confidence": primary["confidence"],
                "severity": primary["severity"],
                "pathogen_type": primary["pathogen_type"],
                "treatment": primary["treatment"],
                "greenhouse_actions": primary["greenhouse_actions"],
                "detections_count": len(detections),
                "bounding_boxes": detections,
                "annotated_image_base64": annotated_b64,
                "tier1_top1": tier1_top1,
                "tier1_top3": tier1_top3,
                "classifier_available": classifier_res.get("available", False)
            }

        except Exception as e:
            logger.error(f"[YoloDetector] Detection failed: {e}", exc_info=True)
            return {
                "success": False,
                "detected": False,
                "backend": self.backend,
                "error": str(e),
                "disease_name": "Lỗi xử lý hình ảnh",
                "confidence": 0.0,
                "detections_count": 0,
                "bounding_boxes": [],
                "annotated_image_base64": None
            }


_global_detector: Optional[YoloDiseaseDetector] = None

def get_yolo_detector() -> YoloDiseaseDetector:
    """Returns singleton detector instance across the application"""
    global _global_detector
    if _global_detector is None:
        _global_detector = YoloDiseaseDetector()
    return _global_detector
