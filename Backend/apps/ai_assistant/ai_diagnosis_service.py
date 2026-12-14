import os
import re
import json
import base64
import logging
import requests
from dotenv import load_dotenv

from common.yolo_detector import (
    get_yolo_detector,
    normalize_and_constrain_detections,
    format_compact_disease_name
)

load_dotenv()
logger = logging.getLogger(__name__)

def categorize_pathogen_issue(text: str) -> str:
    """Phân loại tác nhân toàn diện: Côn trùng gây hại | Sinh lý / Dinh dưỡng | Virus | Nấm/Vi khuẩn"""
    t = (text or "").lower()
    if any(k in t for k in ["khỏe mạnh", "không phát hiện", "bình thường", "xanh tốt"]):
        return "Sinh trưởng bình thường"
    if any(k in t for k in ["bọ", "sâu", "nhện", "ruồi", "chích hút", "rầy", "bọ trĩ", "bọ xít", "côn trùng", "gặm nhấm"]):
        return "Côn trùng gây hại"
    if any(k in t for k in ["thiếu", "sinh lý", "canxi", "bo", "dinh dưỡng", "thụ phấn", "cháy nắng", "nhiệt độ", "nứt", "teo tóp", "hóa bần"]):
        return "Sinh lý / Dinh dưỡng"
    if any(k in t for k in ["khảm", "xoăn", "virus", "chùn đọt", "lá nhỏ"]):
        return "Virus"
    return "Nấm/Vi khuẩn"


def build_comprehensive_pathology_dict(data: dict, default_crop: str = "", default_symptoms: str = "") -> dict:
    """
    Xây dựng đầu ra bệnh học toàn diện chuẩn hóa theo yêu cầu người dùng:
    - host_plant: { name, part_analyzed, identification_confidence }
    - health_status: 'Bất thường / Có triệu chứng hại' | 'Khỏe mạnh'
    - diagnosis: { primary_issue, category, possible_causes, confidence_score }
    - detailed_observations: [...]
    - recommended_actions: [...]
    """
    # 1. Host Plant
    raw_hp = data.get("host_plant", {})
    crop_name = (
        raw_hp.get("name")
        or data.get("plant_name")
        or data.get("crop_name")
        or default_crop
        or "Cây trồng nông nghiệp"
    )
    part_analyzed = (
        raw_hp.get("part_analyzed")
        or data.get("plant_part")
        or "Quả và Lá đi kèm"
    )
    hp_conf = raw_hp.get("identification_confidence")
    if hp_conf is None:
        pconf = data.get("produce_confidence") or data.get("crop_confidence") or 0.95
        hp_conf = int(round(float(pconf) * 100)) if float(pconf) <= 1.0 else int(pconf)

    host_plant = {
        "name": crop_name,
        "part_analyzed": part_analyzed,
        "identification_confidence": hp_conf
    }

    # 2. Health status (Chỉ trả về 'Khỏe mạnh' khi cả quả và lá đều hoàn hảo, 'Chưa xác định' khi không đủ tin cậy)
    raw_status = data.get("health_status")
    detected = bool(data.get("detected", False))
    diag_status = data.get("diagnosis_status", "confirmed")
    raw_dets = data.get("detections")
    if raw_dets is None:
        raw_dets = data.get("bounding_boxes", [])

    if diag_status == "invalid_image":
        health_status = "Ảnh không hợp lệ (Không phải cây trồng)"
    elif diag_status == "uncertain":
        health_status = "Chưa xác định rõ (Cần ảnh rõ nét hơn)"
    elif raw_status and "khỏe" in str(raw_status).lower() and not detected:
        health_status = "Khỏe mạnh"
    elif data.get("is_healthy", False) and not detected:
        health_status = "Khỏe mạnh"
    elif not detected and not raw_dets:
        health_status = "Khỏe mạnh" if diag_status == "confirmed" else "Chưa xác định rõ (Cần ảnh rõ nét hơn)"
    else:
        health_status = "Bất thường / Có triệu chứng hại"

    # 3. Diagnosis
    raw_diag = data.get("diagnosis", {})
    raw_primary = raw_diag.get("primary_issue") if isinstance(raw_diag, dict) else None
    if detected and raw_primary and "khỏe" in str(raw_primary).lower():
        raw_primary = None

    if diag_status == "invalid_image":
        primary_issue = data.get("disease_name") or raw_primary or "Không phải ảnh cây trồng"
    elif health_status == "Chưa xác định rõ (Cần ảnh rõ nét hơn)":
        primary_issue = data.get("disease_name") or "Chưa xác định rõ sâu bệnh (Cần ảnh rõ nét hơn)"
    elif health_status == "Khỏe mạnh":
        primary_issue = "Cây trồng phát triển khỏe mạnh"
    else:
        primary_issue = (
            data.get("disease_name")
            or raw_primary
            or "Tổn thương bất thường trên nông sản"
        )
    
    raw_category = raw_diag.get("category") or data.get("pathogen_type") or ""
    if diag_status == "invalid_image":
        category = "Không phải cây trồng"
    elif health_status == "Chưa xác định rõ (Cần ảnh rõ nét hơn)":
        category = "Chưa xác định - Cần theo dõi thêm"
    elif health_status == "Khỏe mạnh":
        category = "Sinh trưởng bình thường"
    elif raw_category in ["Côn trùng gây hại", "Sinh lý / Dinh dưỡng", "Virus", "Nấm/Vi khuẩn"]:
        category = raw_category
    else:
        category = categorize_pathogen_issue(raw_category + " " + primary_issue)

    # Tách phần ghép "/ Rối loạn sinh lý" ra khỏi tên bệnh chính nếu tác nhân chính đã xác định là bệnh truyền nhiễm/côn trùng
    if category in ["Virus", "Nấm/Vi khuẩn", "Côn trùng gây hại"] and "/" in primary_issue:
        parts = [p.strip() for p in primary_issue.split("/")]
        filtered_parts = [
            p for p in parts
            if not any(kw in p.lower() for kw in ("rối loạn sinh lý", "sinh lý", "thiếu dinh dưỡng"))
        ]
        removed_parts = [p for p in parts if p not in filtered_parts]
        if filtered_parts:
            primary_issue = " / ".join(filtered_parts)
            if removed_parts:
                diffs = data.get("differential_diagnoses") or []
                existing_names = {str(d.get("disease", "")).lower() for d in diffs if isinstance(d, dict)}
                for rp in removed_parts:
                    if rp.lower() not in existing_names:
                        diffs.append({
                            "disease": rp,
                            "reason": "Triệu chứng biến màu/biến dạng lá có thể gần giống với rối loạn dinh dưỡng hoặc sinh lý, cần đối chiếu thêm điều kiện đất và phân bón."
                        })
                data["differential_diagnoses"] = diffs

    possible_causes = raw_diag.get("possible_causes", [])
    if not possible_causes:
        if diag_status == "invalid_image":
            possible_causes = [
                "Hình ảnh tải lên không chứa mẫu cây trồng, lá hoặc nông sản hợp lệ để phân tích bệnh học"
            ]
        elif health_status == "Chưa xác định rõ (Cần ảnh rõ nét hơn)":
            possible_causes = [
                "Hình ảnh chưa đủ sắc nét hoặc góc chụp chưa bao quát rõ tổn thương bệnh học",
                "Cần vệ sinh bề mặt lá/quả và chụp lại dưới ánh sáng ban ngày rõ nét"
            ]
        elif health_status == "Khỏe mạnh":
            possible_causes = ["Không ghi nhận mầm bệnh, côn trùng chích hút hay rối loạn dinh dưỡng nguy hiểm"]
        elif category == "Côn trùng gây hại":
            possible_causes = [
                "Bọ trĩ / bọ xít chích hút quả non làm vỏ chai sần, ngừng lớn",
                "Tổn thương cơ giới / sâu cắn phá trên phiến lá và cuống quả"
            ]
        elif category == "Sinh lý / Dinh dưỡng":
            possible_causes = [
                "Thiếu hụt vi lượng Bo / Canxi gây teo tóp, dị dạng đầu quả",
                "Điều kiện thụ phấn kém hoặc mất cân bằng nước trong mô quả"
            ]
        elif category == "Virus":
            possible_causes = [
                "Nhiễm virus khảm hoặc xoăn lá lây lan qua côn trùng môi giới (bọ trĩ, bọ phấn)"
            ]
        else:
            possible_causes = [
                f"Nhiễm nấm hoặc vi khuẩn gây hại ({primary_issue})"
            ]

    diag_conf = raw_diag.get("confidence_score")
    if diag_conf is None:
        cval = data.get("confidence") or 0.88
        diag_conf = int(round(float(cval) * 100)) if float(cval) <= 1.0 else int(cval)

    diagnosis = {
        "primary_issue": primary_issue,
        "category": category,
        "possible_causes": possible_causes,
        "confidence_score": diag_conf
    }

    # 4. Detailed observations (Tiêu chí đánh giá hình thái quả & ngữ cảnh cành lá)
    detailed_obs = data.get("detailed_observations") or data.get("symptoms_observed") or data.get("observed_symptoms", [])
    if not detailed_obs:
        if health_status == "Khỏe mạnh":
            detailed_obs = ["Quả non căng mọng, màu sắc tươi sáng, cành lá xanh tốt đồng đều không có dấu hiệu cắn phá"]
        else:
            detailed_obs = [
                f"Ghi nhận triệu chứng: {default_symptoms or 'Quả còi cọc, vỏ xơ cứng, gồ ghề và xỉn màu'}",
                "Quan sát lá cành đi kèm phát hiện dấu hiệu tổn thương cơ học hoặc côn trùng gặm nhấm"
            ]

    # 5. Recommended actions
    rec_actions = data.get("recommended_actions", [])
    if not rec_actions:
        treat = data.get("treatment", {})
        org = treat.get("organic") if isinstance(treat, dict) else ""
        gh = data.get("greenhouse_actions") or ""
        if org:
            rec_actions.append(org)
        if gh:
            rec_actions.append(gh)
        if not rec_actions:
            if category == "Côn trùng gây hại":
                rec_actions = ["Kiểm tra bẫy dính màu vàng/xanh để theo dõi bọ trĩ, bọ xít; phun chế phẩm sinh học dầu neem hoặc vi sinh BT; cắt bỏ quả dị dạng."]
            elif category == "Sinh lý / Dinh dưỡng":
                rec_actions = ["Phun bổ sung phân bón lá giàu Bo và Canxi hữu cơ; cân bằng tưới tiêu và độ ẩm nhà kính; thụ phấn bổ sung khi hoa nở rộ."]
            elif category == "Virus":
                rec_actions = ["Nhổ bỏ và tiêu hủy cây bệnh tránh lây lan; phun thuốc trừ bọ trĩ, bọ phấn môi giới truyền bệnh."]
            else:
                rec_actions = ["Vệ sinh đồng ruộng, cắt tỉa cành lá thông thoáng và cách ly nguồn bệnh."]

    # 6. Detections (Bounding Boxes & Area Types)
    raw_dets = data.get("detections")
    if raw_dets is None:
        raw_dets = data.get("bounding_boxes", [])

    if health_status == "Khỏe mạnh":
        data["detections"] = []
        data["bounding_boxes"] = []
        data["detections_count"] = 0
    elif raw_dets:
        from common.yolo_detector.detector import normalize_and_constrain_detections
        cleaned_dets = normalize_and_constrain_detections(
            raw_dets,
            default_disease=diagnosis["primary_issue"],
            default_confidence=diagnosis["confidence_score"] / 100.0
        )
        data["detections"] = cleaned_dets
        data["bounding_boxes"] = cleaned_dets
        data["detections_count"] = len(cleaned_dets)
    else:
        data["detections"] = []
        data["bounding_boxes"] = []
        data["detections_count"] = 0

    # Đồng bộ vào từ điển kết quả
    data["host_plant"] = host_plant
    data["health_status"] = health_status
    data["diagnosis"] = diagnosis
    data["detailed_observations"] = detailed_obs
    data["recommended_actions"] = rec_actions

    # Đảm bảo tương thích ngược (Backward Compatibility)
    data["plant_name"] = host_plant["name"]
    data["crop_name"] = host_plant["name"]
    data["plant_part"] = host_plant["part_analyzed"]
    data["disease_name"] = diagnosis["primary_issue"]
    data["diagnosis_name"] = diagnosis["primary_issue"]
    data["pathogen_type"] = diagnosis["category"]
    data["confidence"] = diagnosis["confidence_score"] / 100.0
    data["confidence_score"] = diagnosis["confidence_score"]
    data["primary_issue"] = diagnosis["primary_issue"]
    data["is_healthy"] = (health_status == "Khỏe mạnh")
    data["detected"] = (health_status == "Bất thường / Có triệu chứng hại")
    data["diagnosis_status"] = "uncertain" if "Chưa xác định" in health_status else ("confirmed" if data["is_healthy"] or data["detected"] else "uncertain")
    data["symptoms_observed"] = detailed_obs

    return data


