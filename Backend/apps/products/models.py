import datetime
from mongoengine import (
    Document, StringField, FloatField, BooleanField,
    ListField, ReferenceField, DateTimeField, DictField
)

from common.enums import ProductStatus, ProductQuality, ProductUnit

class Category(Document):
    meta = {
        'collection': 'categories',
        'auto_create_index': False,
        'strict': False,
        'indexes': [
            'name',
        ]
    }

    name = StringField(required=True, unique=True)
    description = StringField(default='No description available')
    vegetables = ListField(ReferenceField('Vegetable'), default=list)

    createdAt = DateTimeField(default=datetime.datetime.utcnow)
    updatedAt = DateTimeField(default=datetime.datetime.utcnow)

    def clean(self):
        self.updatedAt = datetime.datetime.utcnow()

class Product(Document):
    meta = {
        'collection': 'products',
        'auto_create_index': True,
        'strict': False,
        'indexes': [
            'batchCode',
            'status',
            'category',
            'greenhouse',
            'crops',
            'cropCycle',
            '-harvestDate',
            '-createdAt',
            ('greenhouse', 'status'),
        ]
    }

    name = StringField(required=True)
    sku = StringField(default=None) # Mã SKU sản phẩm (TC-PROD-008, TC-PROD-009, TC-PROD-019)
    type = StringField(default=None)
    crops = ReferenceField('Vegetable', default=None)
    category = ReferenceField('Category', default=None)
    greenhouse = ReferenceField('Greenhouse', default=None)
    beds = ListField(ReferenceField('Bed'), default=list)
    cropCycle = ReferenceField('CropCycle', default=None)
    seedBatch = ReferenceField('SeedBatch', default=None)
    harvestBatchId = StringField(default=None) # Mã đợt thu hoạch gốc (TC-HARV-018)
    grade = StringField(default=None) # Phẩm cấp đóng gói: 'A' | 'B' | 'C'
    totalQuantity = FloatField(default=0.0) # Tổng sản lượng ban đầu nhập kho
    soldQuantity = FloatField(default=0.0)  # Sản lượng đã xuất bán (TC-PROD-010)
    lossQuantity = FloatField(default=0.0)  # Sản lượng hao hụt / tiêu hủy (TC-PROD-013)
    minStockThreshold = FloatField(default=10.0) # Định mức tồn kho tối thiểu (TC-PROD-009)
    batchCode = StringField(default=None)
    harvestDate = DateTimeField(default=datetime.datetime.utcnow)
    packagingDate = DateTimeField(default=datetime.datetime.utcnow) # Ngày đóng gói (TC-PROD-007)
    expiryDate = DateTimeField(default=None) # Hạn sử dụng (TC-PROD-007, TC-PROD-012)
    trackingCode = StringField(default="") # Mã vận đơn khi vận chuyển (TC-PROD-002)
    handedOverBy = StringField(default="") # Người bàn giao (TC-PROD-015)
    handedOverTo = StringField(default="") # Người nhận bàn giao (TC-PROD-015)
    handedOverAt = DateTimeField(default=None) # Thời điểm bàn giao (TC-PROD-015)
    deliveredAt = DateTimeField(default=None) # Thời điểm giao hàng hoàn tất (TC-PROD-002)
    image = StringField(default=None)
    qrCode = StringField(default=None)
    blockchain = DictField(default=lambda: {
        "dataHash": None,
        "txHash": None,
        "txStatus": "UNCOMMITTED",
        "contractAddress": None,
        "network": "Sepolia Testnet",
        "blockNumber": None,
        "recordedAt": None,
        "isVerified": False
    })
    qualityStatus = StringField(
        choices=ProductQuality.values,
        default=ProductQuality.GOOD.value
    )
    seedOrigin = StringField(default='Nhập khẩu chuẩn F1')
    status = StringField(
        choices=ProductStatus.values,
        default=ProductStatus.PROCESSING.value
    )
    statusHistory = ListField(DictField(), default=list)
    exportLogs = ListField(DictField(), default=list) # Nhật ký phiếu xuất kho bán hàng (TC-PROD-010)
    lossLogs = ListField(DictField(), default=list)   # Nhật ký hạ cấp / tiêu hủy hàng hỏng (TC-PROD-013)
    unit = StringField(
        choices=ProductUnit.values,
        default=ProductUnit.KG.value
    )
    notes = StringField(default="")
    
    # Phân hệ Thương Mại Điện Tử & Bán Lẻ (E-Commerce)
    price = FloatField(default=25000.0)
    originalPrice = FloatField(default=30000.0)
    description = StringField(default="Nông sản sạch thu hoạch trực tiếp từ luống nhà kính công nghệ cao, đạt tiêu chuẩn VietGAP không dư lượng phân thuốc.")
    isAvailableForSale = BooleanField(default=True)
    saleUnit = StringField(default="kg")
    storageGuide = StringField(default="Bảo quản trong ngăn mát tủ lạnh từ 3 - 5 ngày để giữ độ tươi giòn và dưỡng chất tốt nhất.")
    featured = BooleanField(default=False)

    createdAt = DateTimeField(default=datetime.datetime.utcnow)
    updatedAt = DateTimeField(default=datetime.datetime.utcnow)

    @property
    def availableQuantity(self):
        """Sản lượng tồn kho khả dụng thực tế sau khi trừ xuất bán và tiêu hủy"""
        return max(0.0, round((self.totalQuantity or 0.0) - (self.soldQuantity or 0.0) - (self.lossQuantity or 0.0), 2))

    def clean(self):
        self.updatedAt = datetime.datetime.utcnow()
        if not self.sku:
            self.sku = f"SKU-{self.batchCode or format(int(datetime.datetime.utcnow().timestamp()), 'X')}"
