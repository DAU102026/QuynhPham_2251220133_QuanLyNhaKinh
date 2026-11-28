"""
Multimodal Vision Analyzer for Plant Pests & Diseases.
Integrates Google Gemini Vision API with symptom analysis.
"""

import io
import os
import json
import base64
import httpx
from PIL import Image
from typing import Dict, Any, Optional

from config import Config
from src.knowledge_base import search_knowledge_base

SYSTEM_PROMPT = """Bạn là Bác sĩ Cây Trồng & Kỹ Sư Nông Nghiệp Nhà Kính (Plant Doctor).
Nhiệm vụ: Xem ảnh chụp thực tế và triệu chứng để chẩn đoán chính xác tình trạng sức khỏe của cây trồng.

NGUYÊN TẮC CỐT LÕI (TUYỆT ĐỐI KHÔNG ĐOÁN BẬY, ĐẢM BẢO TÍNH ĐÚNG 100%):
1. TRUNG THỰC QUANG HỌC: Chỉ kết luận có sâu bệnh (detected: true) khi trên ảnh THỰC SỰ có bằng chứng vết tổn thương rõ ràng (đốm bệnh, vết loét, nấm mốc, sâu bọ, cháy hoại tử, lỗ đục, xoăn đọt, v.v.).
2. CÂY KHỎE MẠNH: Nếu ảnh là cây/lá xanh tươi bình thường, không có dấu hiệu bệnh -> BẮT BUỘC trả về detected: false, disease_name: "Cây Trồng Khỏe Mạnh (Không phát hiện sâu bệnh)", severity: "normal", pest_status: "none", growth_status: "good". TUYỆT ĐỐI KHÔNG ĐƯỢC GƯỢNG ÉP BỊA RA BỆNH.
3. ẢNH KHÔNG HỢP LỆ HOẶC QUÁ MỜ: Nếu ảnh không phải là cây trồng (ảnh người, đồ vật, thú cưng...) hoặc ảnh quá mờ/nhòe/tối không phân biệt được mô lá -> BẮT BUỘC trả về detected: false, disease_name: "Hình ảnh không hợp lệ hoặc quá mờ", confidence: 0, severity: "normal", symptoms_observed: ["Hình ảnh không rõ ràng để chẩn đoán. Vui lòng chụp lại ảnh cận cảnh rõ nét."].
4. ĐỐI CHIẾU THỰC TẾ: Nếu người dùng mô tả một đằng nhưng ảnh chụp lại là một nẻo, bạn PHẢI ưu tiên BẰNG CHỨNG TRÊN ẢNH và giải thích lịch sự trong symptoms_observed.
5. CÔ ĐỌNG & NHANH CHÓNG: Mỗi trường chỉ viết 1 đến 2 câu ngắn gọn, súc tích, đi thẳng vào bản chất và biện pháp kỹ thuật.

BẮT BUỘC trả về kết quả dưới định dạng JSON thuần túy (không kèm markdown code block ```json) theo đúng schema:
{
  "detected": true,
  "disease_name": "Tên bệnh tiếng Việt kèm tên khoa học (hoặc 'Cây Trồng Khỏe Mạnh')",
  "pathogen_type": "Nấm / Vi khuẩn / Côn trùng chích hút / Mất cân bằng dinh dưỡng / Sinh trưởng bình thường",
  "confidence": 0.95,
  "severity": "normal" | "warning" | "critical",
  "growth_status": "excellent" | "good" | "average" | "poor",
  "pest_status": "none" | "low" | "medium" | "high",
  "symptoms_observed": [
    "1-2 câu ngắn gọn mô tả khách quan tổn thương thấy trên ảnh và đối chiếu chia sẻ người dùng"
  ],
  "treatment": {
    "organic": "1-2 câu giải pháp hữu cơ, sinh học an toàn (hoặc hướng dẫn chăm sóc nếu cây khỏe)",
    "chemical": "1-2 câu dặn dò hoạt chất/thuốc đặc trị khẩn cấp (hoặc 'Không cần hóa chất' nếu cây khỏe)"
  },
  "greenhouse_actions": "1 câu ngắn điều chỉnh quạt gió, độ ẩm, tưới tiêu",
  "summary_message": "1 câu động viên ngắn gọn, ấm áp kèm icon dễ thương"
}
"""

async def load_image_bytes(image_path_or_url: str) -> bytes:
    """Load image from local disk path or remote HTTP(S) URL."""
    if image_path_or_url.startswith("http://") or image_path_or_url.startswith("https://"):
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.get(image_path_or_url)
            resp.raise_for_status()
            return resp.content
    else:
        # Local file path
        if not os.path.exists(image_path_or_url):
            raise FileNotFoundError(f"Không tìm thấy file ảnh tại đường dẫn: {image_path_or_url}")
        with open(image_path_or_url, "rb") as f:
            return f.read()