# Cơ sở tri thức bệnh học cây trồng nhà kính chuẩn hóa (Agricultural Knowledge Base)
def _init_agricultural_knowledge_base():
    """Khởi tạo từ điển tri thức chuyên gia chuẩn hóa đầy đủ 48 lớp bệnh học từ dataset"""
    base_kb = [
        {
            "key": "la/tomato/early_blight",
            "name": "Bệnh Cháy Lá Sớm (Đốm Vòng - Early Blight)",
            "scientificName": "Alternaria solani",
            "crop": "Cà chua",
            "pathogenType": "Nấm (Fungal)",
            "keySymptoms": [
                "đốm nâu đen có các vân tròn đồng tâm đặc trưng như hình bia bắn",
                "quầng vàng chlorotic halo bao quanh vết hoại tử",
                "lá già phía gốc bị cháy khô giòn và rụng sớm",
                "cháy khô mép lá và hoại tử phiến lá khô giòn",
                "vết loét khô màu nâu sẫm trên cành thân"
            ],
            "severity": "critical",
            "growthStatus": "poor",
            "pestStatus": "high",
            "treatment": {
                "organic": "🌱 Tỉa sạch toàn bộ lá già phía dưới chớm cháy khô đem đốt xa vườn. Phun nấm đối kháng Trichoderma harzianum hoặc chế phẩm sinh học Nano Bạc Đồng định kỳ 7 ngày/lần.",
                "chemical": "💊 Phun luân phiên hoạt chất đặc trị nấm Alternaria: Difenoconazole (Score 250EC) hoặc Azoxystrobin (Amistar 250SC) liều nhẹ dập tắt mầm bệnh."
            },
            "greenhouseActions": "💧 Chuyển sang tưới nhỏ giọt sát gốc, tuyệt đối không tưới phun mưa làm ướt tán lá lúc chiều tối. Giữ khoảng cách thông thoáng giữa các chậu cây.",
            "summaryMessage": "Phát hiện bệnh cháy lá sớm đốm vòng (Alternaria solani). Cần tỉa bỏ ngay lá già khô cháy và phun chế phẩm sinh học bảo vệ tầng lá non! 🍅🛡️"
        },
        {
            "key": "la/tomato/late_blight",
            "name": "Bệnh Mốc Sương / Sương Mai (Late Blight)",
            "scientificName": "Phytophthora infestans",
            "crop": "Cà chua",
            "pathogenType": "Nấm mốc nước (Oomycete)",
            "keySymptoms": [
                "đốm nâu đen úng nước sũng mềm ở mép hoặc chóp lá",
                "mặt dưới lá có lớp mốc tơ nấm trắng xốp mỏng khi trời ẩm",
                "vết thâm đen úng nước lan nhanh trên thân cành",
                "thối quả màu nâu tối cứng chắc bề mặt gồ ghề"
            ],
            "severity": "critical",
            "growthStatus": "poor",
            "pestStatus": "high",
            "treatment": {
                "organic": "🌱 Cắt tỉa ngay những cành lá chớm đốm thâm úng nước đem tiêu hủy. Phun dung dịch Booc-đô 1% hoặc nano đồng bao phủ tán lá.",
                "chemical": "💊 Sử dụng hoạt chất Metalaxyl-M (Ridomil Gold 68WG), Cymoxanil hoặc Mancozeb theo đúng liều lượng chỉ dẫn VietGAP."
            },
            "greenhouseActions": "🌬️ Bật quạt đối lưu và mở thông gió để hạ độ ẩm nhà kính xuống dưới 75%. Tạm ngưng phun sương tạo ẩm.",
            "summaryMessage": "Bệnh mốc sương sương mai (Phytophthora) phát triển rất nhanh trong môi trường ẩm. Cần hạ ẩm độ nhà kính và xử lý ngay! 🍅💧"
        },
        {
            "key": "la/tomato/septoria_leaf_spot",
            "name": "Bệnh Đốm Mắt Cua (Septoria Leaf Spot)",
            "scientificName": "Septoria lycopersici",
            "crop": "Cà chua",
            "pathogenType": "Nấm (Fungal)",
            "keySymptoms": [
                "nhiều đốm nhỏ 2-3mm tâm xám trắng rìa nâu sẫm",
                "ở giữa tâm đốm có các chấm đen li ti là ổ bào tử nấm",
                "đốm chi chít làm lá vàng úa và rụng trơ cành từ dưới lên"
            ],
            "severity": "critical",
            "growthStatus": "poor",
            "pestStatus": "high",
            "treatment": {
                "organic": "🌱 Cắt tỉa cành sát gốc, dọn sạch tàn dư lá rụng dưới mặt đất. Phun xịt dung dịch nano bạc đồng sinh học.",
                "chemical": "💊 Phun Chlorothalonil hoặc Mancozeb luân phiên Copper Hydroxide."
            },
            "greenhouseActions": "🪴 Vệ sinh nền nhà kính, phủ màng bạt phủ nông nghiệp tránh đất bắn lên lá.",
            "summaryMessage": "Bệnh đốm mắt cua làm rụng lá nhanh. Hãy tỉa thoáng gốc và phun phòng vệ sinh học! 🍅🌿"
        },
        {
            "key": "la/tomato/bacterial_spot",
            "name": "Bệnh Đốm Vi Khuẩn Hại Lá (Bacterial Spot)",
            "scientificName": "Xanthomonas campestris pv. vesicatoria",
            "crop": "Cà chua / Ớt chuông",
            "pathogenType": "Vi khuẩn (Bacterial)",
            "keySymptoms": [
                "đốm nhỏ hình dạng góc cạnh sũng nước màu nâu đen",
                "viền quầng vàng sáng rực bao quanh vết đốm",
                "phiến lá rách nát thủng lỗ chỗ khi đốm khô",
                "đốm sần sùi có vảy trên quả non"
            ],
            "severity": "critical",
            "growthStatus": "poor",
            "pestStatus": "high",
            "treatment": {
                "organic": "🌱 Nhổ tiêu hủy cành lá nhiễm nặng. Phun chế phẩm vi sinh đối kháng Bacillus subtilis.",
                "chemical": "💊 Phun luân phiên kháng sinh Kasugamycin (Kasumin 2SL) kết hợp Copper Oxychloride."
            },
            "greenhouseActions": "🚪 Hạn chế công nhân chạm tay vào cây khi lá còn ướt sương để tránh lây nhiễm chéo.",
            "summaryMessage": "Đốm vi khuẩn lây lan mạnh qua giọt nước. Tránh làm ướt lá và phun gốc đồng sát khuẩn! 🍅🔬"
        },
        {
            "key": "la/tomato/leaf_mold",
            "name": "Bệnh Mốc Lá Cà Chua (Tomato Leaf Mold)",
            "scientificName": "Passalora fulva (Cladosporium)",
            "crop": "Cà chua",
            "pathogenType": "Nấm (Fungal)",
            "keySymptoms": [
                "mặt trên lá xuất hiện các vệt màu vàng nhạt ranh giới mờ",
                "mặt dưới lá tương ứng phủ lớp nấm mốc như nhung màu nâu oliu hoặc xám tro",
                "lá bị cuộn lại khô héo dần"
            ],
            "severity": "warning",
            "growthStatus": "average",
            "pestStatus": "medium",
            "treatment": {
                "organic": "Tỉa bớt lá già, tạo khoảng cách thông thoáng đón nắng.",
                "chemical": "Phun Difenoconazole hoặc chế phẩm đồng sinh học."
            },
            "greenhouseActions": "Giảm độ ẩm không khí nhà kính xuống dưới 80%, tăng quạt thông gió.",
            "summaryMessage": "Mốc lá cà chua xuất hiện do độ ẩm cao. Hãy thông gió và tỉa thoáng tán cây! 🍅☀️"
        },
        {
            "key": "la/tomato/yellow_leaf_curl",
            "name": "Bệnh Xoăn Vàng Lá Do Virus (TYLCV)",
            "scientificName": "Begomovirus (TYLCV)",
            "crop": "Cà chua",
            "pathogenType": "Virus",
            "keySymptoms": [
                "lá đọt ngọn non bị co rút quăn queo hướng lên trên như lòng thuyền",
                "mép lá vàng rực phiến lá nhỏ giòn",
                "chồi ngọn chùn lại cây còi cọc không phát triển hoa quả"
            ],
            "severity": "critical",
            "growthStatus": "poor",
            "pestStatus": "high",
            "treatment": {
                "organic": "Nhổ bỏ cây nhiễm virus đem tiêu hủy. Treo bẫy dính màu vàng diệt bọ phấn trắng (vật trung gian).",
                "chemical": "Phun trừ bọ phấn trắng bằng Spirotetramat (Movento) hoặc Pymetrozine."
            },
            "greenhouseActions": "Gia cố lưới chắn côn trùng 50 mesh quanh toàn bộ nhà kính.",
            "summaryMessage": "Bệnh xoăn vàng lá do virus truyền bởi bọ phấn. Cần diệt triệt để bọ phấn trắng! 🍅🟡"
        },
        {
            "key": "la/tomato/mosaic_virus",
            "name": "Bệnh Khảm Lá Virus Cà Chua (ToMV)",
            "scientificName": "Tobamovirus (ToMV)",
            "crop": "Cà chua",
            "pathogenType": "Virus",
            "keySymptoms": [
                "phiến lá loang lổ mảng xanh đậm xen kẽ vàng nhạt",
                "lá biến dạng gồ ghề nhăn nhúm",
                "cây sinh trưởng còi cọc"
            ],
            "severity": "critical",
            "growthStatus": "poor",
            "pestStatus": "high",
            "treatment": {
                "organic": "Tiêu hủy cây bệnh, rửa tay sạch bằng xà phòng trước khi chăm sóc cây.",
                "chemical": "Không có thuốc hóa học trị virus, tập trung phòng trừ bọ trĩ rệp chích hút."
            },
            "greenhouseActions": "Không hút thuốc lá trong khu vực nhà kính (nguy cơ lây truyền TMV).",
            "summaryMessage": "Bệnh khảm lá virus cần cách ly nghiêm ngặt để tránh lây lan qua tiếp xúc cơ học! 🍅⚠️"
        },
        {
            "key": "la/tomato/spider_mites",
            "name": "Nhện Đỏ Hai Chấm Hại Lá (Two-Spotted Spider Mite)",
            "scientificName": "Tetranychus urticae",
            "crop": "Cà chua / Dâu tây / Dưa leo",
            "pathogenType": "Côn trùng gây hại (Arachnida)",
            "keySymptoms": [
                "mặt trên lá lấm tấm chấm vàng bạc li ti",
                "mặt dưới lá giăng màng tơ mỏng có nhện nhỏ bò chuyển động",
                "mật độ cao làm lá vàng khô giòn và rụng"
            ],
            "severity": "warning",
            "growthStatus": "average",
            "pestStatus": "medium",
            "treatment": {
                "organic": "Phun dầu khoáng sinh học SK Enspray 99EC hoặc dầu Neem xịt đẫm mặt dưới lá lúc chiều mát.",
                "chemical": "Luân phiên phun thuốc đặc trị sinh học Abamectin hoặc Fenpyroximate."
            },
            "greenhouseActions": "Phun sương nước mát định kỳ tăng ẩm độ nhà kính trên 65% để xua đuổi nhện đỏ.",
            "summaryMessage": "Nhện đỏ sợ ẩm, hãy tăng độ ẩm mát và phun dầu Neem định kỳ! 🍅🍀"
        },
        {
            "key": "qua/tomato/blossom_end_rot",
            "name": "Bệnh Thối Đáy Quả Cà Chua (Blossom End Rot)",
            "scientificName": "Physiological Disorder (Calcium deficiency)",
            "crop": "Cà chua / Ớt chuông",
            "pathogenType": "Rối loạn sinh lý (Thiếu Canxi)",
            "keySymptoms": [
                "chóp đáy quả bị úng nước màu nâu",
                "sau khô lõm sâu xuống thành mảng da màu đen cứng khô",
                "không có mốc nấm nếu không bị bội nhiễm"
            ],
            "severity": "warning",
            "growthStatus": "average",
            "pestStatus": "none",
            "treatment": {
                "organic": "Phun bổ sung Canxi-Bo qua lá định kỳ, duy trì tưới nước đều đặn.",
                "chemical": "Không dùng thuốc trừ bệnh; bón bổ sung Canxi Nitrat (Ca(NO3)2) qua hệ thống tưới nhỏ giọt."
            },
            "greenhouseActions": "Tránh để giá thể khô hạn xen kẽ ngập úng làm rễ không hấp thụ được Canxi.",
            "summaryMessage": "Thối đáy quả là do thiếu hụt Canxi cục bộ, hãy điều hòa độ ẩm tưới và phun Canxi-Bo! 🍅💧"
        },
        {
            "key": "la/tomato/bacterial_wilt",
            "name": "Bệnh Héo Xanh Vi Khuẩn (Bacterial Wilt)",
            "scientificName": "Ralstonia solanacearum",
            "crop": "Cà chua / Ớt",
            "pathogenType": "Vi khuẩn (Bacteria)",
            "keySymptoms": ["héo rũ đột ngột khi lá còn xanh", "ban ngày héo đêm phục hồi nhẹ", "dịch vi khuẩn trắng ở vết cắt"],
            "severity": "critical",
            "growthStatus": "poor",
            "pestStatus": "high",
            "treatment": {
                "organic": "🌿 Nhổ bỏ cây bệnh, gói kín tiêu hủy và rắc ngay một nắm vôi bột (Ca(OH)2) vào hố gốc để khử trùng triệt để đất.",
                "chemical": "🛡️ Hòa Kasugamycin (Kasumin 2SL) hoặc Bismerthiazol để tưới đẫm vùng gốc lân cận, ngăn chặn đường lây lan."
            },
            "greenhouseActions": "💧 Khoanh vùng tưới, kiểm tra lại rãnh thoát nước giá thể và khử trùng kéo/dụng cụ làm vườn bằng cồn sau khi tỉa cây.",
            "summaryMessage": "Hành động nhổ bỏ cây bệnh dứt khoát lúc này chính là biện pháp an toàn nhất cho cả vườn! 💚✨"
        },
        {
            "key": "rau/lettuce/bacterial_soft_rot",
            "name": "Bệnh Thối Nhũn Vi Khuẩn (Bacterial Soft Rot)",
            "scientificName": "Pectobacterium carotovorum",
            "crop": "Xà lách / Cải bắp",
            "pathogenType": "Vi khuẩn (Bacteria)",
            "keySymptoms": ["bẹ lá úng nước nhũn nát", "mùi hôi tanh khó chịu", "cây đổ rạp nhớt"],
            "severity": "high",
            "growthStatus": "poor",
            "pestStatus": "high",
            "treatment": {
                "organic": "🥬 Tạm ngưng tưới nước 1-2 hôm cho ráo luống. Nhổ bỏ những cây đã nhũn úng, gom sạch tàn dư ra khỏi nhà kính.",
                "chemical": "🧪 Phun sương nhẹ hoạt chất sinh học Kasugamycin hoặc Streptomycin sulphate pha loãng cho các cây kề bên."
            },
            "greenhouseActions": "☀️ Tăng cường quạt thông gió làm khô không khí. Chuyển sang tưới nhỏ giọt sát gốc, tránh xối nước mạnh dập bẹ lá.",
            "summaryMessage": "Giữ gốc khô thoáng sẽ giúp luống rau xà lách nhanh chóng ổn định và lấy lại năng suất! 🌿✨"
        },
        {
            "key": "rau/brassica/white_rust",
            "name": "Bệnh Rỉ Trắng (White Rust - Albugo)",
            "scientificName": "Albugo candida / Albugo ipomoeae-aquaticae",
            "crop": "Rau muống / Cải ngọt / Cải bẹ / Bắp cải / Cây họ thập tự",
            "pathogenType": "Nấm mốc nước (Oomycete)",
            "keySymptoms": [
                "mụn sần gồ ghề màu trắng đục, trắng kem hoặc vàng nhạt nổi trên bề mặt phiến lá (thường ở mặt dưới lá)",
                "mô lá xung quanh giữ nguyên cấu trúc, khô ráo, KHÔNG bị phân hủy hay thối ướt",
                "vết mụn vỡ ra giải phóng lớp bột phấn màu trắng bào tử nấm Albugo",
                "phiến lá có thể phồng rộp biến dạng nhẹ nhưng không chảy dịch nhờn"
            ],
            "severity": "warning",
            "growthStatus": "average",
            "pestStatus": "medium",
            "treatment": {
                "organic": "🌿 Ngắt bỏ và tiêu hủy các lá có mụn sần trắng đục. Giảm mật độ gieo trồng tạo độ thông thoáng. Phun phòng chế phẩm sinh học Bacillus subtilis hoặc dầu Neem 0.3%.",
                "chemical": "🛡️ Phun luân phiên hoạt chất Metalaxyl-M (Ridomil Gold 68WG), Mancozeb hoặc Cymoxanil khi phát hiện mụn rỉ trắng mới hình thành."
            },
            "greenhouseActions": "🌬️ Hạ ẩm độ nhà kính xuống dưới 75%, tăng thông gió và quạt đối lưu, tuyệt đối không tưới phun mưa lên tán lá lúc chiều muộn.",
            "summaryMessage": "Phát hiện bệnh rỉ trắng Albugo! Hãy tỉa bỏ lá bệnh và giữ tán lá thông thoáng ráo nước! 🥬🌿"
        },
        {
            "key": "rau/brassica/white_leaf_spot",
            "name": "Bệnh Đốm Trắng Hại Lá (White Leaf Spot)",
            "scientificName": "Pseudocercosporella capsellae / Neocercospora",
            "crop": "Rau cải / Xà lách / Đậu / Cà chua",
            "pathogenType": "Nấm (Fungal)",
            "keySymptoms": [
                "đốm tròn hoặc góc cạnh màu trắng xám, tâm trắng bạc khô viền nâu",
                "mô lá khô giòn, có thể thủng rách ở giữa tâm đốm",
                "mô lá xung quanh khô ráo, không nhũn ướt, không có mùi thối vi khuẩn"
            ],
            "severity": "warning",
            "growthStatus": "average",
            "pestStatus": "medium",
            "treatment": {
                "organic": "🌱 Thu gom tàn dư lá bệnh đem tiêu hủy xa vườn, bón phân cân đối N-P-K, bổ sung nấm đối kháng Trichoderma.",
                "chemical": "💊 Phun hoạt chất Difenoconazole, Chlorothalonil hoặc Azoxystrobin theo hướng dẫn VietGAP."
            },
            "greenhouseActions": "💧 Chuyển sang tưới nhỏ giọt sát gốc, giữ tán lá luôn khô ráo.",
            "summaryMessage": "Cần cắt tỉa các lá có đốm trắng khô và phun chế phẩm vi sinh bảo vệ tầng lá non! 🌿✨"
        },
        {
            "key": "la/cucumber/powdery_mildew",
            "name": "Bệnh Phấn Trắng (Powdery Mildew)",
            "scientificName": "Erysiphe cichoracearum / Podosphaera",
            "crop": "Dưa leo / Xà lách / Dưa lưới",
            "pathogenType": "Nấm (Fungal)",
            "keySymptoms": ["lớp phấn trắng như rắc bột trên mặt lá", "lá chuyển vàng nâu quăn queo", "lá khô giòn"],
            "severity": "warning",
            "growthStatus": "average",
            "pestStatus": "medium",
            "treatment": {
                "organic": "🥛 Pha sữa tươi không đường với nước (1:9) hoặc dùng 5g baking soda pha 1 lít nước xịt đều 2 mặt lá dưới nắng sáng.",
                "chemical": "🌿 Dùng luân phiên Hexaconazole (Anvil 5SC) hoặc Azoxystrobin (Amistar 250SC) liều nhẹ dập tắt bào tử nấm."
            },
            "greenhouseActions": "✂️ Tỉa bớt lá già sát gốc cho luống cây thông thoáng, đón ánh nắng chan hòa.",
            "summaryMessage": "Chỉ cần tỉa thoáng và phun chế phẩm sinh học là phấn trắng sẽ bay biến nhanh chóng! 🥒💚"
        },
        {
            "key": "la/tomato/whiteflies",
            "name": "Bọ Phấn Trắng (Whiteflies)",
            "scientificName": "Bemisia tabaci",
            "crop": "Cà chua / Ớt / Dưa leo",
            "pathogenType": "Côn trùng chích hút",
            "keySymptoms": ["rung cây thấy côn trùng nhỏ màu trắng bay ra", "nấm muội đen bám mặt lá", "lá vàng xoăn còi cọc"],
            "severity": "warning",
            "growthStatus": "average",
            "pestStatus": "medium",
            "treatment": {
                "organic": "🟡 Treo bẫy dính màu vàng quanh luống cây. Phun chế phẩm nấm xanh nấm trắng (Beauveria bassiana).",
                "chemical": "🔫 Phun Movento 150OD (Spirotetramat) hoặc Pymetrozine lưu dẫn hai chiều an toàn cho cây."
            },
            "greenhouseActions": "🚪 Kiểm tra màng lưới chắn côn trùng quanh nhà kính và khép chặt cửa đệm 2 lớp khi ra vào.",
            "summaryMessage": "Treo bẫy vàng và phun nấm sinh học sẽ kiểm soát hiệu quả bọ phấn trắng! 🍅✨"
        },
        {
            "key": "citrus/citrus_canker",
            "name": "Bệnh Loét Cây / Bệnh Loét Cây Có Múi (Citrus Canker)",
            "scientificName": "Xanthomonas citri subsp. citri",
            "crop": "Cam, Bưởi, Chanh, Quất, Cây có múi",
            "pathogenType": "Vi khuẩn (Bacteria)",
            "keySymptoms": ["vết loét sần sùi màu nâu nhạt đến nâu sẫm trên lá và quả", "gờ nổi tròn như miệng núi lửa", "viền quầng vàng sáng", "loét trên bề mặt vỏ quả"],
            "severity": "critical",
            "growthStatus": "poor",
            "pestStatus": "high",
            "treatment": {
                "organic": "🌱 Cắt tỉa cành, lá, quả bị đốm loét gom tiêu hủy xa vườn. Phun dung dịch Booc-đô 1% hoặc Nano Đồng sinh học bao phủ tán cây.",
                "chemical": "💊 Phun luân phiên gốc đồng/kháng sinh nông nghiệp Kasugamycin (Kasumin 2SL), Copper Hydroxide (Champion 77WP)."
            },
            "greenhouseActions": "🌬️ Tránh phun nước áp lực mạnh làm tổn thương vỏ quả. Cắt tỉa thông thoáng tán cây sau mưa.",
            "summaryMessage": "Tỉa bỏ quả bệnh và phun Nano Đồng định kỳ sẽ bảo vệ an toàn cho các đợt trái non tiếp theo! 🍊🌿"
        },
        {
            "key": "qua/tomato/fruit_borer",
            "name": "Sâu Đục Quả Cà Chua (Tomato Fruit Borer - Sâu Đục Lỗ Thủng)",
            "scientificName": "Helicoverpa armigera",
            "crop": "Cà chua",
            "pathogenType": "Côn trùng gây hại",
            "keySymptoms": [
                "quả bị sâu đục lỗ tròn hoặc bầu dục sâu vào trong thịt quả",
                "thủng quả rỗng ruột xung quanh có phân sâu nâu đen đùn ra",
                "quả bị đục lỗ biến dạng, thối nhũn và rụng sớm"
            ],
            "severity": "critical",
            "growthStatus": "poor",
            "pestStatus": "high",
            "treatment": {
                "organic": "🌱 Thu gom các quả bị đục thủng đem tiêu hủy xa vườn. Phun vi sinh Bacillus thuringiensis (Bt) hoặc nấm ký sinh Beauveria bassiana.",
                "chemical": "💊 Phun luân phiên Spinetoram (Radiant 60SC), Emamectin benzoate (Proclaim 1.9EC) hoặc Chlorantraniliprole (Prevathon 5SC)."
            },
            "greenhouseActions": "🪤 Treo bẫy bả chua ngọt hoặc bẫy Pheromone dẫn dụ bướm đêm; gia cố màng lưới chắn côn trùng quanh nhà kính.",
            "summaryMessage": "Cần cắt tỉa tiêu hủy ngay các quả bị sâu đục lỗ và phun vi sinh Bt để diệt lứa sâu non mới nở! 🍅🐛"
        },
        {
            "key": "root/root_rot",
            "name": "Bệnh Thối Rễ / Lở Cổ Rễ (Root Rot / Damping-Off)",
            "scientificName": "Pythium spp. / Phytophthora spp. / Fusarium oxysporum / Rhizoctonia solani",
            "crop": "Cà chua, Dưa leo, Ớt chuông, Xà lách, Dâu tây, Cây nhà kính",
            "pathogenType": "Nấm đất & Nấm mốc nước (Soil-borne Fungi & Oomycetes)",
            "keySymptoms": [
                "rễ chuyển màu nâu sẫm đến đen thối úng nước",
                "vỏ rễ mềm nhũn dễ tuột khỏi lõi rễ khi kéo nhẹ",
                "cổ rễ sát gốc thâm đen teo thắt",
                "cây héo rũ ban ngày dù đất hoặc giá thể vẫn ẩm ướt",
                "chóp rễ thối cụt không phát triển được rễ tơ trắng"
            ],
            "severity": "critical",
            "growthStatus": "poor",
            "pestStatus": "high",
            "treatment": {
                "organic": "🌱 Ngừng tưới nước ngay lập tức để giá thể thoát ẩm. Tưới chế phẩm nấm đối kháng Trichoderma harzianum hoặc vi sinh Bacillus subtilis để phục hồi hệ vi sinh vùng rễ.",
                "chemical": "💊 Tưới gốc luân phiên Fosetyl-Aluminium (Aliette 800WG), Metalaxyl-M (Ridomil Gold) hoặc Hymexazol (Tachigaren) để tiêu diệt nấm Phytophthora/Pythium trong bầu rễ."
            },
            "greenhouseActions": "🪴 Khơi thông lỗ thoát nước đáy chậu/khay trồng, giảm lưu lượng tưới nhỏ giọt 40-50%, đo độ ẩm giá thể duy trì dưới 65% để rễ có oxy hô hấp.",
            "summaryMessage": "Hãy giảm ngay lượng nước tưới và bổ sung nấm đối kháng Trichoderma để cứu rễ cây nhé! 🪴🛡️"
        }
    ]

    # Bổ sung tự động tất cả các lớp còn lại từ dataset_classes.json
    classes_json_file = os.path.join(os.path.dirname(__file__), "..", "..", "common", "yolo_detector", "dataset_classes.json")
    if os.path.exists(classes_json_file):
        try:
            with open(classes_json_file, "r", encoding="utf-8") as f:
                dataset_dict = json.load(f)
            existing_keys = {item["key"] for item in base_kb}
            for k, val in dataset_dict.items():
                if k not in existing_keys:
                    d_vi = val.get("disease_vi", "")
                    d_en = val.get("disease_en", "")
                    sym_raw = val.get("symptoms", "")
                    sym_list = [s.strip() for s in re.split(r'[,.;]', sym_raw) if len(s.strip()) > 3]
                    base_kb.append({
                        "key": k,
                        "name": f"{d_vi} ({d_en})" if d_en else d_vi,
                        "scientificName": val.get("scientific_name", "N/A"),
                        "crop": val.get("crop_vi", "Cây nông nghiệp"),
                        "pathogenType": val.get("disease_type", "Chưa xác định"),
                        "keySymptoms": sym_list if sym_list else [sym_raw],
                        "severity": "critical" if any(w in d_vi.lower() for w in ("thối", "sương mai", "khảm", "héo", "cháy")) else "warning",
                        "growthStatus": "poor" if any(w in d_vi.lower() for w in ("thối", "sương mai", "khảm", "héo")) else "average",
                        "pestStatus": "high" if any(w in d_vi.lower() for w in ("thối", "sương mai", "khảm", "héo")) else "medium",
                        "treatment": {
                            "organic": val.get("treatment_organic", "Cắt tỉa phần mô bệnh, xử lý chế phẩm sinh học."),
                            "chemical": val.get("treatment_chemical", "Phun hoạt chất đặc trị theo khuyến cáo.")
                        },
                        "greenhouseActions": val.get("prevention", "Duy trì vi khí hậu nhà kính thông thoáng."),
                        "summaryMessage": f"Phát hiện dấu hiệu của {d_vi}. Vui lòng xử lý sớm theo hướng dẫn!"
                    })
        except Exception as e:
            logger.warning(f"[KnowledgeBase] Không thể tải dataset_classes.json: {e}")

    return base_kb

