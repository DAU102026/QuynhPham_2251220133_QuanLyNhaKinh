"""
=============================================================================
HỆ THỐNG ENUM QUẢN LÝ TẬP TRUNG TOÀN HỆ THỐNG (SYSTEM CENTRAL ENUMS)
=============================================================================
Cung cấp định nghĩa chuẩn (Single Source of Truth) cho tất cả các trạng thái,
vai trò, phân loại trong hệ thống Nông trại Thông minh GreenHouse.

Kế thừa django.db.models.TextChoices để:
  1. So sánh trực tiếp với chuỗi (vd: role == "admin" trả về True).
  2. Tương thích 100% với MongoDB BSON và dữ liệu legacy.
  3. Cung cấp sẵn .values, .choices, .labels, .has_value(), .get_label(), .get_meta().
"""

from django.db.models import TextChoices
from typing import Dict, Any


class AppTextChoices(TextChoices):
    """Lớp Base Enum kế thừa từ TextChoices của Django"""

    @classmethod
    def has_value(cls, val: Any) -> bool:
        """Kiểm tra một giá trị có nằm trong enum hay không"""
        return val in cls.values

    @classmethod
    def get_label(cls, val: Any) -> str:
        """Lấy nhãn tiếng Việt tương ứng"""
        for choice_val, label in cls.choices:
            if choice_val == val:
                return label
        return str(val)

    @classmethod
    def get_meta(cls) -> Dict[str, Dict[str, Any]]:
        """Lấy toàn bộ metadata (nhãn, màu badge, icon) phục vụ API frontend/mobile"""
        meta_dict = ENUM_METADATA.get(cls.__name__, {})
        res = {}
        for val, label in cls.choices:
            extra = meta_dict.get(val, {})
            res[val] = {
                "value": val,
                "label": label,
                "color": extra.get("color", "slate"),
                "icon": extra.get("icon", "•"),
            }
        return res


# =============================================================================
# 1. PHÂN HỆ NGƯỜI DÙNG & PHÂN QUYỀN (USERS & ACCESS CONTROL)
# =============================================================================

class UserRole(AppTextChoices):
    ADMIN = "admin", "Quản trị viên"
    MANAGER = "manager", "Quản lý nông trại"
    STAFF = "staff", "Kỹ thuật viên"
    USER = "user", "Người dùng"


class UserGender(AppTextChoices):
    MALE = "male", "Nam"
    FEMALE = "female", "Nữ"
    OTHER = "other", "Khác"


# =============================================================================
# 2. PHÂN HỆ CƠ SỞ VẬT CHẤT & LUỐNG CANH TÁC (INFRASTRUCTURE & BEDS)
# =============================================================================

class BedStatus(AppTextChoices):
    EMPTY = "empty", "Luống trống (Đất nghỉ)"
    AVAILABLE = "available", "Sẵn sàng sử dụng"
    PLANTED = "planted", "Đang canh tác"
    OCCUPIED = "occupied", "Đang canh tác"
    HARVESTED = "harvested", "Đã thu hoạch"
    UNDER_RENOVATION = "under_renovation", "Đang cải tạo đất"
    MAINTENANCE = "maintenance", "Đang bảo trì"


class GrowthStatus(AppTextChoices):
    NONE = "none", "Chưa canh tác"
    EXCELLENT = "excellent", "Phát triển xuất sắc"
    GOOD = "good", "Sinh trưởng tốt"
    AVERAGE = "average", "Sinh trưởng trung bình"
    POOR = "poor", "Sinh trưởng kém / Còi cọc"


class PestStatus(AppTextChoices):
    NONE = "none", "Không có sâu bệnh"
    LOW = "low", "Nhiễm bệnh nhẹ"
    MEDIUM = "medium", "Nhiễm bệnh trung bình"
    HIGH = "high", "Bùng phát dịch bệnh nghiêm trọng"