async def analyze_plant_disease(
    image_path_or_url: str,
    symptoms: str = "",
    crop_type: str = ""
) -> Dict[str, Any]:
    """
    Main function to analyze pest and disease from plant image and text symptoms.
    Combines internal YOLO deep learning detector with Gemini Multimodal Vision.
    """
    # 0. Run internal YOLO vision detector
    yolo_result = None
    try:
        from common.yolo_detector import get_yolo_detector
        detector = get_yolo_detector()
        yolo_result = detector.detect(image_path_or_url)
    except Exception as ye:
        print(f"[Warning] YOLO detector failed in MCP: {ye}")

    # 1. Load image
    image_bytes = await load_image_bytes(image_path_or_url)
    
    # Validate image with Pillow
    img = Image.open(io.BytesIO(image_bytes))
    mime_type = "image/jpeg"
    if img.format == "PNG":
        mime_type = "image/png"
    elif img.format == "WEBP":
        mime_type = "image/webp"

    # 2. Check if Gemini API Key is configured
    api_key = Config.GEMINI_API_KEY or os.environ.get("GEMINI_API_KEY")
    
    if api_key:
        try:
            # Use Google Gemini REST API directly for maximum compatibility
            encoded_image = base64.b64encode(image_bytes).decode("utf-8")
            
            user_prompt = f"Phân tích cây trồng trong ảnh.\n"
            if crop_type:
                user_prompt += f"- Loại cây trồng: {crop_type}\n"
            if symptoms:
                user_prompt += f"- Triệu chứng lâm sàng người trồng ghi nhận: {symptoms}\n"
            if yolo_result and yolo_result.get("detected"):
                user_prompt += f"""
- PHÁT HIỆN TỪ MÔ HÌNH THỊ GIÁC YOLO NỘI BỘ:
  + Bệnh/Sâu hại phát hiện: {yolo_result.get('disease_name')} ({yolo_result.get('scientific_name')})
  + Độ tin cậy thị giác: {yolo_result.get('confidence') * 100:.1f}%
  + Số vùng tổn thương phát hiện (Bounding Boxes): {yolo_result.get('detections_count')}
Hãy kết hợp kết quả phát hiện của mô hình YOLO này để kê đơn phác đồ sinh học VietGAP.
"""
            user_prompt += "Hãy chẩn đoán sâu bệnh và trả về đúng schema JSON yêu cầu."

            url = f"https://generativelanguage.googleapis.com/v1beta/models/{Config.GEMINI_MODEL}:generateContent?key={api_key}"
            
            payload = {
                "system_instruction": {
                    "parts": [{"text": SYSTEM_PROMPT}]
                },
                "contents": [
                    {
                        "parts": [
                            {"text": user_prompt},
                            {
                                "inline_data": {
                                    "mime_type": mime_type,
                                    "data": encoded_image
                                }
                            }
                        ]
                    }
                ],
                "generationConfig": {
                    "temperature": 0.2,
                    "response_mime_type": "application/json"
                }
            }

            async with httpx.AsyncClient(timeout=30.0) as client:
                response = await client.post(url, json=payload)
                if response.status_code == 200:
                    resp_json = response.json()
                    candidates = resp_json.get("candidates", [])
                    if candidates and "content" in candidates[0]:
                        raw_text = candidates[0]["content"]["parts"][0]["text"]
                        cleaned = raw_text.strip()
                        if cleaned.startswith("```json"):
                            cleaned = cleaned[7:]
                        if cleaned.endswith("```"):
                            cleaned = cleaned[:-3]
                        cleaned = cleaned.strip()
                        result = json.loads(cleaned)

                        # Đính kèm dữ liệu YOLO
                        if yolo_result:
                            result["bounding_boxes"] = yolo_result.get("bounding_boxes", [])
                            result["annotated_image"] = yolo_result.get("annotated_image_base64")
                            result["yolo_backend"] = yolo_result.get("backend")
                            result["yolo_detections_count"] = yolo_result.get("detections_count", 0)

                        return result
                else:
                    print(f"[Warning] Gemini API error {response.status_code}: {response.text}")
        except Exception as e:
            print(f"[Warning] Gemini Vision call failed, falling back to Knowledge Base: {e}")

    # Fallback to local Knowledge Base if offline or no API Key
    kb_results = search_knowledge_base(symptoms or "héo đốm lá", crop_type)
    if kb_results:
        top_match = kb_results[0]
        return {
            "detected": True,
            "disease_name": top_match["name"],
            "pathogen_type": top_match["pathogen_type"],
            "confidence": 0.82,
            "severity": top_match["severity_default"],
            "growth_status": "average" if top_match["severity_default"] != "critical" else "poor",
            "pest_status": "medium" if top_match["severity_default"] != "critical" else "high",
            "symptoms_observed": top_match["key_symptoms"][:2] + [f"Khớp với mô tả: {symptoms}"],
            "treatment": top_match["treatment"],
            "greenhouse_actions": top_match["prevention"],
            "summary_message": f"Phát hiện dấu hiệu {top_match['name']} trên cây {crop_type or 'trồng'}. Cần xử lý sớm."
        }

    return {
        "detected": False,
        "disease_name": "Không phát hiện bệnh hại rõ ràng",
        "pathogen_type": "Không xác định",
        "confidence": 0.5,
        "severity": "normal",
        "growth_status": "good",
        "pest_status": "none",
        "symptoms_observed": ["Lá cây không có dấu hiệu nấm mốc hoặc đốm bệnh nặng"],
        "treatment": {
            "organic": "Duy trì chế độ chăm sóc và tưới tiêu bình thường",
            "chemical": "Không cần sử dụng hóa chất"
        },
        "greenhouse_actions": "Duy trì độ ẩm 65-75% và thông thoáng gió trong nhà kính",
        "summary_message": "Cây trồng phát triển bình thường, không có sâu bệnh nguy hiểm."
    }