AGRICULTURAL_KNOWLEDGE_BASE = _init_agricultural_knowledge_base()

DISEASE_SIGNALS = [
    'đốm', 'loét', 'héo', 'thối', 'nhũn', 'mốc', 'phấn', 'sương', 'nhện',
    'rệp', 'bọ', 'sâu', 'vàng', 'cháy', 'xoăn', 'rụng', 'sần', 'sùi',
    'thâm', 'khô', 'bạc', 'gãy', 'chết', 'u', 'nổi', 'lỗ', 'nhớt', 'mủ',
    'sẹo', 'bệnh', 'hại', 'rũ', 'còi', 'cọc', 'thủng', 'chích', 'hút',
    'tơ', 'muội', 'đen', 'rễ', 'cổ rễ', 'thối rễ', 'lở cổ rễ', 'tuột rễ', 'úng',
    'rỉ', 'rỉ trắng', 'mụn', 'mụn sần', 'mụn trắng'
]

HEALTHY_SIGNALS = [
    'khỏe mạnh', 'bình thường', 'xanh tốt', 'tươi tốt', 'không bệnh',
    'không sao', 'xanh mướt', 'phát triển tốt', 'khỏe khoắn', 'xanh tươi'
]

def fallback_diagnose(symptoms: str = "", crop_type: str = "") -> dict:
    clean_crop = (crop_type or "").lower().strip()
    clean_symptoms = (symptoms or "").lower().strip()
    query = f"{clean_symptoms} {clean_crop}"

    is_explicitly_healthy = any(h in clean_symptoms for h in HEALTHY_SIGNALS)
    has_disease_signal = any(sig in clean_symptoms for sig in DISEASE_SIGNALS)

    if is_explicitly_healthy or (not has_disease_signal and "bệnh" not in clean_symptoms and "loét" not in clean_symptoms):
        res = {
            "detected": False,
            "disease_name": "Cây Trồng Khỏe Mạnh (Không phát hiện sâu bệnh nguy hiểm)",
            "scientific_name": "N/A",
            "pathogen_type": "Sinh trưởng bình thường",
            "confidence": 0.92,
            "severity": "normal",
            "growth_status": "good",
            "pest_status": "none",
            "symptoms_observed": [
                f"Mô tả ghi nhận: {symptoms or 'Cây trồng phát triển xanh tốt, không có biểu hiện bất thường.'}",
                "Không ghi nhận đốm nấm hay côn trùng gây hại."
            ],
            "treatment": {
                "organic": "Duy trì chế độ tưới nước nhỏ giọt vào sáng sớm và bón phân hữu cơ định kỳ theo quy trình VietGAP.",
                "chemical": "Không cần sử dụng hóa chất hay thuốc bảo vệ thực vật."
            },
            "greenhouse_actions": "Duy trì độ ẩm 65-75%, đối lưu không khí thông thoáng trong nhà kính.",
            "summary_message": "Cây trồng sinh trưởng rất tốt, hãy an tâm và tiếp tục chăm sóc nhé! 🌱✨"
        }
        return build_comprehensive_pathology_dict(res, default_crop=crop_type, default_symptoms=symptoms)

    best_match = None
    max_score = -1
    runner_up = None
    runner_up_score = -1

    for item in AGRICULTURAL_KNOWLEDGE_BASE:
        score = 0
        item_crop = item["crop"].lower()

        if clean_crop:
            if clean_crop in item_crop:
                score += 25
            else:
                words = re.split(r'[\s,]+', clean_crop)
                matched = any(w in item_crop for w in words if len(w) >= 3)
                if matched:
                    score += 10
                else:
                    score -= 10

        # Khớp các phân đoạn tên bệnh (bao gồm tên viết tắt, tên tiếng Anh, tên không có từ 'bệnh')
        raw_name = item["name"].lower()
        sub_names = [p.strip() for p in re.split(r'[/()]', raw_name) if len(p.strip()) >= 3]
        for sn in sub_names:
            if sn in query:
                score += 45
                break
            sn_clean = sn.replace("bệnh", "").strip()
            if len(sn_clean) >= 3 and sn_clean in query:
                score += 40
                break

        # Khớp từ khóa triệu chứng
        for symptom in item["keySymptoms"]:
            sym_words = [w.strip() for w in symptom.lower().split() if len(w.strip()) >= 3 and w not in ('trên', 'dưới', 'xuất', 'hiện', 'nhiều', 'không', 'vùng')]
            matched_words = sum(1 for w in sym_words if w in query)
            if matched_words >= 1:
                score += 12 * matched_words

        if score > max_score:
            runner_up = best_match
            runner_up_score = max_score
            max_score = score
            best_match = item
        elif score > runner_up_score:
            runner_up = item
            runner_up_score = score

    if best_match and max_score >= 10:
        # Hiệu chuẩn độ tin cậy dựa trên sức mạnh bằng chứng lâm sàng
        calibrated_conf = min(0.92, max(0.58, round(0.55 + (max_score / 120.0) * 0.35, 2)))
        diag_status = "confirmed"
        diffs = []
        if runner_up and (max_score - runner_up_score) <= 18 and runner_up_score >= 20:
            diag_status = "suspected"
            calibrated_conf = min(calibrated_conf, 0.72)
            diffs.append({
                "disease": runner_up["name"],
                "reason": f"Triệu chứng biểu hiện gần tương tự trên {runner_up.get('crop', 'cùng loài cây')}, cần theo dõi tiến triển lâm sàng."
            })

        res = {
            "detected": True,
            "disease_name": best_match["name"],
            "scientific_name": best_match["scientificName"],
            "pathogen_type": best_match["pathogenType"],
            "confidence": calibrated_conf,
            "diagnosis_status": diag_status,
            "differential_diagnoses": diffs,
            "severity": best_match["severity"],
            "growth_status": best_match["growthStatus"],
            "pest_status": best_match["pestStatus"],
            "symptoms_observed": [
                *best_match["keySymptoms"][:2],
                f"Triệu chứng ghi nhận: {symptoms or 'Phát hiện bất thường trên cây'}"
            ],
            "detections": [],
            "bounding_boxes": [],
            "detections_count": 0,
            "annotated_image": None,
            "treatment": best_match["treatment"],
            "greenhouse_actions": best_match["greenhouseActions"],
            "summary_message": best_match.get("summaryMessage", f"Phát hiện dấu hiệu của {best_match['name']}. Vui lòng xử lý theo khuyến cáo! 🌱")
        }
        return build_comprehensive_pathology_dict(res, default_crop=crop_type, default_symptoms=symptoms)

    res = {
        "detected": False,
        "disease_name": "Chưa Đủ Dữ Liệu Chẩn Đoán (Không phát hiện bệnh rõ ràng)",
        "scientific_name": "N/A",
        "pathogen_type": "Chưa xác định",
        "confidence": 0.5,
        "severity": "normal",
        "growth_status": "good",
        "pest_status": "none",
        "symptoms_observed": [
            f"Mô tả: {symptoms or 'Chưa cung cấp triệu chứng cụ thể'}",
            "Chưa ghi nhận dấu hiệu trùng khớp bệnh lý nguy hiểm nào."
        ],
        "detections": [],
        "bounding_boxes": [],
        "detections_count": 0,
        "annotated_image": None,
        "treatment": {
            "organic": "Theo dõi tình trạng cây trong 2-3 ngày. Nếu có đốm bất thường, hãy gửi lại ảnh rõ nét.",
            "chemical": "Không phun thuốc hóa học khi chưa xác định mầm bệnh."
        },
        "greenhouse_actions": "Đảm bảo độ ẩm và độ thông thoáng tiêu chuẩn trong nhà kính.",
        "summary_message": "Hiện chưa phát hiện bệnh nguy hiểm. Hãy theo dõi thêm sự phát triển của cây! 🌱"
    }
    return build_comprehensive_pathology_dict(res, default_crop=crop_type, default_symptoms=symptoms)