class GrowthStage(AppTextChoices):
    NONE = "none", "Chưa canh tác"
    GIEO_UOM = "gieo_uom", "Gieo / Ươm mầm"
    CAY_CON = "cay_con", "Cây con xuất vườn"
    PHAT_TRIEN = "phat_trien", "Phát triển thân lá"
    RA_HOA = "ra_hoa", "Ra hoa thụ phấn"
    DAU_QUA = "dau_qua", "Đậu quả / Tạo củ"
    THU_HOACH = "thu_hoach", "Thu hoạch nông sản"


# =============================================================================
# 3. PHÂN HỆ CANH TÁC, MÙA VỤ & CHĂM SÓC (CULTIVATION & CROP CYCLES)
# =============================================================================

class CropCycleStatus(AppTextChoices):
    PLANNED = "PLANNED", "Dự kiến lập kế hoạch"
    ACTIVE = "ACTIVE", "Đang trồng / Canh tác"
    HARVESTING = "HARVESTING", "Đang thu hoạch"
    COMPLETED = "COMPLETED", "Đã hoàn thành vụ"
    CANCELLED = "CANCELLED", "Đã hủy bỏ vụ"


class CropCycleStage(AppTextChoices):
    GIEO_UOM = "gieo_uom", "Gieo / Ươm hạt"
    CAY_CON = "cay_con", "Cây con xuất vườn"
    PHAT_TRIEN = "phat_trien", "Phát triển thân lá"
    RA_HOA = "ra_hoa", "Ra hoa thụ phấn"
    DAU_QUA = "dau_qua", "Đậu quả / Tạo củ"
    THU_HOACH = "thu_hoach", "Thu hoạch nông sản"


class BedAllocationStatus(AppTextChoices):
    ACTIVE = "active", "Đang canh tác"
    HARVESTING = "harvesting", "Đang thu hoạch"
    COMPLETED = "completed", "Đã thu hoạch hoàn tất"


class CareTaskType(AppTextChoices):
    TUOI_NUOC = "tuoi_nuoc", "Tưới nước nhỏ giọt"
    BON_PHAN = "bon_phan", "Bón phân hữu cơ"
    PHUN_THUOC = "phun_thuoc", "Phun chế phẩm sinh học"
    TIA_CANH = "tia_canh", "Tỉa cành / Bấm ngọn"
    LAM_GIAN = "lam_gian", "Làm giàn / Buộc dây"
    VE_SINH = "ve_sinh", "Vệ sinh làm cỏ"
    KIEM_TRA = "kiem_tra", "Kiểm tra sâu bệnh"
    KHAC = "khac", "Công việc khác"


class CareTaskStatus(AppTextChoices):
    PENDING = "pending", "Chờ thực hiện"
    SCHEDULED = "scheduled", "Đã lên lịch"
    IN_PROGRESS = "in_progress", "Đang thực hiện"
    COMPLETED = "completed", "Đã hoàn thành"
    DELAYED = "delayed", "Đã hoãn"
    CANCELLED = "cancelled", "Đã hủy bỏ"
    SKIPPED = "skipped", "Bỏ qua"


class CareTaskShift(AppTextChoices):
    MORNING = "morning", "Ca sáng (07:00 - 11:30)"
    AFTERNOON = "afternoon", "Ca chiều (13:30 - 17:30)"


class SeedBatchStatus(AppTextChoices):
    AVAILABLE = "available", "Sẵn sàng gieo trồng"
    RESERVED = "reserved", "Đã được đặt trước"
    DEPLETED = "depleted", "Đã hết kho"
    INACTIVE = "inactive", "Ngưng sử dụng"
    EXPIRED = "expired", "Đã hết hạn sử dụng"
    DISPOSED = "disposed", "Đã hủy / thanh lý"


class SeedQualityStatus(AppTextChoices):
    PASSED = "passed", "Đạt chuẩn kiểm định F1"
    TESTING = "testing", "Đang kiểm nghiệm nảy mầm"
    FAILED = "failed", "Không đạt tiêu chuẩn"


