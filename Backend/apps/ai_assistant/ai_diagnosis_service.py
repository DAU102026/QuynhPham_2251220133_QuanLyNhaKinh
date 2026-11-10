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

    # 2. Health status (Chỉ trả về 'Khỏe mạnh' khi cả quả và lá đều hoàn hảo)
    raw_status = data.get("health_status")
    detected = bool(data.get("detected", False))
    if raw_status:
        health_status = "Khỏe mạnh" if ("khỏe" in raw_status.lower() and not detected) else "Bất thường / Có triệu chứng hại"
    else:
        health_status = "Khỏe mạnh" if not detected else "Bất thường / Có triệu chứng hại"

    # 3. Diagnosis
    raw_diag = data.get("diagnosis", {})
    raw_primary = raw_diag.get("primary_issue") if isinstance(raw_diag, dict) else None
    if detected and raw_primary and "khỏe" in str(raw_primary).lower():
        raw_primary = None
    primary_issue = (
        raw_primary
        or data.get("disease_name")
        or ("Cây trồng phát triển khỏe mạnh" if health_status == "Khỏe mạnh" else "Tổn thương bất thường trên nông sản")
    )
    
    raw_category = raw_diag.get("category") or data.get("pathogen_type") or ""
    if health_status == "Khỏe mạnh":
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
        if health_status == "Khỏe mạnh":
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
    data["is_healthy"] = (health_status == "Khỏe mạnh")
    data["detected"] = (health_status != "Khỏe mạnh")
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

    crop_name = (tier1_top1["crop"] if tier1_top1 and tier1_top1.get("confidence", 0) > 0.40 else (crop_type or "Chưa xác định qua mô hình cục bộ"))
    fallback_res["plant_name"] = crop_name
    fallback_res["crop_name"] = crop_name
    fallback_res["produce_name"] = crop_name
    fallback_res["produce_type"] = crop_name
    crop_conf = float(tier1_top1["confidence"]) if (tier1_top1 and tier1_top1.get("confidence", 0) > 0.40) else 0.85
    fallback_res["produce_confidence"] = round(crop_conf, 2)
    fallback_res["crop_confidence"] = round(crop_conf, 2)
    fallback_res["disease_confidence"] = fallback_res.get("confidence", 0.88)
    fallback_res["plant_part"] = organ
    fallback_res["plant_part_detected"] = organ

    boxes = yolo_result.get("bounding_boxes", [])
    raw_dets = yolo_result.get("detections") or boxes

    if tier1_top1 and tier1_top1.get("confidence", 0) > 0.40 and "healthy" not in tier1_top1.get("key", ""):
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
    elif yolo_result.get("detected") or boxes or raw_dets:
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
    has_image: bool = True
) -> dict:
    """
    Bảo toàn toàn bộ kết quả suy luận cục bộ (YOLO/Classifier/CV) khi Gemini không khả dụng hoặc timeout 5s.
    Tách biệt rõ inference_status, gemini_status và recommendations.
    """
    fallback_res = fallback_diagnose(symptoms, crop_type)
    merged = _merge_yolo_into_fallback(fallback_res, yolo_result, symptoms, crop_type)
    merged["inference_status"] = "success" if yolo_result else ("failed" if has_image else "skipped")
    merged["gemini_status"] = gemini_status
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
        genai.configure(api_key=api_key)

        model = genai.GenerativeModel(os.getenv("GEMINI_MODEL", "gemini-2.5-flash"))

        # Tải ảnh về bytes (hỗ trợ URL HTTP/HTTPS, chuỗi base64 data URI, file cục bộ và fallback từ img_bgr)
        image_bytes = None
        mime_type = "image/jpeg"
        if isinstance(image_url, str) and image_url.startswith(("http://", "https://")):
            resp = requests.get(image_url, timeout=12)
            resp.raise_for_status()
            image_bytes = resp.content
            mime_type = resp.headers.get("Content-Type", "image/jpeg")
        elif isinstance(image_url, str) and image_url.startswith("data:image"):
            header, b64_data = image_url.split(",", 1)
            mime_match = re.search(r"data:(image/[^;]+);", header)
            if mime_match:
                mime_type = mime_match.group(1)
            image_bytes = base64.b64decode(b64_data)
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
        prompt = f"""Bạn là một chuyên gia bệnh học cây trồng (Plant Pathologist) kiêm hệ thống thị giác máy tính chẩn đoán nông sản.

NHIỆM VỤ:
Kiểm tra toàn diện hình ảnh nông sản (bao gồm cả thân, cành, lá và quả đi kèm trong khung hình) để phát hiện không chỉ bệnh nấm/khuẩn mà cả các tổn thương cơ học, côn trùng chích hút, thiếu hụt dinh dưỡng và rối loạn sinh lý.

THÔNG TIN ĐẦU VÀO:
- Loại cây dự kiến người dùng chọn: {crop_type or 'Chưa xác định (Hãy nhận diện từ ảnh)'}
LƯU Ý ĐẶC BIỆT: Nếu loại cây người dùng chọn mâu thuẫn rõ ràng với hình ảnh thực tế (ví dụ: người dùng chọn Trái cam nhưng ảnh chụp quả dưa leo hoặc quả sầu riêng hoặc mướp), BẮT BUỘC ưu tiên nhận diện khách quan từ hình ảnh thực tế, không bị ép theo lựa chọn của người dùng!
- Triệu chứng ghi nhận hiện trường: {symptoms or 'Quan sát trực tiếp trên ảnh'}
{t1_hints}

--- NGUYÊN TẮC QUAN SÁT & ĐÁNH GIÁ (BẮT BUỘC) ---

1. Tiêu chí đánh giá hình thái quả (Morphology & Texture):
   - KHÔNG KẾT LUẬN "Khỏe mạnh" nếu quả có một trong các dấu hiệu: teo tóp, còi cọc, thân khẳng khiu, vẹo vọ, hóa bần/hóa gỗ, vỏ sần sùi bất thường, xỉn màu, ngừng phát triển (chai sần do bọ trĩ, nhện đỏ chích hút, ruồi đục hoặc thiếu Bo/Canxi).
   - So sánh tỷ lệ phát triển tiêu chuẩn của quả non: Một quả non khỏe mạnh phải căng mọng, lớp vỏ sáng, lông tơ mịn đồng đều. Quả khẳng khiu, da chai xơ ráp, đầu quả teo nhọn hoặc quăn queo là dấu hiệu tổn thương sinh lý hoặc bọ trĩ/côn trùng phá hoại sớm.
   - NGUYÊN TẮC PHÂN BIỆT ĐẶC ĐIỂM TỰ NHIÊN VỚI VẾT BỆNH:
     * Gai nhọn của quả sầu riêng, gai mít, mắt quả dứa, nốt sần tự nhiên của dưa leo, gân lá, lông tơ lá, bóng đổ giữa các khe gai: ĐÂY LÀ ĐẶC ĐIỂM GIẢI PHẪU TỰ NHIÊN, TUYỆT ĐỐI KHÔNG COI GAI SẦU RIÊNG HOẶC BÓNG ĐỔ LÀ VẾT BỆNH!
     * Tuyệt đối KHÔNG gán các bệnh đặc thù của lá (thủng lá, phấn trắng, cháy bìa lá, đốm lá) lên củ, quả, thân hoặc rễ.

2. Đánh giá ngữ cảnh tán lá/thân đi kèm (Foliage & Canopy Context):
   - BẮT BUỘC quan sát các cành, lá xuất hiện cùng trong khung hình:
     * Có vết thủng lỗ chỗ, rách mép lớn do sâu cắn phá/côn trùng gặm nhấm không?
     * Có dấu hiệu cháy mép, úa vàng, xoăn ngọn hay biến màu (mô tả rõ vị trí)?
     * Có mạng nhện li ti, đốm chích hút của bọ trĩ hay ruồi vàng không?

3. Phân loại tác nhân toàn diện (Comprehensive Agent Classification):
   - Nếu không thấy đốm nấm/khuẩn điển hình nhưng quả và lá có dấu hiệu biến dạng, thủng rách hoặc còi cọc, PHẢI phân loại chính xác nguyên nhân theo 4 nhóm:
     + "Côn trùng gây hại" (Bọ trĩ, bọ xít, ruồi đục quả, sâu ăn lá, nhện đỏ...)
     + "Sinh lý / Dinh dưỡng" (Thiếu hụt Canxi, Bo, rối loạn tưới tiêu, thụ phấn không hoàn chỉnh làm méo mó...)
     + "Virus" (Khảm lá, chùn đọt, xoăn ngọn...)
     + "Nấm/Vi khuẩn" (Thán thư, mốc sương, phấn trắng, sương mai, đốm lá...)
   - Tuyệt đối chỉ kết luận "Khỏe mạnh" khi cả quả, thân và lá đều hoàn hảo, không có bất kỳ triệu chứng gây hại nào.

4. Nguyên tắc phân biệt lâm sàng các cặp bệnh dễ nhầm lẫn (BẮT BUỘC):
   - ĐỐM TRẮNG / RỈ TRẮNG vs THỐI NHŨN VI KHUẨN:
     * Đốm trắng / Rỉ trắng / Mụn sần trắng: Xuất hiện các mụn sần gồ ghề hoặc cụm nốt sần màu trắng đục, trắng kem, vàng nhạt (bệnh rỉ trắng Albugo candida / Albugo ipomoeae-aquaticae, phấn trắng, đốm trắng). Mô lá xung quanh vẫn giữ nguyên cấu trúc, khô ráo, KHÔNG bị phân hủy thối ướt hay chảy dịch nhớt.
     * Thối nhũn vi khuẩn (Bacterial Soft Rot): CHỈ kết luận khi mô cây bị úng nước rõ rệt (water-soaked), mềm nhũn, mủn nát, mất hoàn toàn cấu trúc tế bào, màu nâu sẫm hoặc thâm đen, rỉ dịch nhờn kèm mùi thối. TUYỆT ĐỐI KHÔNG gán nhãn "Thối nhũn" cho các mụn sần trắng đục hoặc đốm trắng khô ráo!
     * Giọt nước / Sương đọng: Trong suốt, tụ tròn hoặc phản quang chói sáng, bề mặt mô bên dưới hoàn toàn bình thường. TUYỆT ĐỐI KHÔNG coi giọt nước là nốt sần hay ổ bệnh!
   - ĐỐM NÂU HOÀN TOÀN: Early Blight (Cháy lá sớm đốm vòng đồng tâm, quầng vàng) vs Late Blight (Mốc sương úng nước có tơ nấm trắng mặt dưới lá).
   - Bacterial Spot (Đốm góc cạnh sũng nước quầng vàng) vs Septoria Leaf Spot (Đốm nhỏ tâm xám trắng rìa nâu chấm đen).
   - Phấn trắng (bột phủ mặt trên phiến lá) vs Sương mai (vệt vàng mặt trên, mốc xám mặt dưới lá).
   - Mức độ bằng chứng: Phân biệt rõ triệu chứng nhìn thấy được với tác nhân suy đoán. Nếu chưa đủ bằng chứng chắc chắn, hãy chẩn đoán ở mức nghi ngờ ("diagnosis_status": "suspected") hoặc trả về tên triệu chứng khách quan kèm độ tin cậy vừa phải, không gán độ tin cậy cao vô lý.

5. Rà soát toàn bộ tán lá và khoanh vùng chính xác (Full Canopy Scanning & Multi-Lesion Bounding Boxes):
   - BẮT BUỘC rà soát toàn bộ cây và tán lá từ trên xuống dưới (tất cả các tầng lá: lá phía trên, lá ở giữa, lá phía dưới, và các lá ở hai bên mép khung hình).
   - Với mỗi lá có ổ bệnh hoặc từng cụm tổn thương rõ rệt, PHẢI tạo một Bounding Box riêng biệt tương ứng.
   - KHÔNG ĐƯỢC chỉ tạo 1 khung duy nhất bao trùm cả ảnh, và KHÔNG ĐƯỢC chỉ khoanh 1-2 lá rồi bỏ sót các lá bệnh khác xung quanh!
   - Các nốt sần nhỏ nằm sát nhau trên cùng một lá thì khoanh 1 khung bao quanh cụm tổn thương của chiếc lá đó.
   - TUYỆT ĐỐI KHÔNG khoanh vùng lên gai sầu riêng, gân lá khỏe mạnh, bóng đổ hay giọt nước bình thường!
   - Nếu cây/lá hoàn toàn khỏe mạnh: mảng "detections" và "bounding_boxes" PHẢI là rỗng: [].
   - Tọa độ Bounding box: box_2d = [ymin, xmin, ymax, xmax] chuẩn hóa trên thang đo 0 - 1000 theo TỌA ĐỘ VẬT LÝ THẬT của tổn thương (0 <= ymin < ymax <= 1000, 0 <= xmin < xmax <= 1000).
   - KHÔNG tự ý ép ymin >= 35 hoặc ymax <= 950 lên tọa độ box vật lý làm lệch vị trí thật của ổ bệnh.
   - Dynamic Label Placement: Xử lý vị trí hiển thị nhãn độc lập:
     + label_position: "inside_top_left" (nếu ymin < 40 để nhãn nằm gọn bên trong mép trên, không tràn khung hình).
     + label_position: "outside_top_left" (nếu ymin >= 40 để nhãn nằm phía trên hộp).
   - label_text: chuỗi ngắn gọn "<Tên ngắn gọn của tổn thương> <Độ tin cậy>%" (VD: "Rỉ trắng 88%", "Đốm trắng 85%", "Thối nhũn 90%", "Bọ trĩ 88%").
   - area_type: chỉ định rõ loại vùng ("Ổ bệnh đốm trắng trên lá" | "Vết bệnh trên lá" | "Vết bệnh trên quả" | "Lỗ thủng trên lá" | "Đốm vi khuẩn" | "Quả teo tóp/dị dạng").

Trả về ĐÚNG định dạng JSON thuần túy (không kèm bất kỳ văn bản giải thích nào ngoài JSON):
{{
  "host_plant": {{
    "name": "Tên cây trồng nhận diện được (VD: 'Mướp hương / Luffa aegyptiaca', 'Cây cà chua')",
    "part_analyzed": "Quả | Lá | Thân | Quả non và lá đi kèm",
    "identification_confidence": 95
  }},
  "health_status": "Khỏe mạnh | Bất thường / Có triệu chứng hại",
  "diagnosis": {{
    "primary_issue": "CHỈ ghi 1 tên bệnh hoặc tổn thương chính xác nhất (VD: 'Bệnh khảm lá do virus (Mosaic Virus)'). TUYỆT ĐỐI KHÔNG ghép thêm '/ Rối loạn sinh lý' hay gộp nhiều bệnh bằng dấu '/'; các khả năng phân biệt khác ghi vào differential_diagnoses",
    "category": "Nấm/Vi khuẩn | Côn trùng gây hại | Sinh lý / Dinh dưỡng | Virus",
    "possible_causes": [
      "Tác nhân 1",
      "Tác nhân 2"
    ],
    "confidence_score": 88
  }},
  "detailed_observations": [
    "Mô tả khách quan dấu hiệu nhìn thấy trên ảnh"
  ],
  "detections": [
    {{
      "box_2d": [ymin, xmin, ymax, xmax],
      "label_text": "Tên ngắn gọn của tổn thương 88%",
      "label_position": "inside_top_left",
      "area_type": "Vết bệnh trên quả | Lỗ thủng trên lá | Đốm vi khuẩn",
      "disease_name": "Tên đầy đủ của bệnh hoặc tổn thương",
      "confidence": 88
    }}
  ],
  "recommended_actions": [
    "Biện pháp xử lý khuyến nghị"
  ],
  "image_quality": "good / fair / poor / unusable",
  "scientific_name": "Tên khoa học (hoặc N/A)",
  "confidence": 0.88,
  "diagnosis_status": "confirmed / suspected / uncertain",
  "severity": "normal / warning / critical",
  "growth_status": "excellent / good / average / poor",
  "pest_status": "none / low / medium / high",
  "differential_diagnoses": [
    {{"disease": "Tên chẩn đoán phân biệt 1", "reason": "Lý do phân biệt"}}
  ],
  "bounding_boxes": [
    [ymin, xmin, ymax, xmax]
  ],
  "treatment": {{
    "organic": "Biện pháp sinh học / hữu cơ VietGAP",
    "chemical": "Biện pháp hóa học an toàn"
  }},
  "greenhouse_actions": "Điều chỉnh vi khí hậu nhà kính",
  "summary_message": "Lời khuyên kỹ thuật ngắn gọn, súc tích"
}}"""

        clean_mime = (mime_type or "image/jpeg").split(";")[0].strip()
        try:
            ai_response = model.generate_content(
                [prompt, {"mime_type": clean_mime, "data": image_bytes}],
                generation_config={"response_mime_type": "application/json", "temperature": 0.2},
                request_options={"timeout": 5}
            )
        except Exception as primary_err:
            logger.warning(f"[AI Diagnosis] Primary Gemini model failed ({primary_err}), retrying with gemini-2.5-flash...")
            fallback_model = genai.GenerativeModel("gemini-2.5-flash")
            ai_response = fallback_model.generate_content(
                [prompt, {"mime_type": clean_mime, "data": image_bytes}],
                generation_config={"response_mime_type": "application/json", "temperature": 0.2},
                request_options={"timeout": 5}
            )

        text = (ai_response.text or "").strip()
        text = re.sub(r'^```json\s*', '', text, flags=re.MULTILINE)
        text = re.sub(r'```$', '', text, flags=re.MULTILINE).strip()
        first_brace = text.find("{")
        last_brace = text.rfind("}")
        if first_brace != -1 and last_brace != -1 and last_brace > first_brace:
            text = text[first_brace:last_brace + 1]
        data = json.loads(text)

        # 4. Hợp nhất và định vị lại Grounded Bounding Boxes trên ảnh gốc
        raw_boxes = data.get("detections") or data.get("bounding_boxes", [])
        health_status_str = str(data.get("health_status", "")).strip().lower()
        is_explicitly_healthy = ("khỏe" in health_status_str) if health_status_str else False

        # Nếu mô hình thị giác multimodal không trả về box nhưng phát hiện bệnh, tận dụng box từ mô hình CV cục bộ
        if not raw_boxes and yolo_result and yolo_result.get("detected") and not is_explicitly_healthy:
            cv_boxes = yolo_result.get("detections") or yolo_result.get("bounding_boxes", [])
            if cv_boxes:
                raw_boxes = cv_boxes

        detected_flag = bool(data.get("detected", False)) or (not is_explicitly_healthy and len(raw_boxes) > 0)
        organ_detected = data.get("plant_part") or (data.get("host_plant", {}).get("part_analyzed") if isinstance(data.get("host_plant"), dict) else None) or predicted_organ

        disease_lbl = (
            (data.get("diagnosis", {}).get("primary_issue") if isinstance(data.get("diagnosis"), dict) else None)
            or data.get("disease_name")
            or "Tổn thương cây trồng"
        )
        conf_val = float(data.get("confidence") or (data.get("diagnosis", {}).get("confidence_score", 88) / 100.0 if isinstance(data.get("diagnosis"), dict) else 0.88))

        local_detected = bool(yolo_result and yolo_result.get("detected"))
        local_boxes = (yolo_result.get("detections") or yolo_result.get("bounding_boxes", [])) if yolo_result else []

        # Không để Gemini tự ý xóa kết quả phát hiện của mô hình local khi local đã phát hiện ổ bệnh
        if is_explicitly_healthy and local_detected and local_boxes:
            logger.info("[AI Diagnosis] Gemini trả 'Khỏe mạnh' nhưng mô hình local đã phát hiện ổ bệnh; bảo toàn kết quả local.")
            raw_boxes = local_boxes
            is_explicitly_healthy = False
            disease_lbl = yolo_result.get("disease_name") or disease_lbl
            if "khỏe" in disease_lbl.lower():
                disease_lbl = "Phát hiện tổn thương thực vật"
            data["health_status"] = "Bất thường / Có triệu chứng hại"
            if isinstance(data.get("diagnosis"), dict):
                data["diagnosis"]["primary_issue"] = disease_lbl
            data["disease_name"] = disease_lbl
            data["scientific_name"] = yolo_result.get("scientific_name") or data.get("scientific_name", "N/A")
            conf_val = float(yolo_result.get("confidence") or conf_val)
            data["confidence"] = conf_val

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
            # Render grounded bounding boxes lên ảnh OpenCV nếu có box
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
            elif raw_boxes:
                img_h, img_w = (img_bgr.shape[:2]) if img_bgr is not None else (None, None)
                normalized_dets = normalize_and_constrain_detections(
                    raw_boxes,
                    default_disease=disease_lbl,
                    default_confidence=conf_val,
                    img_w=img_w,
                    img_h=img_h
                )
                data["detections"] = normalized_dets
                data["bounding_boxes"] = normalized_dets
                data["detections_count"] = len(normalized_dets)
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
        data["is_healthy"] = not bool(data.get("detected", False))
        data["visual_symptoms"] = (
            ", ".join(data.get("observed_symptoms", []))
            if data.get("observed_symptoms")
            else "Quan sát trực tiếp trên mẫu cây"
        )
        data["symptoms_observed"] = data.get("observed_symptoms", [])
        data["model_version"] = "Hybrid-v2.5 (MobileNetV3-48cls + Gemini-Multimodal-Grounding)"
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
        logger.warning(f"Gemini Vision call failed, preserving local result: {e}")
        return _build_local_only_result(
            yolo_result,
            symptoms=symptoms,
            crop_type=crop_type,
            gemini_status="failed",
            has_image=bool(image_url)
        )

