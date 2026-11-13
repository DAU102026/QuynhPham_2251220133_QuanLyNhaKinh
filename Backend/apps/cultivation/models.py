import datetime
from mongoengine import (
    Document, EmbeddedDocument, StringField, FloatField, IntField, BooleanField,
    ListField, ReferenceField, DateTimeField, DictField, EmbeddedDocumentField
)
from common.enums import (
    CropCycleStatus, CropCycleStage, BedAllocationStatus,
    CareTaskType, CareTaskStatus, SeedBatchStatus, SeedQualityStatus,
    SeedUnit, VegetableSoilType
)


class Vegetable(Document):
    meta = {
        'collection': 'vegetables',
        'auto_create_index': False,
        'strict': False,
        'indexes': [
            'name',
            'category',
        ]
    }

    name = StringField(required=True, unique=True)
    scientificName = StringField(default='')
    image = StringField(default=None)
    harvestTime = FloatField(default=None)
    growthDays = IntField(default=None)
    soilType = StringField(
        choices=VegetableSoilType.values,
        default=VegetableSoilType.LOAMY.value
    )
    categoryName = StringField(default='Rau')
    description = StringField(default='No description available')
    category = ReferenceField('Category', default=None)

    # Các thông số nông học & năng suất
    quantity = FloatField(default=None)
    minTemp = FloatField(default=None)
    maxTemp = FloatField(default=None)
    minHumidity = FloatField(default=None)
    maxHumidity = FloatField(default=None)
    expectedYield = FloatField(default=None)
    yieldUnit = StringField(default='kg/m²')

    # Trạng thái sử dụng (TC-CROP-017)
    status = StringField(default='active')  # 'active' | 'inactive'
    isActive = BooleanField(default=True)
    deactivationReason = StringField(default='')
    deactivationNote = StringField(default='')
    deactivatedAt = DateTimeField(default=None)

    # Giai đoạn sinh trưởng (TC-CROP-012): [{name, durationDays, order}]
    stages = ListField(DictField(), default=list)

    createdAt = DateTimeField(default=datetime.datetime.utcnow)
    updatedAt = DateTimeField(default=datetime.datetime.utcnow)

    def clean(self):
        if self.harvestTime is not None and self.growthDays is None:
            try:
                self.growthDays = int(round(self.harvestTime))
            except Exception:
                pass
        elif self.growthDays is not None and self.harvestTime is None:
            self.harvestTime = float(self.growthDays)
        if self.status == 'inactive':
            self.isActive = False
        elif self.status == 'active':
            self.isActive = True
        self.updatedAt = datetime.datetime.utcnow()

class SeedBatch(Document):
    meta = {
        'collection': 'seedbatches',
        'auto_create_index': True,
        'strict': False,
        'indexes': [
            'batchCode',
            'crop',
            'status',
            'qualityStatus',
            '-createdAt',
        ]
    }

    batchCode = StringField(required=True, unique=True)
    crop = ReferenceField('Vegetable', required=True)
    variety = StringField(required=True)
    supplier = StringField(default="Chưa xác định")
    receivedDate = DateTimeField(default=datetime.datetime.utcnow)
    quantity = FloatField(required=True, min_value=0)
    unit = StringField(
        choices=SeedUnit.values,
        default=SeedUnit.HAT.value
    )
    origin = StringField(default="Việt Nam")
    expiryDate = DateTimeField(default=None)
    qualityStatus = StringField(
        choices=SeedQualityStatus.values,
        default=SeedQualityStatus.PASSED.value
    )
    status = StringField(
        choices=SeedBatchStatus.values,
        default=SeedBatchStatus.AVAILABLE.value
    )
    growthDuration = FloatField(default=None)
    description = StringField(default="")
    notes = StringField(default="")

    # Thông tin bổ sung cho Lô hạt giống (TC-SEED-005, TC-SEED-017, TC-SEED-018)
    initialQuantity = FloatField(default=None) # Số lượng nhập kho ban đầu
    germinationRate = FloatField(default=None) # Tỷ lệ nảy mầm (0 - 100%)

    # Quản lý hủy/thanh lý lô hạt giống (TC-SEED-017)
    disposedQuantity = FloatField(default=0)
    disposalReason = StringField(default="")
    disposalNote = StringField(default="")
    disposedAt = DateTimeField(default=None)
    disposedBy = ReferenceField('User', default=None)

    # Trạng thái ngưng sử dụng (TC-CROP-017)
    deactivationReason = StringField(default="")
    deactivationNote = StringField(default="")
    deactivatedAt = DateTimeField(default=None)

    createdAt = DateTimeField(default=datetime.datetime.utcnow)
    updatedAt = DateTimeField(default=datetime.datetime.utcnow)

    def clean(self):
        if self.batchCode:
            self.batchCode = self.batchCode.strip().upper()
        if self.initialQuantity is None and self.quantity is not None:
            self.initialQuantity = self.quantity
        if self.expiryDate:
            now_dt = datetime.datetime.now(datetime.timezone.utc) if getattr(self.expiryDate, 'tzinfo', None) is not None else datetime.datetime.utcnow()
            if self.expiryDate < now_dt and self.status not in [SeedBatchStatus.INACTIVE.value, SeedBatchStatus.DISPOSED.value]:
                self.status = SeedBatchStatus.EXPIRED.value
        self.updatedAt = datetime.datetime.utcnow()

