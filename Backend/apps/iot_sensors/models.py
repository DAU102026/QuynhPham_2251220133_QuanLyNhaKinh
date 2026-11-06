import datetime
from mongoengine import (
    Document, StringField, FloatField, ReferenceField, DateTimeField
)

from common.enums import AlertType, AlertMetric, AlertSeverity, AlertStatus

class SensorReading(Document):
    meta = {
        'collection': 'sensorreadings',
        'auto_create_index': False,
        'strict': False,
        'indexes': [
            'greenhouse',
            'cage',
            'bed',
            'cropCycle',
            '-recordedAt',
            ('greenhouse', '-recordedAt'),
        ]
    }

    greenhouse = ReferenceField('Greenhouse', required=True)
    cage = ReferenceField('GreenhouseCage', default=None)
    bed = ReferenceField('Bed', default=None)
    cropCycle = ReferenceField('CropCycle', default=None)
    temperature = FloatField(required=True)
    humidity = FloatField(required=True)
    light = FloatField(default=15000)
    soilMoisture = FloatField(default=65)
    ph = FloatField(default=6.5)
    ec = FloatField(default=1.8)
    co2 = FloatField(default=400)
    recordedAt = DateTimeField(default=datetime.datetime.utcnow)

    createdAt = DateTimeField(default=datetime.datetime.utcnow)
    updatedAt = DateTimeField(default=datetime.datetime.utcnow)

    def clean(self):
        self.updatedAt = datetime.datetime.utcnow()

class Alert(Document):
    meta = {
        'collection': 'alerts',
        'auto_create_index': False,
        'strict': False,
        'indexes': [
            'greenhouse',
            'status',
            'severity',
            'type',
            '-createdAt',
            ('greenhouse', 'status'),
        ]
    }

    type = StringField(
        choices=AlertType.values,
        default=AlertType.ENVIRONMENT.value
    )
    metric = StringField(
        choices=AlertMetric.values,
        default=None
    )
    severity = StringField(
        choices=AlertSeverity.values,
        default=AlertSeverity.WARNING.value
    )
    title = StringField(required=True)
    message = StringField(required=True)
    greenhouse = ReferenceField('Greenhouse', default=None)
    cage = ReferenceField('GreenhouseCage', default=None)
    bed = ReferenceField('Bed', default=None)
    cropCycle = ReferenceField('CropCycle', default=None)
    status = StringField(
        choices=AlertStatus.values,
        default=AlertStatus.ACTIVE.value
    )
    resolvedAt = DateTimeField(default=None)
    resolvedBy = StringField(default=None)

    createdAt = DateTimeField(default=datetime.datetime.utcnow)
    updatedAt = DateTimeField(default=datetime.datetime.utcnow)

    def clean(self):
        self.updatedAt = datetime.datetime.utcnow()
