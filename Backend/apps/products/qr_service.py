import os
import io
import base64
import qrcode

CLIENT_URL = os.getenv("CLIENT_URL", "http://localhost:3000")

def get_trace_url(identifier: str, origin: str = None) -> str:
    base = (origin or CLIENT_URL).rstrip('/')
    return f"{base}/trace/{identifier}"

def generate_qr_data_url(text: str) -> str:
    """Sinh chuỗi Base64 Data URL chuẩn PNG cho mã QR"""
    qr = qrcode.QRCode(
        version=1,
        error_correction=qrcode.constants.ERROR_CORRECT_H,
        box_size=10,
        border=2,
    )
    qr.add_data(text)
    qr.make(fit=True)
    img = qr.make_image(fill_color="#1b5e20", back_color="white")
    
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    b64_str = base64.b64encode(buf.getvalue()).decode("utf-8")
    return f"data:image/png;base64,{b64_str}"