class BedAllocation(EmbeddedDocument):
    meta = {'strict': False}

    bed = ReferenceField('Bed', required=True)
    cage = ReferenceField('GreenhouseCage', required=True)
    greenhouse = ReferenceField('Greenhouse', required=True)

    allocatedQuantity = FloatField(required=True, min_value=1)
    areaUsed = FloatField(default=0)
    deadQuantity = FloatField(default=0)
    notes = StringField(default="")
    status = StringField(
        choices=BedAllocationStatus.values,
        default=BedAllocationStatus.ACTIVE.value
    )

class CropCycle(Document):
    meta = {
        'collection': 'cropcycles',
        'auto_create_index': True,
        'strict': False,
        'indexes': [
            'cycleCode',
            'status',
            'crop',
            'greenhouse',
            'cage',
            'bed',
            'plannedStartDate',
            '-createdAt',
            ('greenhouse', 'status'),
            ('status', 'stage'),
        ]
    }

    cycleCode = StringField(required=True, unique=True)
    name = StringField(required=True)
    greenhouse = ReferenceField('Greenhouse', default=None)
    cage = ReferenceField('GreenhouseCage', default=None)
    bed = ReferenceField('Bed', default=None)
    crop = ReferenceField('Vegetable', required=True)
    variety = StringField(default="")
    seedBatch = ReferenceField('SeedBatch', default=None)
    plannedStartDate = DateTimeField(default=datetime.datetime.utcnow)
    plannedEndDate = DateTimeField(default=None)
    expectedHarvestTime = FloatField(default=None)
    harvestTimeUnit = StringField(default="ngày")
    actualStartDate = DateTimeField(default=None)
    actualEndDate = DateTimeField(default=None)
    targetYield = FloatField(default=0)
    actualYield = FloatField(default=None)
    actualYieldDetails = ListField(DictField(), default=list)
    actualHarvestDate = DateTimeField(default=None)
    harvestRating = StringField(default="")
    yieldUnit = StringField(default="kg")
    plantedQuantity = FloatField(default=0)
    deadQuantity = FloatField(default=0)
    stage = StringField(
        choices=CropCycleStage.values,
        default=CropCycleStage.GIEO_UOM.value
    )
    status = StringField(
        choices=CropCycleStatus.values,
        default=CropCycleStatus.PLANNED.value
    )
    notes = StringField(default="")

    # Quản lý các đợt thu hoạch (HARV: TC-HARV-005, TC-HARV-006, TC-HARV-015, TC-HARV-016)
    harvestBatches = ListField(DictField(), default=list)

    # Ảnh minh họa các mức độ phát triển & Nhật ký sinh trưởng (TC-CYC-027, TC-CYC-025)
    growthStageImages = ListField(DictField(), default=list)
    growthLogs = ListField(DictField(), default=list)

    # Phân bổ nhiều luống (Multi-Bed Allocation)
    allocations = ListField(EmbeddedDocumentField(BedAllocation), default=list)

    # Lịch sử chuyển trạng thái: [{status, changedAt, changedBy, changedByName, changedByRole, note}]
    statusHistory = ListField(DictField(), default=list)

    # Mốc thời gian quan trọng (lưu riêng để query & hiển thị nhanh)
    harvestedAt  = DateTimeField(default=None)   # Thời điểm bước vào HARVESTING
    completedAt  = DateTimeField(default=None)   # Thời điểm COMPLETED
    cancelledAt  = DateTimeField(default=None)   # Thời điểm CANCELLED
    cancellationReason = StringField(default="") # Lý do hủy vụ mùa (bất khả kháng)

    # Hoàn trả tồn kho khi hủy vụ mùa chưa gieo (TC-SEED-015)
    stockRefunded = BooleanField(default=False)
    seedQuantityRefunded = FloatField(default=0)
    refundedAt = DateTimeField(default=None)

    createdAt = DateTimeField(default=datetime.datetime.utcnow)
    updatedAt = DateTimeField(default=datetime.datetime.utcnow)

    def clean(self):
        if self.cycleCode:
            self.cycleCode = self.cycleCode.strip().upper()
        # Đồng bộ tự động luống chính (primary) để tương thích ngược 100%
        if self.allocations and len(self.allocations) > 0:
            primary = self.allocations[0]
            if not self.bed or self.bed != primary.bed:
                self.bed = primary.bed
            if not self.cage or self.cage != primary.cage:
                self.cage = primary.cage
            if not self.greenhouse or self.greenhouse != primary.greenhouse:
                self.greenhouse = primary.greenhouse
        self.updatedAt = datetime.datetime.utcnow()

