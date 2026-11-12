import datetime
from mongoengine import (
    Document, StringField, ListField, ReferenceField,
    DateTimeField, DictField, BooleanField
)

class PestObservation(Document):
    meta = {
        'collection': 'pestobservations',
        'auto_create_index': True,
        'strict': False,
        'indexes': [
            'cropCycle',
            'greenhouse',
            'bed',
            'pestType',
            'severity',
            '-detectedDate',
            '-createdAt',
        ]
    }

    cropCycle = ReferenceField('CropCycle', default=None)
    greenhouse = ReferenceField('Greenhouse', default=None)
    cage = ReferenceField('GreenhouseCage', default=None)
    bed = ReferenceField('Bed', default=None)
    pestType = StringField(required=True)
    severity = StringField(
        choices=["low", "medium", "high"],
        default="low"
    )
    symptoms = StringField(default="")
    image = StringField(default=None)
    detections = ListField(DictField(), default=list)
    modelVersion = StringField(default=None)
    inference_status = StringField(default="success")
    gemini_status = StringField(default="skipped")
    storage_status = StringField(default="skipped")
    is_healthy = BooleanField(default=False)
    detectedDate = DateTimeField(default=datetime.datetime.utcnow)
    treatment = DictField(default=lambda: {
        "measure": "",
        "method": "biological",
        "appliedDate": None,
        "operator": "",
        "result": "pending"
    })
    status = StringField(
        choices=["monitoring", "resolved", "critical"],
        default="monitoring"
    )

    createdAt = DateTimeField(default=datetime.datetime.utcnow)
    updatedAt = DateTimeField(default=datetime.datetime.utcnow)

    def clean(self):
        self.updatedAt = datetime.datetime.utcnow()

class ChatSession(Document):
    meta = {
        'collection': 'chatsessions',
        'auto_create_index': False,
    }

    sessionId = StringField(required=True, unique=True)
    user = ReferenceField('User', default=None)
    title = StringField(default='Cuộc trò chuyện mới')
    messages = ListField(DictField(), default=list)
    lastActiveAt = DateTimeField(default=datetime.datetime.utcnow)

    createdAt = DateTimeField(default=datetime.datetime.utcnow)
    updatedAt = DateTimeField(default=datetime.datetime.utcnow)

    def clean(self):
        self.updatedAt = datetime.datetime.utcnow()
