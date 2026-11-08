"""
Centralized System Enums (Single Source of Truth)
Định nghĩa toàn bộ Enums chuẩn hóa cho toàn hệ thống Quản lý Nhà kính
"""

from enum import Enum, EnumMeta

class SystemEnumMeta(EnumMeta):
    @property
    def values(cls):
        return tuple(item.value for item in cls)

    @property
    def choices(cls):
        return tuple((item.value, item.label) for item in cls)

class BaseSystemEnum(Enum, metaclass=SystemEnumMeta):
    @property
    def label(self):
        return getattr(self, '_label_', self.value)

    def __new__(cls, value, label=None):
        obj = object.__new__(cls)
        obj._value_ = value
        obj._label_ = label or value
        return obj

    @classmethod
    def has_value(cls, value):
        return value in cls.values

    @classmethod
    def get_label(cls, value):
        for item in cls:
            if item.value == value:
                return item.label
        return value

    @classmethod
    def get_meta(cls):
        return {
            item.value: {
                "label": item.label,
                "name": item.name
            }
            for item in cls
        }


# ── 1. USER & PHÂN QUYỀN ──
class UserRole(BaseSystemEnum):
    ADMIN = ('admin', 'Quản trị viên')
    MANAGER = ('manager', 'Quản lý trang trại')
    STAFF = ('staff', 'Kỹ thuật viên')
    USER = ('user', 'Khách hàng')

class UserGender(BaseSystemEnum):
    MALE = ('male', 'Nam')
    FEMALE = ('female', 'Nữ')
    OTHER = ('other', 'Khác')


# ── 2. CƠ SỞ HẠ TẦNG NHÀ KÍNH & LUỐNG ĐẤT ──
class BedStatus(BaseSystemEnum):
    EMPTY = ('empty', 'Luống trống')
    PLANTED = ('planted', 'Đang canh tác')
    MAINTENANCE = ('maintenance', 'Đang bảo trì')
    RESTING = ('resting', 'Đang phơi / cải tạo đất')

class GrowthStatus(BaseSystemEnum):
    NONE = ('none', 'Chưa có cây')
    GOOD = ('good', 'Phát triển tốt')
    NORMAL = ('normal', 'Bình thường')
    POOR = ('poor', 'Phát triển kém')
    DISEASED = ('diseased', 'Có dấu hiệu bệnh')

class GrowthStage(BaseSystemEnum):
    NONE = ('none', 'Chưa vào vụ')
    GIEO_UOM = ('gieo_uom', 'Gieo / Ươm')
    CAY_CON = ('cay_con', 'Cây con')
    PHAT_TRIEN = ('phat_trien', 'Phát triển thân lá')
    RA_HOA = ('ra_hoa', 'Ra hoa')
    DAU_QUA = ('dau_qua', 'Đậu quả')
    THU_HOACH = ('thu_hoach', 'Thu hoạch')

class PestStatus(BaseSystemEnum):
    NONE = ('none', 'Không có sâu bệnh')
    CLEAN = ('clean', 'Sạch sâu bệnh')
    WARNING = ('warning', 'Có nguy cơ')
    INFESTED = ('infested', 'Bị sâu bệnh')
    TREATED = ('treated', 'Đã xử lý')

class VegetableSoilType(BaseSystemEnum):
    LOAMY = ('loamy', 'Đất thịt tự nhiên')
    SANDY = ('sandy', 'Đất cát pha')
    CLAY = ('clay', 'Đất sét nhẹ')
    PEATY = ('peaty', 'Giá thể mùn xơ dừa')
    HYDROPONIC = ('hydroponic', 'Thủy canh tuần hoàn')


# ── 3. CANH TÁC & VỤ MÙA ──
class CropCycleStatus(BaseSystemEnum):
    PLANNED = ('planned', 'Đã lên kế hoạch')
    ACTIVE = ('active', 'Đang canh tác')
    HARVESTING = ('harvesting', 'Đang thu hoạch')
    COMPLETED = ('completed', 'Đã hoàn thành')
    CANCELLED = ('cancelled', 'Đã hủy vụ')

class CropCycleStage(BaseSystemEnum):
    GIEO_UOM = ('gieo_uom', 'Gieo / Ươm')
    CAY_CON = ('cay_con', 'Cây con')
    PHAT_TRIEN = ('phat_trien', 'Phát triển thân lá')
    RA_HOA = ('ra_hoa', 'Ra hoa')
    DAU_QUA = ('dau_qua', 'Đậu quả')
    THU_HOACH = ('thu_hoach', 'Thu hoạch')

class BedAllocationStatus(BaseSystemEnum):
    ACTIVE = ('active', 'Đang sử dụng')
    HARVESTED = ('harvested', 'Đã thu hoạch')
    CANCELLED = ('cancelled', 'Đã hủy')

class CareTaskType(BaseSystemEnum):
    TUOI_NUOC = ('tuoi_nuoc', 'Tưới nước')
    BON_PHAN = ('bon_phan', 'Bón phân')
    PHUN_THUOC = ('phun_thuoc', 'Phòng trừ sâu bệnh')
    TIA_CANH = ('tia_canh', 'Tỉa cành / Bấm ngọn')
    LAM_CO = ('lam_co', 'Làm cỏ / Xới đất')
    THU_HOACH = ('thu_hoach', 'Thu hoạch')
    KIEM_TRA = ('kiem_tra', 'Kiểm tra sinh trưởng')

