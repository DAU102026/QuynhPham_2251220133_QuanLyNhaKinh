import cloudinary
import cloudinary.uploader
import logging

logger = logging.getLogger(__name__)

def upload_image_to_cloudinary(file_obj, folder="greenhouse"):
    """Tải ảnh lên Cloudinary và trả về đường dẫn secure_url"""
    if not file_obj:
        return None
    try:
        result = cloudinary.uploader.upload(
            file_obj,
            folder=folder,
            resource_type="image"
        )
        return result.get("secure_url")
    except Exception as e:
        logger.error(f"Lỗi khi upload ảnh lên Cloudinary: {e}")
        return None