from common.yolo_detector import get_yolo_detector

def _merge_yolo_into_fallback(fallback_res: dict, yolo_result: dict, symptoms: str = "", crop_type: str = "") -> dict:
    """Hợp nhất kết quả từ mô hình thị giác và từ điển chuyên gia khi chạy offline"""
    if not yolo_result:
        if "detections" not in fallback_res:
            fallback_res["detections"] = []
        if "bounding_boxes" not in fallback_res:
            fallback_res["bounding_boxes"] = []
        if "detections_count" not in fallback_res:
            fallback_res["detections_count"] = 0
        if "annotated_image" not in fallback_res:
            fallback_res["annotated_image"] = None
        return fallback_res

    # 1. Nếu mô hình Tier 1 (48 lớp) có dự đoán đáng tin cậy
    tier1_top1 = yolo_result.get("tier1_top1")
    tier1_top3 = yolo_result.get("tier1_top3", [])
    organ = yolo_result.get("plant_part_detected", "Lá")

    crop_name = (tier1_top1["crop"] if tier1_top1 and tier1_top1.get("confidence", 0) >= 0.60 else (crop_type or "Chưa xác định qua mô hình cục bộ"))
    fallback_res["plant_name"] = crop_name
    fallback_res["crop_name"] = crop_name
    fallback_res["produce_name"] = crop_name
    fallback_res["produce_type"] = crop_name
    crop_conf = float(tier1_top1["confidence"]) if (tier1_top1 and tier1_top1.get("confidence", 0) >= 0.60) else 0.0
    fallback_res["produce_confidence"] = round(crop_conf, 2)
    fallback_res["crop_confidence"] = round(crop_conf, 2)
    fallback_res["disease_confidence"] = fallback_res.get("confidence", 0.0)
    fallback_res["plant_part"] = organ
    fallback_res["plant_part_detected"] = organ

    boxes = yolo_result.get("bounding_boxes", [])
    raw_dets = yolo_result.get("detections") or boxes

    # 1. ƯU TIÊN CAO NHẤT: Kết quả phát hiện & khoanh vùng tổn thương bệnh lý (YOLO / Multi-Lesion Vision Engine)
    if yolo_result.get("detected") or boxes or raw_dets:
        fallback_res["detected"] = True
        fallback_res["is_healthy"] = False
        fallback_res["health_status"] = "Bất thường / Có triệu chứng hại"
        yolo_dname = yolo_result.get("disease_name")
        t1_non_healthy = tier1_top1["name"] if (tier1_top1 and "healthy" not in tier1_top1.get("key", "")) else None
        chosen_name = yolo_dname or t1_non_healthy or fallback_res.get("disease_name") or "Tổn thương cây trồng"
        if "Khỏe Mạnh" in chosen_name or chosen_name.startswith("Chưa Đủ Dữ Liệu"):
            chosen_name = t1_non_healthy or "Phát hiện bất thường / Tổn thương trên cây"
        fallback_res["disease_name"] = chosen_name
        fallback_res["scientific_name"] = yolo_result.get("scientific_name") or (tier1_top1.get("scientific_name") if tier1_top1 else "N/A")
        fallback_res["pathogen_type"] = yolo_result.get("pathogen_type") or (tier1_top1.get("pathogen_type") if tier1_top1 else "Nấm/Vi khuẩn")
        yolo_conf = float(yolo_result.get("confidence") or (tier1_top1.get("confidence", 0.72) if tier1_top1 else 0.72))
        fallback_res["confidence"] = round(yolo_conf, 2)
        fallback_res["severity"] = yolo_result.get("severity") or "warning"
        fallback_res["growth_status"] = "poor" if fallback_res["severity"] == "critical" else "average"
        fallback_res["pest_status"] = "high" if fallback_res["severity"] == "critical" else "medium"
        fallback_res["diagnosis_status"] = "confirmed" if yolo_conf > 0.60 else "suspected"
        if yolo_result.get("treatment"):
            fallback_res["treatment"] = yolo_result["treatment"]
        if yolo_result.get("greenhouse_actions"):
            fallback_res["greenhouse_actions"] = yolo_result["greenhouse_actions"]
        fallback_res.pop("diagnosis", None)
        fallback_res["detailed_observations"] = [
            f"Phát hiện {len(raw_dets)} vùng tổn thương bất thường trên {organ.lower()} ({chosen_name}).",
            yolo_result.get("visual_symptoms", "Quan sát thấy vết đổi màu / tổn thương mô trên bề mặt mẫu.")
        ]
        fallback_res["symptoms_observed"] = fallback_res["detailed_observations"]
        fallback_res["summary_message"] = f"Cảnh báo: Phát hiện dấu hiệu {chosen_name}. Cần kiểm tra và xử lý kịp thời!"

        diffs = []
        for cand in tier1_top3:
            if cand.get("name") and cand["name"] != chosen_name:
                diffs.append({
                    "disease": cand["name"],
                    "reason": f"Xác suất tham chiếu {cand['confidence']*100:.1f}%, cần theo dõi tiến triển thêm."
                })
        fallback_res["differential_diagnoses"] = diffs

    # 2. ƯU TIÊN 2: Khi không phát hiện Bounding Box tổn thương, tham chiếu mô hình phân loại Tầng 1 (>= 0.60)
    elif tier1_top1 and tier1_top1.get("confidence", 0) >= 0.60 and "healthy" not in tier1_top1.get("key", ""):
        fallback_res["detected"] = True
        fallback_res["is_healthy"] = False
        fallback_res["health_status"] = "Bất thường / Có triệu chứng hại"
        fallback_res["disease_name"] = tier1_top1["name"]
        fallback_res["scientific_name"] = tier1_top1.get("scientific_name", "N/A")
        fallback_res["pathogen_type"] = tier1_top1.get("pathogen_type", "Chưa xác định")
        fallback_res["confidence"] = round(float(tier1_top1["confidence"]), 2)
        fallback_res["severity"] = tier1_top1.get("severity", "warning")
        fallback_res["growth_status"] = "poor" if fallback_res["severity"] == "critical" else "average"
        fallback_res["pest_status"] = "high" if fallback_res["severity"] == "critical" else "medium"
        fallback_res["diagnosis_status"] = "confirmed" if tier1_top1["confidence"] > 0.60 else "suspected"
        if tier1_top1.get("treatment"):
            fallback_res["treatment"] = tier1_top1["treatment"]
        if tier1_top1.get("greenhouse_actions"):
            fallback_res["greenhouse_actions"] = tier1_top1["greenhouse_actions"]
        fallback_res.pop("diagnosis", None)
        fallback_res["detailed_observations"] = [
            f"Mô hình thị giác phát hiện dấu hiệu {tier1_top1['name']} trên {organ.lower()}.",
            yolo_result.get("visual_symptoms", "Tổn thương bất thường quan sát được trên mẫu cây.")
        ]
        fallback_res["symptoms_observed"] = fallback_res["detailed_observations"]
        fallback_res["summary_message"] = f"Cảnh báo: Phát hiện dấu hiệu {tier1_top1['name']}. Cần theo dõi và xử lý sớm theo phác đồ!"

        diffs = []
        for cand in tier1_top3[1:]:
            diffs.append({
                "disease": cand["name"],
                "reason": f"Xác suất mô hình {cand['confidence']*100:.1f}%, cần theo dõi tiến triển thêm."
            })
        fallback_res["differential_diagnoses"] = diffs

    normalized_dets = normalize_and_constrain_detections(
        raw_dets,
        default_disease=fallback_res.get("disease_name", "Bệnh Cây Trồng"),
        default_confidence=fallback_res.get("confidence", 0.88)
    )
    fallback_res["detections"] = normalized_dets
    fallback_res["bounding_boxes"] = boxes or normalized_dets
    fallback_res["annotated_image"] = yolo_result.get("annotated_image_base64")
    fallback_res["yolo_backend"] = yolo_result.get("backend", "tier1_classifier")
    fallback_res["detections_count"] = len(normalized_dets)
    fallback_res["visual_symptoms"] = yolo_result.get("visual_symptoms", "Tổn thương quan sát được trên mẫu")
    fallback_res["diagnosis_name"] = fallback_res.get("disease_name")
    fallback_res["is_healthy"] = not fallback_res.get("detected", False)
    fallback_res["model_version"] = "Hybrid-v2.5 (MobileNetV3-48cls-Offline)"

    return build_comprehensive_pathology_dict(fallback_res, default_crop=crop_type, default_symptoms=symptoms)


