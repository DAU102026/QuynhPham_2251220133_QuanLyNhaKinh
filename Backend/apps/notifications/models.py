import datetime
from mongoengine import (
    Document, StringField, BooleanField, ListField,
    ReferenceField, DateTimeField
)

from common.enums import NotificationType, NotificationSeverity

class Notification(Document):
    meta = {
        'collection': 'notifications',
        'auto_create_index': False,
        'strict': False,
        'indexes': [
            'userId',
            'isRead',
            'type',
            'greenhouseId',
            '-createdAt',
            ('userId', 'isRead'),
        ]
    }

    title = StringField(default="Thông báo hệ thống")
    message = StringField(required=True)
    link = StringField(default=None)
    type = StringField(
        choices=NotificationType.values,
        default=NotificationType.SYSTEM.value
    )
    severity = StringField(
        choices=NotificationSeverity.values,
        default=NotificationSeverity.INFO.value
    )
    referenceId = StringField(default=None)
    referenceType = StringField(default=None)
    isRead = BooleanField(default=False)
    readBy = ListField(ReferenceField('User'), default=list)
    userId = ReferenceField('User', default=None)
    greenhouseId = ReferenceField('Greenhouse', default=None)
    cageId = ReferenceField('GreenhouseCage', default=None)
    bedId = ReferenceField('Bed', default=None)
    taskType = StringField(default=None)

    createdAt = DateTimeField(default=datetime.datetime.utcnow)
    updatedAt = DateTimeField(default=datetime.datetime.utcnow)

    def clean(self):
        self.updatedAt = datetime.datetime.utcnow()
