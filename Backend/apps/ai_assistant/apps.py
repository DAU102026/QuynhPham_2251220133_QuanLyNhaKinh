import os
import logging
from django.apps import AppConfig

logger = logging.getLogger(__name__)

class AiAssistantConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'apps.ai_assistant'
    verbose_name = 'Agricultural AI Assistant & Vision Engine'

    def ready(self):
        """
        Khởi tạo và pre-warm mô hình YOLOv8s + MobileNetV3 một lần duy nhất khi Django khởi động.
        Tránh tình trạng nạp lại trọng số mô hình trong từng request HTTP gây nghẽn độ trễ.
        """
        # Tránh nạp trùng lặp trong tiến trình cha của Django autoreloader
        run_main = os.environ.get('RUN_MAIN') == 'true'
        no_reload = '--noreload' in os.environ.get('SERVER_SOFTWARE', '') or not os.environ.get('RUN_MAIN')

        if run_main or no_reload:
            try:
                from common.yolo_detector import get_yolo_detector
                detector = get_yolo_detector()
                logger.info(f"[AI Assistant] Pre-warmed singleton YOLO detector successfully: {detector}")
            except Exception as e:
                logger.warning(f"[AI Assistant] Warning pre-warming YOLO detector: {e}")