def _build_local_only_result(
    yolo_result: dict,
    symptoms: str = "",
    crop_type: str = "",
    gemini_status: str = "unavailable",
    has_image: bool = True,
    error_msg: str = ""
) -> dict:
    """
    Bảo toàn toàn bộ kết quả chẩn đoán và bounding box thực tế từ mô hình thị giác cục bộ (YOLOv8 / Multi-Lesion CV)
    khi Gemini không khả dụng hoặc ngoại tuyến.
    """
    fallback_res = fallback_diagnose(symptoms, crop_type)
    merged = _merge_yolo_into_fallback(fallback_res, yolo_result, symptoms, crop_type)

    # Bảo toàn toàn bộ các bounding boxes thực tế đã được phát hiện bởi YOLOv8 / Multi-Lesion Vision Localization
    # Chỉ loại bỏ các hộp rỗng hoặc tọa độ thu nhỏ lỗi [0, 0, 0, 0] nếu có
    existing_dets = merged.get("detections") or (yolo_result.get("detections") if yolo_result else [])
    valid_dets = [
        d for d in existing_dets
        if d.get("box_2d") and len(d["box_2d"]) == 4 and (d["box_2d"][2] > d["box_2d"][0]) and (d["box_2d"][3] > d["box_2d"][1])
        and not (d["box_2d"][0] == 0 and d["box_2d"][1] == 0 and d["box_2d"][2] <= 10 and d["box_2d"][3] <= 10)
    ]
    merged["detections"] = valid_dets
    merged["bounding_boxes"] = [d["box_2d"] for d in valid_dets]
    merged["detections_count"] = len(valid_dets)
    merged["annotated_image"] = yolo_result.get("annotated_image_base64") if (yolo_result and valid_dets) else None
    if valid_dets:
        merged["detected"] = True
        merged["is_healthy"] = False

    merged["inference_status"] = "success" if yolo_result else ("failed" if has_image else "skipped")
    merged["gemini_status"] = gemini_status
    merged["model_version"] = "Hybrid-v2.5 (Gemini Grounding + YOLOv8/MobileNetV3)" if gemini_status == "success" else "Hybrid-v2.5 (Multi-Lesion-Offline)"
    if error_msg:
        merged["gemini_error"] = error_msg

    merged["recommendations"] = (
        merged.get("recommended_actions")
        or [v for v in (merged.get("treatment") or {}).values() if v]
    )
    return merged