class SeedUnit(AppTextChoices):
    HAT = "hạt", "Hạt giống"
    CAY_CON = "cây con", "Cây con giống"
    GOI = "gói", "Gói hạt"
    KG = "kg", "Kilogram (kg)"


class VegetableSoilType(AppTextChoices):
    LOAMY = "Loamy", "Đất thịt màu mỡ"
    CLAY = "Clay", "Đất sét giữ nước"
    SANDY = "Sandy", "Đất cát pha"
    SILTY = "Silty", "Đất phù sa / bùn (Silty)"
    PEATY = "Peaty", "Đất than bùn hữu cơ"
    SALINE = "Saline", "Đất nhiễm mặn"


# =============================================================================
# 4. PHÂN HỆ CẢM BIẾN IOT & CẢNH BÁO (IOT SENSORS & ALERTS)
# =============================================================================

class AlertType(AppTextChoices):
    ENVIRONMENT = "environment", "Môi trường vi khí hậu"
    IRRIGATION = "irrigation", "Hệ thống tưới tiêu"
    PEST = "pest", "Nguy cơ sâu bệnh"
    EQUIPMENT = "equipment", "Sự cố thiết bị IoT"
    PRODUCTION = "production", "Tiến độ sản xuất"
    TASK = "task", "Nhiệm vụ chăm sóc"


class AlertSeverity(AppTextChoices):
    INFO = "info", "Thông tin"
    WARNING = "warning", "Cảnh báo"
    CRITICAL = "critical", "Nghiêm trọng (Nguy cấp)"


class AlertStatus(AppTextChoices):
    ACTIVE = "active", "Đang cảnh báo"
    ACKNOWLEDGED = "acknowledged", "Đã tiếp nhận xử lý"
    RESOLVED = "resolved", "Đã giải quyết xong"


class AlertMetric(AppTextChoices):
    TEMPERATURE = "temperature", "Nhiệt độ không khí (°C)"
    HUMIDITY = "humidity", "Độ ẩm không khí (%)"
    SOIL_MOISTURE = "soilMoisture", "Độ ẩm đất (%)"
    LIGHT = "light", "Cường độ ánh sáng (Lux)"


# =============================================================================
# 5. PHÂN HỆ NÔNG SẢN & ĐÓNG GÓI (PRODUCTS & PACKAGING)
# =============================================================================

class ProductStatus(AppTextChoices):
    HARVESTED = "harvested", "Đã thu hoạch"
    PROCESSING = "processing", "Đang sơ chế / Phân loại"
    PACKAGED = "packaged", "Đã đóng gói dán tem QR"
    IN_STORAGE = "in_storage", "Lưu kho thành phẩm"
    HANDED_OVER = "handed_over", "Đã bàn giao"
    SHIPPED = "shipped", "Đang vận chuyển"
    DELIVERED = "delivered", "Đã giao hàng thành công"


class ProductQuality(AppTextChoices):
    EXCELLENT = "excellent", "Loại 1 - VietGAP Xuất sắc"
    GOOD = "good", "Loại 2 - Chuẩn VietGAP"
    AVERAGE = "average", "Loại 3 - Tiêu chuẩn cơ bản"
    POOR = "poor", "Loại 4 - Hàng xả / Chế biến"


class ProductUnit(AppTextChoices):
    KG = "kg", "Kilogram (kg)"
    BUNDLE = "bundle", "Bó / Túi"
    PIECE = "piece", "Quả / Trái / Cây"
    BOX = "thung", "Thùng"
    CARTON = "hop", "Hộp"
    TRAY = "khay", "Khay"


# =============================================================================
# 6. PHÂN HỆ THÔNG BÁO HỆ THỐNG (NOTIFICATIONS)
# =============================================================================