class CareTaskStatus(BaseSystemEnum):
    SCHEDULED = ('scheduled', 'Đã lên lịch')
    PENDING = ('pending', 'Chờ xử lý')
    IN_PROGRESS = ('in_progress', 'Đang thực hiện')
    COMPLETED = ('completed', 'Đã hoàn thành')
    DELAYED = ('delayed', 'Bị tạm hoãn')
    SKIPPED = ('skipped', 'Bỏ qua')
    CANCELLED = ('cancelled', 'Đã hủy')

class CareTaskShift(BaseSystemEnum):
    MORNING = ('morning', 'Ca sáng (07:00 - 11:30)')
    AFTERNOON = ('afternoon', 'Ca chiều (13:30 - 17:30)')
    EVENING = ('evening', 'Ca tối')

class SeedBatchStatus(BaseSystemEnum):
    AVAILABLE = ('available', 'Sẵn sàng sử dụng')
    ACTIVE = ('active', 'Đang canh tác')
    DEPLETED = ('depleted', 'Đã dùng hết')
    EXPIRED = ('expired', 'Đã hết hạn sử dụng')
    INACTIVE = ('inactive', 'Tạm ngưng sử dụng')
    DISPOSED = ('disposed', 'Đã tiêu hủy')

class SeedQualityStatus(BaseSystemEnum):
    PASSED = ('passed', 'Đạt tiêu chuẩn F1')
    WARNING = ('warning', 'Tỷ lệ nảy mầm thấp')
    FAILED = ('failed', 'Không đạt chuẩn')

class SeedUnit(BaseSystemEnum):
    HAT = ('hat', 'Hạt')
    G = ('g', 'Gram')
    KG = ('kg', 'Kilogram')
    GOI = ('goi', 'Gói / Bao')
    CAY = ('cay', 'Cây con')


# ── 4. IOT & CẢM BIẾN MÔI TRƯỜNG ──
class AlertType(BaseSystemEnum):
    ENVIRONMENT = ('environment', 'Cảnh báo vi khí hậu')
    SYSTEM = ('system', 'Cảnh báo hệ thống')
    DEVICE = ('device', 'Cảnh báo thiết bị / Cảm biến')
    PEST = ('pest', 'Cảnh báo sâu bệnh')

class AlertMetric(BaseSystemEnum):
    TEMPERATURE = ('temperature', 'Nhiệt độ không khí (°C)')
    HUMIDITY = ('humidity', 'Độ ẩm không khí (%)')
    SOIL_MOISTURE = ('soilMoisture', 'Độ ẩm đất (%)')
    LIGHT = ('light', 'Cường độ ánh sáng (Lux)')
    PH = ('ph', 'Độ pH dung dịch / đất')
    EC = ('ec', 'Độ dẫn điện EC (mS/cm)')
    CO2 = ('co2', 'Nồng độ CO2 (ppm)')

class AlertSeverity(BaseSystemEnum):
    INFO = ('info', 'Thông tin')
    WARNING = ('warning', 'Cảnh báo nhẹ')
    DANGER = ('danger', 'Nguy hiểm')
    CRITICAL = ('critical', 'Khẩn cấp')

class AlertStatus(BaseSystemEnum):
    ACTIVE = ('active', 'Đang kích hoạt')
    ACKNOWLEDGED = ('acknowledged', 'Đã tiếp nhận')
    RESOLVED = ('resolved', 'Đã xử lý xong')
    DISMISSED = ('dismissed', 'Đã bỏ qua')


# ── 5. HỆ THỐNG THÔNG BÁO ──
class NotificationType(BaseSystemEnum):
    SYSTEM = ('system', 'Hệ thống')
    ALERT = ('alert', 'Cảnh báo IoT')
    CARE_TASK = ('care_task', 'Nhiệm vụ chăm sóc')
    USER_ROLE = ('user_role', 'Phân quyền tài khoản')
    CROP_CYCLE = ('crop_cycle', 'Chu kỳ mùa vụ')

class NotificationSeverity(BaseSystemEnum):
    INFO = ('info', 'Thông tin')
    SUCCESS = ('success', 'Thành công')
    WARNING = ('warning', 'Cảnh báo')
    DANGER = ('danger', 'Nguy hiểm')


# ── DICTIONARY TRA CỨU TOÀN BỘ ENUMS CHO API /api/system/enums ──
ALL_SYSTEM_ENUMS = {
    'UserRole': UserRole,
    'UserGender': UserGender,
    'BedStatus': BedStatus,
    'GrowthStatus': GrowthStatus,
    'GrowthStage': GrowthStage,
    'PestStatus': PestStatus,
    'VegetableSoilType': VegetableSoilType,
    'CropCycleStatus': CropCycleStatus,
    'CropCycleStage': CropCycleStage,
    'BedAllocationStatus': BedAllocationStatus,
    'CareTaskType': CareTaskType,
    'CareTaskStatus': CareTaskStatus,
    'CareTaskShift': CareTaskShift,
    'SeedBatchStatus': SeedBatchStatus,
    'SeedQualityStatus': SeedQualityStatus,
    'SeedUnit': SeedUnit,
    'AlertType': AlertType,
    'AlertMetric': AlertMetric,
    'AlertSeverity': AlertSeverity,
    'AlertStatus': AlertStatus,
    'NotificationType': NotificationType,
    'NotificationSeverity': NotificationSeverity,
}
