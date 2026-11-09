import datetime
from mongoengine import (
    Document, StringField, FloatField, BooleanField,
    ListField, ReferenceField, DateTimeField, DictField
)

class Order(Document):
    """Mô hình Quản lý Đơn hàng Nông sản Khách hàng (E-Commerce Order)"""
    meta = {
        'collection': 'orders',
        'auto_create_index': False,
        'indexes': [
            'orderCode',
            'user',
            'customerPhone',
            'status',
            '-createdAt',
        ]
    }

    orderCode = StringField(required=True, unique=True)
    user = ReferenceField('User', default=None)
    customerName = StringField(required=True)
    customerPhone = StringField(required=True)
    customerEmail = StringField(default='')
    shippingAddress = StringField(required=True)
    note = StringField(default='')
    
    # Danh sách mặt hàng mua: [{ productId, name, image, batchCode, price, quantity, unit, subtotal }]
    items = ListField(DictField(), default=list)
    totalAmount = FloatField(default=0.0)
    
    paymentMethod = StringField(default='cod')  # 'cod', 'banking', 'momo'
    status = StringField(default='pending')     # 'pending', 'confirmed', 'shipping', 'completed', 'cancelled'
    
    createdAt = DateTimeField(default=datetime.datetime.utcnow)
    updatedAt = DateTimeField(default=datetime.datetime.utcnow)

    def clean(self):
        self.updatedAt = datetime.datetime.utcnow()