class NotificationType(AppTextChoices):
    CARE = "care", "Lịch chăm sóc"
    CROP_CYCLE = "crop_cycle", "Vụ mùa canh tác"
    SEED_BATCH = "seed_batch", "Lô hạt giống"
    GREENHOUSE = "greenhouse", "Nhà kính & Luống"
    PEST = "pest", "Cảnh báo sâu bệnh"
    SENSOR_ALERT = "sensor_alert", "Cảm biến vượt ngưỡng"
    HARVEST = "harvest", "Thu hoạch vụ mùa"
    USER_ROLE = "user_role", "Phân quyền người dùng"
    SYSTEM = "system", "Thông báo hệ thống"


class NotificationSeverity(AppTextChoices):
    INFO = "info", "Thông tin"
    SUCCESS = "success", "Thành công"
    WARNING = "warning", "Cảnh báo"
    DANGER = "danger", "Nguy hiểm"


# =============================================================================
# METADATA TÙY BIẾN CHO GIAO DIỆN (COLORS & ICONS)
# =============================================================================

ENUM_METADATA = {
    "UserRole": {
        "admin": {"color": "purple", "icon": "👑"},
        "manager": {"color": "blue", "icon": "👔"},
        "staff": {"color": "emerald", "icon": "👷"},
        "user": {"color": "slate", "icon": "👤"},
    },
    "BedStatus": {
        "empty": {"color": "sky", "icon": "⚪"},
        "planted": {"color": "emerald", "icon": "🟢"},
        "harvested": {"color": "amber", "icon": "🟡"},
        "under_renovation": {"color": "orange", "icon": "🟠"},
    },
    "GrowthStatus": {
        "none": {"color": "slate", "icon": "⚪"},
        "excellent": {"color": "emerald", "icon": "🌟"},
        "good": {"color": "teal", "icon": "🌱"},
        "average": {"color": "amber", "icon": "🌿"},
        "poor": {"color": "rose", "icon": "🥀"},
    },
    "GrowthStage": {
        "none": {"color": "slate", "icon": "⚪"},
        "gieo_uom": {"color": "blue", "icon": "🌱"},
        "cay_con": {"color": "teal", "icon": "🌿"},
        "phat_trien": {"color": "emerald", "icon": "🍃"},
        "ra_hoa": {"color": "pink", "icon": "🌸"},
        "dau_qua": {"color": "orange", "icon": "🍅"},
        "thu_hoach": {"color": "amber", "icon": "🌾"},
    },
    "PestStatus": {
        "none": {"color": "emerald", "icon": "🛡️"},
        "low": {"color": "amber", "icon": "⚠️"},
        "medium": {"color": "orange", "icon": "🐛"},
        "high": {"color": "rose", "icon": "🚨"},
    },
    "CropCycleStatus": {
        "PLANNED": {"color": "blue", "icon": "📋"},
        "ACTIVE": {"color": "emerald", "icon": "🌱"},
        "HARVESTING": {"color": "amber", "icon": "🧺"},
        "COMPLETED": {"color": "purple", "icon": "✅"},
        "CANCELLED": {"color": "rose", "icon": "❌"},
    },
    "CropCycleStage": {
        "gieo_uom": {"color": "blue", "icon": "🌰"},
        "cay_con": {"color": "teal", "icon": "🌱"},
        "phat_trien": {"color": "emerald", "icon": "🌿"},
        "ra_hoa": {"color": "pink", "icon": "🌸"},
        "dau_qua": {"color": "orange", "icon": "🍅"},
        "thu_hoach": {"color": "amber", "icon": "🌾"},
    },
    "CareTaskType": {
        "tuoi_nuoc": {"color": "cyan", "icon": "💧"},
        "bon_phan": {"color": "amber", "icon": "🧪"},
        "phun_thuoc": {"color": "purple", "icon": "🌿"},
        "tia_canh": {"color": "teal", "icon": "✂️"},
        "lam_gian": {"color": "emerald", "icon": "🎋"},
        "ve_sinh": {"color": "slate", "icon": "🧹"},
        "kiem_tra": {"color": "blue", "icon": "🔍"},
        "khac": {"color": "slate", "icon": "📝"},
    },
    "CareTaskStatus": {
        "pending": {"color": "blue", "icon": "⏰"},
        "scheduled": {"color": "blue", "icon": "⏰"},
        "in_progress": {"color": "amber", "icon": "⚡"},
        "completed": {"color": "emerald", "icon": "✅"},
        "delayed": {"color": "orange", "icon": "⏸️"},
        "cancelled": {"color": "slate", "icon": "🚫"},
        "skipped": {"color": "gray", "icon": "⏭️"},
    },
    "CareTaskShift": {
        "morning": {"color": "amber", "icon": "🌅"},
        "afternoon": {"color": "orange", "icon": "🌇"},
    },
    "SeedBatchStatus": {
        "available": {"color": "emerald", "icon": "🌱"},
        "reserved": {"color": "amber", "icon": "📦"},
        "depleted": {"color": "rose", "icon": "⏳"},
        "inactive": {"color": "slate", "icon": "🚫"},
        "expired": {"color": "rose", "icon": "⚠️"},
        "disposed": {"color": "stone", "icon": "🗑️"},
    },
    "SeedQualityStatus": {
        "passed": {"color": "emerald", "icon": "🏅"},
        "testing": {"color": "blue", "icon": "🔬"},
        "failed": {"color": "rose", "icon": "❌"},
    },
    "AlertType": {
        "environment": {"color": "blue", "icon": "🌡️"},
        "irrigation": {"color": "cyan", "icon": "💧"},
        "pest": {"color": "rose", "icon": "🐛"},
        "equipment": {"color": "orange", "icon": "⚙️"},
        "production": {"color": "emerald", "icon": "🌾"},
        "task": {"color": "purple", "icon": "📋"},
    },
    "AlertSeverity": {
        "info": {"color": "blue", "icon": "ℹ️"},
        "warning": {"color": "amber", "icon": "⚠️"},
        "critical": {"color": "rose", "icon": "🚨"},
    },
    "AlertStatus": {
        "active": {"color": "rose", "icon": "🔥"},
        "acknowledged": {"color": "amber", "icon": "👀"},
        "resolved": {"color": "emerald", "icon": "✅"},
    },
    "ProductStatus": {
        "processing": {"color": "blue", "icon": "⚙️"},
        "packaged": {"color": "amber", "icon": "📦"},
        "shipped": {"color": "purple", "icon": "🚚"},
        "delivered": {"color": "emerald", "icon": "✅"},
    },
}

ALL_SYSTEM_ENUMS = {
    "UserRole": UserRole,
    "UserGender": UserGender,
    "BedStatus": BedStatus,
    "GrowthStatus": GrowthStatus,
    "GrowthStage": GrowthStage,
    "PestStatus": PestStatus,
    "CropCycleStatus": CropCycleStatus,
    "CropCycleStage": CropCycleStage,
    "BedAllocationStatus": BedAllocationStatus,
    "CareTaskType": CareTaskType,
    "CareTaskStatus": CareTaskStatus,
    "CareTaskShift": CareTaskShift,
    "SeedBatchStatus": SeedBatchStatus,
    "SeedQualityStatus": SeedQualityStatus,
    "SeedUnit": SeedUnit,
    "VegetableSoilType": VegetableSoilType,
    "AlertType": AlertType,
    "AlertSeverity": AlertSeverity,
    "AlertStatus": AlertStatus,
    "AlertMetric": AlertMetric,
    "ProductStatus": ProductStatus,
    "ProductQuality": ProductQuality,
    "ProductUnit": ProductUnit,
    "NotificationType": NotificationType,
    "NotificationSeverity": NotificationSeverity,
}

ALL_ENUMS = ALL_SYSTEM_ENUMS