class CareTask(Document):
    meta = {
        'collection': 'caretasks',
        'auto_create_index': True,
        'strict': False,
        'indexes': [
            'bed',
            'cropCycle',
            'greenhouse',
            'assignedTo',
            'status',
            'taskType',
            'taskDate',
            '-performedAt',
            '-createdAt',
            ('bed', 'status'),
            ('greenhouse', 'status'),
        ]
    }

    cropCycle = ReferenceField('CropCycle', default=None)
    bed = ReferenceField('Bed', required=True)
    greenhouse = ReferenceField('Greenhouse', default=None)
    assignedTo = ReferenceField('User', default=None)
    taskType = StringField(
        choices=CareTaskType.values,
        required=True
    )
    title = StringField(required=True)
    amount = FloatField(default=0)
    unit = StringField(default="")
    performedBy = StringField(default="Kỹ thuật viên")
    performedAt = DateTimeField(default=datetime.datetime.utcnow)
    status = StringField(
        choices=CareTaskStatus.values,
        default=CareTaskStatus.COMPLETED.value
    )
    notes = StringField(default="")
    scheduledTimes = ListField(StringField(), default=list)
    nextRunAt = DateTimeField(default=None)
    lastRemindedAt = DateTimeField(default=None)
    isRecurring = BooleanField(default=True)

    # Ca làm việc & Ngày dự kiến thực hiện
    taskDate = StringField(default="")  # Định dạng YYYY-MM-DD (không bị ghi đè khi hoàn thành)
    shift = StringField(default="morning")  # 'morning' (Ca sáng: 07:00-11:30) | 'afternoon' (Ca chiều: 13:30-17:30)
    activities = ListField(DictField(), default=list)  # Ca có nhiều hoạt động: [{ taskType, title, amount, unit, notes }]

    # Thời điểm thực hiện thực tế (phân biệt rạch ròi với taskDate)
    actualStartTime = DateTimeField(default=None)  # Thời điểm bắt đầu thực tế
    actualEndTime   = DateTimeField(default=None)  # Thời điểm hoàn thành thực tế
    completedBy     = ReferenceField('User', default=None)  # Tài khoản KTV bấm hoàn thành

    # Hoãn công việc & Lý do bắt buộc
    delayedAt   = DateTimeField(default=None)  # Thời điểm hoãn
    delayReason = StringField(default="")      # Lý do hoãn công việc

    # Chuyển giao công việc (Delegation)
    delegatedAt       = DateTimeField(default=None)
    delegatedBy       = ReferenceField('User', default=None)
    delegationHistory = ListField(DictField(), default=list)  # [{ fromUserId, fromUserName, toUserId, toUserName, transferredBy, transferredByName, transferredAt, reason }]

    # Ảnh minh chứng thực tế từ điện thoại (JPG/PNG/WebP <= 5MB)
    proofImages = ListField(StringField(), default=list)
    materials = ListField(DictField(), default=list)
    materials_used = ListField(DictField(), default=list)

    # Khóa sổ khi vụ mùa COMPLETED và đã xuất bản Blockchain
    isLocked = BooleanField(default=False)
    cancellationReason = StringField(default="")

    # Lịch sử chuyển trạng thái: [{status, changedAt, changedBy, changedByName, changedByRole, note}]
    statusHistory = ListField(DictField(), default=list)
    completedAt   = DateTimeField(default=None)  # Thời điểm hoàn thành thực tế
    cancelledAt   = DateTimeField(default=None)  # Thời điểm hủy lịch

    createdAt = DateTimeField(default=datetime.datetime.utcnow)
    updatedAt = DateTimeField(default=datetime.datetime.utcnow)

    def clean(self):
        self.updatedAt = datetime.datetime.utcnow()