def diagnose_plant_disease(image_url: str = None, symptoms: str = "", crop_type: str = "") -> dict:
    """
    Chẩn đoán bệnh cây trồng bằng Mô hình Lai 2 Tầng (Two-Tier Hybrid Architecture):
    - Tầng 1: Mô hình Deep Learning cục bộ (YOLOv8 / MobileNetV3 48 lớp) phân loại bệnh và nhận diện bộ phận
    - Tầng 2: Multimodal Gemini Vision thẩm định lâm sàng (timeout 5s), định vị tọa độ tổn thương và kê đơn VietGAP
    - Tự động bảo toàn kết quả Tầng 1 (_build_local_only_result) nếu Gemini lỗi / timeout / không có API Key
    """
    from common.yolo_detector import (
        get_yolo_detector,
        normalize_and_constrain_detections,
        format_compact_disease_name
    )
    detector = get_yolo_detector()

    # 1. Chạy mô hình thị giác và phân loại cục bộ Tầng 1
    yolo_result = None
    img_bgr = None
    if image_url:
        try:
            yolo_result = detector.detect(image_url)
            img_bgr = detector.load_image(image_url)
        except Exception as e:
            logger.warning(f"[AI Diagnosis] Lỗi chạy mô hình Tầng 1: {e}")

    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key or not image_url:
        return _build_local_only_result(
            yolo_result,
            symptoms=symptoms,
            crop_type=crop_type,
            gemini_status="unavailable" if image_url else "skipped",
            has_image=bool(image_url)
        )

    try:
        import google.generativeai as genai
        import pydantic

        class DetectionItem(pydantic.BaseModel):
            box_2d: list[int]
            bo_phan: str
            chan_doan: str
            do_tin_cay: float

        class HostPlant(pydantic.BaseModel):
            name: str
            part_analyzed: str
            identification_confidence: int

        class DiagnosisDetail(pydantic.BaseModel):
            primary_issue: str
            category: str
            possible_causes: list[str]
            confidence_score: int

        class TreatmentPlan(pydantic.BaseModel):
            organic: str
            chemical: str

        class PathologyResponse(pydantic.BaseModel):
            detections: list[DetectionItem]
            diagnosis: DiagnosisDetail
            host_plant: HostPlant
            health_status: str
            treatment: TreatmentPlan
            greenhouse_actions: str
            summary_message: str

        genai.configure(api_key=api_key, transport="rest")

        model_name = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")
        model = genai.GenerativeModel(model_name)

        # Tải ảnh về bytes (hỗ trợ URL HTTP/HTTPS, chuỗi base64 data URI, file cục bộ và fallback từ img_bgr)
        image_bytes = None
        mime_type = "image/jpeg"
        if isinstance(image_url, str) and image_url.startswith(("http://", "https://")):
            resp = requests.get(image_url, timeout=12)
            resp.raise_for_status()
            image_bytes = resp.content
            mime_type = resp.headers.get("Content-Type", "image/jpeg")
        elif isinstance(image_url, str) and ("base64," in image_url or image_url.startswith("data:image")):
            # Làm sạch triệt để các tiền tố trùng lặp (double data:image/...;base64,)
            clean_str = image_url
            while "base64," in clean_str:
                _, clean_str = clean_str.split("base64,", 1)
            mime_match = re.search(r"data:(image/[^;]+);", image_url)
            if mime_match:
                mime_type = mime_match.group(1)
            image_bytes = base64.b64decode(clean_str.strip())
        elif isinstance(image_url, str) and os.path.exists(image_url):
            with open(image_url, "rb") as f:
                image_bytes = f.read()
            if image_url.lower().endswith(".png"):
                mime_type = "image/png"
            elif image_url.lower().endswith(".webp"):
                mime_type = "image/webp"
        else:
            if img_bgr is None:
                img_bgr = detector.load_image(image_url)
            if img_bgr is not None:
                import cv2
                ok, buf = cv2.imencode(".jpg", img_bgr)
                if ok:
                    image_bytes = buf.tobytes()
            elif isinstance(image_url, str):
                image_bytes = base64.b64decode(image_url)

        if not image_bytes:
            raise ValueError("Không thể đọc dữ liệu ảnh hợp lệ từ image_url.")

        # Tối ưu kích thước ảnh (max 768px) để ngăn chặn Timeout khi gửi đa phương tiện
        try:
            import cv2
            nparr = np.frombuffer(image_bytes, np.uint8)
            img_decoded = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
            if img_decoded is not None:
                dh, dw = img_decoded.shape[:2]
                if max(dh, dw) > 768:
                    scale = 768.0 / max(dh, dw)
                    img_decoded = cv2.resize(img_decoded, (int(dw * scale), int(dh * scale)))
                ok, buf = cv2.imencode(".jpg", img_decoded, [cv2.IMWRITE_JPEG_QUALITY, 80])
                if ok:
                    image_bytes = buf.tobytes()
                    mime_type = "image/jpeg"
        except Exception as e_opt:
            logger.debug(f"Image resize skipped: {e_opt}")

        # 2. Xây dựng gợi ý khách quan từ Tầng 1 (Local Model)
        t1_hints = ""
        predicted_organ = "Lá"
        if yolo_result:
            predicted_organ = yolo_result.get("plant_part_detected", "Lá")
            t1_top1 = yolo_result.get("tier1_top1")
            t1_top3 = yolo_result.get("tier1_top3", [])
            if t1_top1:
                top_next_str = ', '.join([f"{c.get('name', '')} ({c.get('confidence', 0)*100:.1f}%)" for c in t1_top3[1:]])
                t1_hints = f"""
- KẾT QUẢ GỢI Ý TỪ MÔ HÌNH HỌC SÂU CỤC BỘ (TIER 1 - 48 LỚP BỆNH HỌC):
  + Dự đoán Tầng 1 hàng đầu: {t1_top1['name']} ({t1_top1['crop']}) - Độ tin cậy: {t1_top1['confidence']*100:.1f}%
  + Các khả năng tiếp theo: {top_next_str}
  + Nhóm bộ phận cây nhận diện sơ bộ: {predicted_organ}
"""

        # 3. Chuẩn bị prompt cho Chuyên gia Bệnh học Cây trồng (Plant Pathologist) & Kỹ sư Thị giác Máy tính
        prompt = f"""Bạn là một chuyên gia Bệnh học Cây trồng (Plant Pathologist) kiêm hệ thống thị giác máy tính chẩn đoán nông sản.

NHIỆM VỤ:
Kiểm tra toàn diện hình ảnh để phát hiện, chẩn đoán lâm sàng và khoanh vùng TẤT CẢ các vùng lá, quả, thân hoặc cành bị sâu bệnh gây hại.

THÔNG TIN ĐẦU VÀO:
- Loại cây dự kiến: {crop_type or 'Nhận diện khách quan từ ảnh'}
- Triệu chứng hiện trường: {symptoms or 'Quan sát trực tiếp trên ảnh'}
{t1_hints}

QUY TẮC TIÊN QUYẾT (BẮT BUỘC KIỂM TRA TRƯỚC KHI CHẨN ĐOÁN):
0A. NẾU ẢNH KHÔNG PHẢI CÂY TRỒNG / NÔNG SẢN (ví dụ: ảnh chụp màn hình, giao diện web/app, người, đồ vật...):
   - Trả về detections: [], host_plant.name: "Không xác định", host_plant.part_analyzed: "Không có", health_status: "Không phải ảnh cây trồng", diagnosis.primary_issue: "Không tìm thấy mẫu thực vật trong ảnh".
0B. NẾU CÂY / LÁ / QUẢ TRONG ẢNH HOÀN TOÀN KHỎE MẠNH (vỏ/lá tươi bóng, màu sắc tự nhiên, KHÔNG có vết thối đen, đốm nấm hay lỗ sâu đục rõ ràng):
   - TUYỆT ĐỐI KHÔNG bị ảnh hưởng bởi gợi ý Tier 1 (MobileNetV3 rất dễ nhận nhầm quả cà chua đỏ chín bóng thành Thối đít quả hoặc Rỉ trắng).
   - BẮT BUỘC trả về detections: [], health_status: "Khỏe mạnh", diagnosis.primary_issue: "Cây Trồng Khỏe Mạnh", diagnosis.category: "Không có".

QUY TẮC NHẬN DIỆN & BOUNDING BOX (box_2d):
1. CHỈ KHI thực sự quan sát thấy tổn thương bệnh lý/sâu hại rõ ràng trên ảnh, mới phát hiện TỪNG quả hoặc lá bị bệnh/sâu hại riêng biệt:
   - Lá có đốm trắng / mảng mốc phấn trắng: khoanh box_2d ôm vùng bệnh, chan_doan: "Bệnh phấn trắng (Powdery Mildew)", bo_phan: "Lá", label_en: "powdery_mildew_leaf"
   - Lá có nốt sần trắng / đốm trắng rỉ: khoanh box_2d, chan_doan: "Bệnh rỉ trắng / Đốm trắng", bo_phan: "Lá", label_en: "white_rust_leaf"
   - Lá có đốm tròn đồng tâm / đốm nâu / đốm mắt cua / cháy lá: khoanh box_2d, chan_doan: "Bệnh đốm vòng / Đốm lá", bo_phan: "Lá", label_en: "leaf_spot"
   - Lá bị rách thủng / sâu gặm / bọ cắn / úa vàng: khoanh box_2d, chan_doan: "Sâu ăn lá / Vàng lá", bo_phan: "Lá", label_en: "chewing_pest_leaf"
   - Quả có lỗ sâu đục/khoét: khoanh box_2d ôm vùng lỗ sâu đục, chan_doan: "Sâu đục quả", bo_phan: "Quả", label_en: "fruitworm_damage"
   - Quả thối nhũn ngậm nước / thối mốc sương nâu sẫm: khoanh box_2d ôm trọn quả bị thối, chan_doan: "Thối nhũn quả / Sương mai", bo_phan: "Quả", label_en: "late_blight_fruit"
   - Quả cà chua có vết lõm khô đen ở đáy/chóp quả: khoanh box_2d ôm vùng chóp quả, chan_doan: "Thối đít quả (Blossom End Rot)", bo_phan: "Quả", label_en: "blossom_end_rot_tomato"
2. Tọa độ box_2d chuẩn hóa 0-1000 theo đúng thứ tự [ymin, xmin, ymax, xmax].
3. Nếu cây/lá hoàn toàn khỏe mạnh: mảng detections là [].
"""

        clean_mime = (mime_type or "image/jpeg").split(";")[0].strip()
        gen_config = {
            "response_mime_type": "application/json",
            "temperature": 0.2
        }
        try:
            gen_config["response_schema"] = PathologyResponse
        except Exception as e_schema:
            logger.debug(f"[AI Diagnosis] response_schema setup skipped: {e_schema}")

        model_candidates = ["gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-flash-latest", "gemini-flash-lite-latest"]
        env_model = os.getenv("GEMINI_MODEL")
        if env_model and env_model not in model_candidates:
            model_candidates.insert(0, env_model)

        ai_response = None
        used_model_name = None
        last_model_err = None

        for m_name in model_candidates:
            try:
                curr_model = genai.GenerativeModel(m_name)
                ai_response = curr_model.generate_content(
                    [prompt, {"mime_type": clean_mime, "data": image_bytes}],
                    generation_config=gen_config,
                    request_options={"timeout": 12.0}
                )
                if ai_response and ai_response.text:
                    used_model_name = m_name
                    break
            except Exception as m_err:
                logger.warning(f"[AI Diagnosis] Gemini model '{m_name}' failed: {m_err}")
                last_model_err = m_err

        if not ai_response or not ai_response.text:
            raise RuntimeError(f"All Gemini models failed. Last error: {last_model_err}")
        text = (ai_response.text or "").strip()
        logger.info(f"[AI Diagnosis] Gemini model '{used_model_name}' full output:\n{text}")
        text = re.sub(r'^```json\s*', '', text, flags=re.MULTILINE)
        text = re.sub(r'```$', '', text, flags=re.MULTILINE).strip()
        first_brace = text.find("{")
        last_brace = text.rfind("}")
        if first_brace != -1 and last_brace != -1 and last_brace > first_brace:
            text = text[first_brace:last_brace + 1]
        data = json.loads(text)
        if "detailed_observations" not in data or not data["detailed_observations"]:
            obs = []
            for d in data.get("detections", []):
                obs.append(f"Phát hiện {d.get('chan_doan', 'tổn thương')} trên {str(d.get('bo_phan', 'bộ phận')).lower()} (độ tin cậy {int(float(d.get('do_tin_cay', 0.9))*100)}%).")
            if not obs and data.get("summary_message"):
                obs.append(data["summary_message"])
            data["detailed_observations"] = obs or ["Quan sát trực tiếp mẫu cây trồng."]

        # 4. Bảo toàn và hợp nhất kết quả chẩn đoán đa vùng (Gemini Vision Grounding & MobileNetV3)
        hp_dict = data.get("host_plant") if isinstance(data.get("host_plant"), dict) else {}
        diag_dict = data.get("diagnosis") if isinstance(data.get("diagnosis"), dict) else {}
        organ_detected = data.get("plant_part") or hp_dict.get("part_analyzed") or predicted_organ

        hp_name_l = str(hp_dict.get("name") or hp_dict.get("crop_name") or data.get("plant_species") or "").strip().lower()
        hp_part_l = str(hp_dict.get("part_analyzed") or data.get("plant_part") or "").strip().lower()
        diag_issue_l = str(diag_dict.get("primary_issue") or data.get("disease_name") or "").strip().lower()
        health_str_l = str(data.get("health_status") or "").strip().lower()
        summary_str_l = str(data.get("summary_message") or data.get("summary") or "").strip().lower()
        invalid_tokens = ("none", "n/a", "unknown", "không xác định", "không có", "không rõ", "")

        is_non_plant = (
            "not a plant" in diag_issue_l
            or "không tìm thấy mẫu thực vật" in diag_issue_l
            or "không phải ảnh cây" in diag_issue_l
            or "không phải thực vật" in diag_issue_l
            or "không phải ảnh cây" in health_str_l
            or "không phải là hình ảnh thực vật" in summary_str_l
            or "thay vì ảnh cây trồng" in summary_str_l
            or "không chứa cây trồng" in summary_str_l
            or "không thể tiến hành phân tích bệnh học" in summary_str_l
            or "không thể tiến hành chẩn đoán bệnh học" in summary_str_l
            or (hp_name_l in invalid_tokens and hp_part_l in invalid_tokens)
        )

        is_healthy_verdict = (
            bool(data.get("is_healthy", False))
            or "khỏe" in health_str_l
            or "healthy" in health_str_l
            or "khỏe" in diag_issue_l
            or "healthy" in diag_issue_l
            or str(data.get("severity") or "").strip().lower() in ("healthy", "none", "normal")
            or "hoàn toàn không có dấu hiệu" in summary_str_l
            or "không có dấu hiệu nhiễm" in summary_str_l
        )

        gemini_detections = data.get("detections") or []
        if not gemini_detections and data.get("bounding_boxes"):
            gemini_detections = data.get("bounding_boxes")

        valid_gemini_detections = []
        if isinstance(gemini_detections, list):
            for item in gemini_detections:
                if isinstance(item, dict) and ("box_2d" in item or "box" in item):
                    valid_gemini_detections.append(item)
                elif isinstance(item, (list, tuple)) and len(item) == 4:
                    valid_gemini_detections.append({"box_2d": list(item)})

        if is_non_plant:
            # Ảnh không hợp lệ (không phải thực vật/cây trồng): chặn MobileNetV3/YOLO ghi đè khoanh vùng giả
            data["detected"] = False
            data["is_healthy"] = False
            data["detections"] = []
            data["bounding_boxes"] = []
            data["detections_count"] = 0
            data["annotated_image"] = None
            data["scientific_name"] = "N/A"
            data["pathogen_type"] = "Không phải cây trồng"
            data["severity"] = "none"
            data["diagnosis_status"] = "invalid_image"
            data["health_status"] = "Ảnh không hợp lệ (Không phải cây trồng)"
            data["disease_name"] = diag_dict.get("primary_issue") or data.get("disease_name") or "Không phải ảnh cây trồng"
            data["diagnosis_name"] = data["disease_name"]
            data["primary_disease"] = data["disease_name"]
            if isinstance(data.get("diagnosis"), dict):
                data["diagnosis"]["primary_issue"] = data["disease_name"]
                data["diagnosis"]["category"] = "Không phải cây trồng"
            data["model_version"] = "Hybrid-v2.5 (Gemini Vision Guard + MobileNetV3-48cls)"
        elif is_healthy_verdict and not valid_gemini_detections:
            # Gemini xác nhận cây/quả khỏe mạnh: không rơi xuống Tier 1 để tránh khoanh vùng bệnh giả
            data["detected"] = False
            data["is_healthy"] = True
            data["detections"] = []
            data["bounding_boxes"] = []
            data["detections_count"] = 0
            data["annotated_image"] = None
            data["severity"] = "none"
            data["scientific_name"] = "N/A"
            data["pathogen_type"] = "Không có"
            data["diagnosis_status"] = "confirmed"
            data["health_status"] = "Khỏe mạnh"
            data["disease_name"] = "Cây Trồng Khỏe Mạnh"
            data["diagnosis_name"] = "Cây Trồng Khỏe Mạnh"
            data["primary_disease"] = "Cây Trồng Khỏe Mạnh"
            if isinstance(data.get("diagnosis"), dict):
                data["diagnosis"]["primary_issue"] = "Cây Trồng Khỏe Mạnh"
                data["diagnosis"]["category"] = "Không có"
            data["model_version"] = "Hybrid-v2.5 (Gemini Grounding + MobileNetV3-48cls)"
        elif valid_gemini_detections:
            # Ưu tiên tập hợp detections đa vùng từ Gemini Vision (có spatial_anchor và chẩn đoán độc lập cho từng vị trí)
            from common.yolo_detector.detector import normalize_and_constrain_detections
            default_diag = (
                (data.get("diagnosis", {}).get("primary_issue") if isinstance(data.get("diagnosis"), dict) else None)
                or data.get("disease_name")
                or (yolo_result.get("disease_name") if yolo_result else "Tổn thương cây trồng")
            )
            norm_gemini_dets = normalize_and_constrain_detections(
                valid_gemini_detections,
                default_disease=default_diag,
                default_confidence=float(data.get("confidence") or 0.88),
                img_w=1000,
                img_h=1000
            )
            # Secondary Verification (MobileNetV3-48cls):
            # Cắt từng vùng tổn thương box_2d và đối soát qua MobileNetV3-48cls
            if img_bgr is not None and getattr(detector, "classifier", None) and getattr(detector.classifier, "model", None) is not None:
                orig_h, orig_w = img_bgr.shape[:2]
                for det in norm_gemini_dets:
                    box = det.get("box_2d", [])
                    if len(box) == 4:
                        ymin, xmin, ymax, xmax = box
                        y1 = max(0, int(ymin * orig_h / 1000.0))
                        x1 = max(0, int(xmin * orig_w / 1000.0))
                        y2 = min(orig_h, int(ymax * orig_h / 1000.0))
                        x2 = min(orig_w, int(xmax * orig_w / 1000.0))
                        if (y2 - y1) >= 10 and (x2 - x1) >= 10:
                            patch_bgr = img_bgr[y1:y2, x1:x2]
                            crop_res = detector.classifier.classify(patch_bgr)
                            if crop_res.get("available") and crop_res.get("top1"):
                                t1 = crop_res["top1"]
                                det["mobilenet_v3_verification"] = {
                                    "predicted_name": t1.get("name"),
                                    "crop": t1.get("crop"),
                                    "confidence": round(float(t1.get("confidence", 0)), 3),
                                    "category": t1.get("category", "")
                                }

            data["detections"] = norm_gemini_dets
            data["bounding_boxes"] = [d["box_2d"] for d in norm_gemini_dets]
            data["detections_count"] = len(norm_gemini_dets)
            data["detected"] = len(norm_gemini_dets) > 0
            data["is_healthy"] = len(norm_gemini_dets) == 0

            # Cập nhật tên bệnh chính xác từ kết quả Structured Output của Gemini
            primary_name = (
                (data.get("diagnosis", {}).get("primary_issue") if isinstance(data.get("diagnosis"), dict) else None)
                or (norm_gemini_dets[0].get("chan_doan") if norm_gemini_dets else None)
                or default_diag
            )
            data["disease_name"] = primary_name
            data["diagnosis_name"] = primary_name
            data["primary_disease"] = primary_name
            if isinstance(data.get("diagnosis"), dict) and data["diagnosis"].get("category"):
                data["pathogen_type"] = data["diagnosis"]["category"]

            # Đồng bộ scientific_name & category theo đúng nhãn bệnh dự đoán (tránh lệch Botrytis vs Calcium deficiency)
            pname_l = str(primary_name or "").lower()
            if "botrytis" in pname_l or "mốc xám" in pname_l or "gray mold" in pname_l:
                data["scientific_name"] = "Botrytis cinerea"
                data["pathogen_type"] = "Nấm/Vi khuẩn"
                if isinstance(data.get("diagnosis"), dict):
                    data["diagnosis"]["category"] = "Nấm/Vi khuẩn"
            elif yolo_result and (not data.get("scientific_name") or data["scientific_name"] == "N/A"):
                yolo_dname_l = str(yolo_result.get("disease_name") or "").lower()
                if yolo_dname_l and (yolo_dname_l in pname_l or pname_l in yolo_dname_l):
                    data["scientific_name"] = yolo_result.get("scientific_name", "N/A")

            # Thống nhất ngưỡng tin cậy < 0.60 trả trạng thái không chắc chắn
            conf_val = float(data.get("confidence") or 0.0)
            if conf_val > 0 and conf_val < 0.60:
                data["diagnosis_status"] = "uncertain"
                data["inference_status"] = "low_confidence"
                data["is_uncertain"] = True
            data["model_version"] = "Hybrid-v2.5 (Gemini Grounding + MobileNetV3-48cls)"

            if img_bgr is not None and len(norm_gemini_dets) > 0:
                rendered = detector.render_grounded_boxes(
                    img_bgr=img_bgr,
                    grounded_boxes=norm_gemini_dets,
                    organ=organ_detected,
                    disease_label=data.get("disease_name") or default_diag,
                    confidence=float(data.get("confidence") or 0.88)
                )
                data["annotated_image"] = rendered.get("annotated_image_base64")
        elif yolo_result:
            gemini_diag = (data.get("diagnosis", {}).get("primary_issue") if isinstance(data.get("diagnosis"), dict) else None) or data.get("disease_name")
            is_generic = not gemini_diag or any(w in str(gemini_diag).lower() for w in ["chưa xác định", "bất thường"])
            chosen_name = yolo_result.get("disease_name") if is_generic else gemini_diag

            data["disease_name"] = chosen_name
            data["diagnosis_name"] = chosen_name
            data["primary_disease"] = yolo_result.get("primary_disease") or chosen_name
            data["scientific_name"] = yolo_result.get("scientific_name") or data.get("scientific_name", "N/A")
            data["confidence"] = yolo_result.get("confidence", 0.88)
            data["severity"] = yolo_result.get("severity", "warning")
            data["pathogen_type"] = yolo_result.get("pathogen_type") or data.get("pathogen_type", "Chưa xác định")
            data["plant_part"] = yolo_result.get("plant_part", organ_detected)
            data["plant_part_detected"] = yolo_result.get("plant_part_detected", organ_detected)
            data["detected"] = bool(yolo_result.get("detected", False))
            data["is_healthy"] = bool(yolo_result.get("is_healthy", not data["detected"]))
            data["detections"] = yolo_result.get("detections", [])
            data["bounding_boxes"] = yolo_result.get("bounding_boxes", [])
            data["detections_count"] = len(data["detections"])
            data["annotated_image"] = yolo_result.get("annotated_image_base64")
            data["diagnosis_status"] = yolo_result.get("diagnosis_status", "confirmed" if data["detected"] else ("confirmed" if data["is_healthy"] else "uncertain"))
            data["model_version"] = "Hybrid-v2.5 (Gemini Grounding + YOLOv8/MobileNetV3)"
            data["model_version"] = yolo_result.get("model_version", "YOLOv8n-Custom")

            if isinstance(data.get("diagnosis"), dict):
                data["diagnosis"]["primary_issue"] = data["disease_name"]
                conf_100 = int(round(data["confidence"] * 100)) if data["confidence"] <= 1.0 else int(data["confidence"])
                data["diagnosis"]["confidence_score"] = conf_100
                data["diagnosis"]["category"] = data["pathogen_type"]
            data["health_status"] = "Khỏe mạnh" if data["is_healthy"] else "Bất thường / Có triệu chứng hại"
        else:
            raw_boxes = data.get("detections") or data.get("bounding_boxes", [])
            health_status_str = str(data.get("health_status", "")).strip().lower()
            is_explicitly_healthy = ("khỏe" in health_status_str) if health_status_str else False

            if is_explicitly_healthy:
                data["detected"] = False
                data["detections"] = []
                data["bounding_boxes"] = []
                data["detections_count"] = 0
                data["annotated_image"] = None
                data["is_healthy"] = True
                if not data.get("disease_name") or data.get("disease_name") == "Chưa xác định":
                    data["disease_name"] = "Cây Trồng Khỏe Mạnh"
                    data["scientific_name"] = "N/A"
            else:
                data["detected"] = True
                data["is_healthy"] = False
                disease_lbl = (
                    (data.get("diagnosis", {}).get("primary_issue") if isinstance(data.get("diagnosis"), dict) else None)
                    or data.get("disease_name")
                    or "Tổn thương cây trồng"
                )
                conf_val = float(data.get("confidence") or (data.get("diagnosis", {}).get("confidence_score", 88) / 100.0 if isinstance(data.get("diagnosis"), dict) else 0.88))
                if raw_boxes and img_bgr is not None:
                    rendered = detector.render_grounded_boxes(
                        img_bgr=img_bgr,
                        grounded_boxes=raw_boxes,
                        organ=organ_detected,
                        disease_label=disease_lbl,
                        confidence=conf_val
                    )
                    data["detections"] = rendered["detections"]
                    data["bounding_boxes"] = rendered["bounding_boxes"]
                    data["annotated_image"] = rendered["annotated_image_base64"]
                    data["detections_count"] = rendered["detections_count"]
                else:
                    data["detections"] = []
                    data["bounding_boxes"] = []
                    data["detections_count"] = 0
                    data["annotated_image"] = None

        # 5. Đảm bảo toàn vẹn hợp đồng API (Backward & Forward Compatibility) & Nhận diện Nông sản
        crop_recognized = data.get("plant_name") or crop_type or "Nông sản"
        data["plant_name"] = crop_recognized
        data["crop_name"] = crop_recognized
        data["produce_name"] = crop_recognized
        data["produce_type"] = crop_recognized
        produce_conf = float(data.get("produce_confidence") or 0.92)
        data["produce_confidence"] = produce_conf
        data["crop_confidence"] = produce_conf
        data["disease_confidence"] = float(data.get("confidence") or 0.88)
        data["plant_part"] = organ_detected
        data["plant_part_detected"] = organ_detected
        data["diagnosis_name"] = data.get("disease_name")
        data["primary_diagnosis"] = data.get("disease_name")
        if data.get("diagnosis_status") != "invalid_image":
            data["is_healthy"] = not bool(data.get("detected", False))
        data["visual_symptoms"] = (
            ", ".join(data.get("observed_symptoms", []))
            if data.get("observed_symptoms")
            else "Quan sát trực tiếp trên mẫu cây"
        )
        data["symptoms_observed"] = data.get("observed_symptoms", [])
        data["model_version"] = "Hybrid-v2.5 (Gemini Grounding + MobileNetV3-48cls)"
        data["tier1_prediction"] = yolo_result.get("tier1_top1") if yolo_result else None

        # Chuẩn hóa tác nhân nếu phát hiện phức hợp
        disease_lower = data.get("disease_name", "").lower()
        if any(f in disease_lower for f in ("sương mai", "mốc", "phấn", "nấm", "thán thư")) and any(p in disease_lower for p in ("bọ", "sâu", "nhện", "rệp")):
            data["pathogen_type"] = "Phức hợp Nấm & Côn trùng gây hại"

        # 6. Tách rõ trạng thái suy luận cục bộ, trạng thái Gemini và khuyến nghị
        data["inference_status"] = "success" if yolo_result else "failed"
        data["gemini_status"] = "success"
        data["recommendations"] = (
            data.get("recommended_actions")
            or [v for v in (data.get("treatment") or {}).values() if v]
        )

        # Đồng bộ và chuẩn hóa toàn bộ các trường theo chuẩn Bệnh học Thực vật (Comprehensive Pathology)
        data = build_comprehensive_pathology_dict(data, default_crop=crop_type, default_symptoms=symptoms)

        return data

    except Exception as e:
        logger.error(f"[AI Diagnosis] Gemini Vision pipeline failed: {type(e).__name__}: {e}", exc_info=True)
        return _build_local_only_result(
            yolo_result,
            symptoms=symptoms,
            crop_type=crop_type,
            gemini_status="failed",
            has_image=bool(image_url),
            error_msg=f"{type(e).__name__}: {e}"
        )

