import datetime
from mongoengine import (
    Document, EmbeddedDocument, StringField, ListField, 
    ReferenceField, DateTimeField, FloatField, IntField, EmbeddedDocumentField, DictField
)

from common.enums import BedStatus, GrowthStatus, PestStatus, GrowthStage, VegetableSoilType

class BedCropCycleInfo(EmbeddedDocument):
    meta = {'strict': False}
    startDate = DateTimeField(default=None)
    harvestDate = DateTimeField(default=None)

class Bed(Document):
    meta = {
        'collection': 'beds',
        'auto_create_index': True,
        'strict': False,
        'indexes': [
            'cage',
            'status',
            'growthStatus',
            'growthStage',
            'pestStatus',
            ('cage', 'status'),
        ]
    }

    name = StringField(required=True)
    cage = ReferenceField('GreenhouseCage', required=True)
    image = StringField(default=None)
    bedCode = StringField(default=None)
    size = FloatField(default=None)
    length = FloatField(default=None)
    width = FloatField(default=None)
    height = FloatField(default=None)
    soilType = StringField(
        choices=VegetableSoilType.values,
        default=VegetableSoilType.LOAMY.value
    )
    substrateType = StringField(default='Đất thịt tự nhiên')
    irrigationType = StringField(default='Tưới nhỏ giọt rải luống')
    targetPh = FloatField(default=6.5)
    targetEc = FloatField(default=None)
    maxPlantCapacity = IntField(default=None)
    currentPlantCount = IntField(default=None)
    pestDetail = StringField(default='')
    notes = StringField(default='')
    maintenanceReason = StringField(default='')
    maintenanceStartDate = DateTimeField(default=None)
    status = StringField(
        choices=BedStatus.values,
        default=BedStatus.EMPTY.value
    )
    growthStatus = StringField(
        choices=GrowthStatus.values,
        default=GrowthStatus.NONE.value
    )
    growthStage = StringField(
        choices=GrowthStage.values,
        default=GrowthStage.NONE.value
    )
    pestStatus = StringField(
        choices=PestStatus.values,
        default=PestStatus.NONE.value
    )
    crops = ListField(ReferenceField('Vegetable'), default=list)
    cropCycle = EmbeddedDocumentField(BedCropCycleInfo, default=BedCropCycleInfo)
    monitoringLogs = ListField(DictField(), default=list)
    lastCheckedAt = DateTimeField(default=datetime.datetime.utcnow)
    historyLogs = ListField(DictField(), default=list)

    createdAt = DateTimeField(default=datetime.datetime.utcnow)
    updatedAt = DateTimeField(default=datetime.datetime.utcnow)

    def clean(self):
        self.updatedAt = datetime.datetime.utcnow()

class GreenhouseCage(Document):
    meta = {
        'collection': 'greenhousecages',
        'auto_create_index': True,
        'strict': False,
        'indexes': [
            'greenhouse',
            ('greenhouse', 'name'),
        ]
    }

    name = StringField(required=True)
    image = StringField(default=None)
    area = FloatField(default=None)
    greenhouse = ReferenceField('Greenhouse', default=None)
    beds = ListField(ReferenceField('Bed'), default=list)

    createdAt = DateTimeField(default=datetime.datetime.utcnow)
    updatedAt = DateTimeField(default=datetime.datetime.utcnow)

    def clean(self):
        self.updatedAt = datetime.datetime.utcnow()

class Greenhouse(Document):
    meta = {
        'collection': 'greenhouses',
        'auto_create_index': True,
        'strict': False,
        'indexes': [
            'name',
            'operator',
            '-createdAt',
        ]
    }

    name = StringField(required=True)
    image = StringField(default=None)
    operator = ListField(ReferenceField('User'), default=list)
    supervisor = ReferenceField('User', default=None)
    cages = ListField(ReferenceField('GreenhouseCage'), default=list)
    area = FloatField(default=1200.0)
    
    # Trạng thái vận hành & bảo trì (ACTIVE / MAINTENANCE)
    status = StringField(choices=['ACTIVE', 'MAINTENANCE'], default='ACTIVE')
    maintenanceReason = StringField(default='')

    # Định vị bản đồ & Liên hệ khách hàng (Interactive Map)
    address = StringField(default="Khu Nông Nghiệp Công Nghệ Cao GreenHouse, TP. Đà Lạt, Lâm Đồng")
    latitude = FloatField(default=11.9404)
    longitude = FloatField(default=108.4583)
    phone = StringField(default="0988 123 456")
    description = StringField(default="Khu nhà màng công nghệ cao, tự động hóa vi khí hậu và tưới nhỏ giọt chuẩn VietGAP.")

    createdAt = DateTimeField(default=datetime.datetime.utcnow)
    updatedAt = DateTimeField(default=datetime.datetime.utcnow)

    @property
    def numberOfCages(self):
        return len(self.cages) if self.cages else 0

    def clean(self):
        self.updatedAt = datetime.datetime.utcnow()
