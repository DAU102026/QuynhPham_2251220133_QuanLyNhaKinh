#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
=============================================================================
DỰ ÁN QUẢN LÝ NHÀ KÍNH THÔNG MINH GREENHOUSE - SCRIPT KHỞI TẠO DỮ LIỆU MẪU
(CENTRAL DATABASE SEED DATA GENERATOR)
=============================================================================
Tự động tạo và nạp toàn diện bộ dữ liệu mẫu chuẩn nghiệp vụ cho toàn bộ hệ thống:
- 3 Nhà kính công nghệ cao (Greenhouse)
- 10 Bản ghi mỗi module/danh mục:
    1. Người dùng & Phân quyền (Users: Admin, Manager, Staff, Customer)
    2. Danh mục nông sản (Categories)
    3. Cây trồng & Giống cây (Vegetables)
    4. Lô hạt giống (SeedBatches)
    5. Luống canh tác (Beds)
    6. Vụ mùa / Đợt canh tác (CropCycles)
    7. Nhiệm vụ chăm sóc & Nhật ký (CareTasks)
    8. Đo lường vi khí hậu IoT (SensorReadings)
    9. Cảnh báo rủi ro & Ngưỡng môi trường (Alerts)
   10. Nhật ký sâu bệnh hại & Chẩn đoán AI (PestObservations)
   11. Kho sản phẩm & Thương phẩm xuất kho (Products)
   12. Đơn hàng khách hàng (Orders)
   13. Thông báo hệ thống (Notifications)
   14. Phiên hội thoại Trợ lý Cây trồng AI (ChatSessions)

Tính năng nổi bật:
- Chạy an toàn nhiều lần không tạo bản ghi trùng lặp (Idempotent).
- Không xóa hay làm gián đoạn dữ liệu thực tế đang có.
- Trình bày tiếng Việt có dấu chuyên nghiệp, chuẩn VietGAP/GlobalGAP.
- Mật khẩu mặc định cho các tài khoản tạo mới: Abcd@1234
=============================================================================
"""

import os
import sys
import datetime
import logging

# Thiết lập encoding utf-8 cho console
if hasattr(sys.stdout, "reconfigure"):
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

# Thiết lập môi trường Django
ROOT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, ROOT_DIR)
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'core.settings')

import django
django.setup()

from mongoengine import connect
from apps.users.models import User
from apps.greenhouses.models import Greenhouse, GreenhouseCage, Bed, BedCropCycleInfo
from apps.cultivation.models import Vegetable, SeedBatch, CropCycle, CareTask, BedAllocation
from apps.products.models import Product, Category
from apps.products.models_order import Order
from apps.environment.models import SensorReading, Alert
from apps.notifications.models import Notification
from apps.ai_assistant.models import PestObservation, ChatSession
from common.enums import (
    UserRole, BedStatus, GrowthStatus, PestStatus, GrowthStage,
    CropCycleStatus, CropCycleStage, BedAllocationStatus,
    CareTaskType, CareTaskStatus, CareTaskShift, SeedBatchStatus,
    SeedQualityStatus, SeedUnit, VegetableSoilType,
    AlertType, AlertMetric, AlertSeverity, AlertStatus,
    ProductStatus, ProductQuality, ProductUnit,
    NotificationType, NotificationSeverity
)

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("SeedData")

DEFAULT_PASSWORD = "Abcd@1234"


def print_banner(msg: str):
    print("\n" + "=" * 76)
    print(f"  🌱 {msg}")
    print("=" * 76)


def seed_all():
    print_banner("BẮT ĐẦU NẠP DỮ LIỆU MẪU HỆ THỐNG GREENHOUSE (SEED DATA)")
    now = datetime.datetime.utcnow()

    # =========================================================================
    # 1. TẠO 10 TÀI KHOẢN NGƯỜI DÙNG ĐA VAI TRÒ (USERS)
    # =========================================================================
    print(">> [1/14] Nạp dữ liệu Người dùng & Phân quyền (10 tài khoản)...")
    users_data = [
        {
            "email": "admin@greenhouse.com",
            "name": "Trần Văn Quản Trị",
            "phone": "0912000001",
            "role": UserRole.ADMIN.value,
            "gender": "male",
            "image": "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=300&q=80",
        },
        {
            "email": "manager.dalat@greenhouse.com",
            "name": "Nguyễn Văn Quản Lý",
            "phone": "0912000002",
            "role": UserRole.MANAGER.value,
            "gender": "male",
            "image": "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=300&q=80",
        },
        {
            "email": "manager.lamdong@greenhouse.com",
            "name": "Trần Thị Trưởng Vườn",
            "phone": "0912000003",
            "role": UserRole.MANAGER.value,
            "gender": "female",
            "image": "https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=300&q=80",
        },
        {
            "email": "staff.hung@greenhouse.com",
            "name": "Lê Văn Hùng (KTV Dinh dưỡng)",
            "phone": "0912000004",
            "role": UserRole.STAFF.value,
            "gender": "male",
            "image": "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=300&q=80",
        },
        {
            "email": "staff.mai@greenhouse.com",
            "name": "Phạm Thị Mai (Bác sĩ Cây trồng)",
            "phone": "0912000005",
            "role": UserRole.STAFF.value,
            "gender": "female",
            "image": "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=300&q=80",
        },
        {
            "email": "staff.tuan@greenhouse.com",
            "name": "Hoàng Anh Tuấn (KTV IoT & Điện)",
            "phone": "0912000006",
            "role": UserRole.STAFF.value,
            "gender": "male",
            "image": "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?auto=format&fit=crop&w=300&q=80",
        },
        {
            "email": "staff.lan@greenhouse.com",
            "name": "Đặng Ngọc Lan (KTV Thu hoạch)",
            "phone": "0912000007",
            "role": UserRole.STAFF.value,
            "gender": "female",
            "image": "https://images.unsplash.com/photo-1580489944761-15a19d654956?auto=format&fit=crop&w=300&q=80",
        },
        {
            "email": "customer.an@gmail.com",
            "name": "Vũ Thái An (Chuỗi Siêu thị Xanh)",
            "phone": "0912000008",
            "role": UserRole.USER.value,
            "gender": "male",
            "image": "https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?auto=format&fit=crop&w=300&q=80",
        },
        {
            "email": "customer.binh@gmail.com",
            "name": "Nguyễn Thanh Bình (Bếp ăn Hữu cơ)",
            "phone": "0912000009",
            "role": UserRole.USER.value,
            "gender": "male",
            "image": "https://images.unsplash.com/photo-1522075469751-3a6694fb2f61?auto=format&fit=crop&w=300&q=80",
        },
        {
            "email": "customer.chi@gmail.com",
            "name": "Lê Kim Chi (Khách mua lẻ)",
            "phone": "0912000010",
            "role": UserRole.USER.value,
            "gender": "female",
            "image": "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=300&q=80",
        },
    ]

    seeded_users = {}
    for u_info in users_data:
        user = User.objects(email=u_info["email"]).first()
        if not user:
            user = User(
                email=u_info["email"],
                name=u_info["name"],
                phone=u_info["phone"],
                role=u_info["role"],
                gender=u_info["gender"],
                image=u_info["image"],
                isVerified=True,
                isActive=True,
                is_active=True,
                dateOfBirth=datetime.datetime(1992, 5, 15)
            )
            user.set_password(DEFAULT_PASSWORD)
            user.save()
            print(f"   + Đã tạo tài khoản: {user.name} ({user.email}) - {user.role}")
        else:
            user.name = u_info["name"]
            user.phone = u_info["phone"]
            user.role = u_info["role"]
            user.isVerified = True
            user.isActive = True
            user.is_active = True
            user.set_password(DEFAULT_PASSWORD)
            user.save()
            print(f"   = Đã cập nhật tài khoản: {user.name} ({user.email})")
        seeded_users[u_info["email"]] = user

    # =========================================================================
    # 2. TẠO 3 NHÀ KÍNH CHUẨN CÔNG NGHỆ CAO (GREENHOUSES)
    # =========================================================================
    print("\n>> [2/14] Nạp dữ liệu 3 Nhà kính công nghệ cao (Greenhouses)...")
    greenhouses_data = [
        {
            "name": "Nhà Kính 01 - Canh Tác Cà Chua & Dưa Leo VietGAP",
            "area": 1500.0,
            "address": "Lô A1, Khu Nông Nghiệp Công Nghệ Cao GreenHouse, Phường 11, TP. Đà Lạt, Lâm Đồng",
            "latitude": 11.9404,
            "longitude": 108.4583,
            "phone": "0988 123 001",
            "status": "ACTIVE",
            "description": "Nhà kính màng Israel 5 lớp, tự động hóa vi khí hậu, tưới nhỏ giọt kiểm soát EC/pH chuẩn VietGAP chuyên canh Cà chua và Dưa leo.",
            "image": "https://images.unsplash.com/photo-1585320806297-9794b3e4eeae?auto=format&fit=crop&w=800&q=80",
            "supervisor": seeded_users["manager.dalat@greenhouse.com"],
            "operator": [seeded_users["staff.hung@greenhouse.com"], seeded_users["staff.mai@greenhouse.com"]],
        },
        {
            "name": "Nhà Kính 02 - Canh Tác Dâu Tây & Ớt Chuông Xuất Khẩu",
            "area": 1800.0,
            "address": "Lô A2, Khu Nông Nghiệp Công Nghệ Cao GreenHouse, Phường 11, TP. Đà Lạt, Lâm Đồng",
            "latitude": 11.9420,
            "longitude": 108.4601,
            "phone": "0988 123 002",
            "status": "ACTIVE",
            "description": "Nhà kính phủ lưới chống côn trùng 50 mesh kết hợp hệ thống quạt thông gió đối lưu, chuyên canh Dâu tây Hana Nhật Bản và Ớt chuông.",
            "image": "https://images.unsplash.com/photo-1530836369250-ef72a3f5cda8?auto=format&fit=crop&w=800&q=80",
            "supervisor": seeded_users["manager.dalat@greenhouse.com"],
            "operator": [seeded_users["staff.lan@greenhouse.com"], seeded_users["staff.tuan@greenhouse.com"]],
        },
        {
            "name": "Nhà Kính 03 - Thủy Canh Rau Ăn Lá & Thảo Dược Hữu Cơ",
            "area": 1200.0,
            "address": "Lô B1, Khu Nông Nghiệp Công Nghệ Cao GreenHouse, Phường 11, TP. Đà Lạt, Lâm Đồng",
            "latitude": 11.9390,
            "longitude": 108.4550,
            "phone": "0988 123 003",
            "status": "ACTIVE",
            "description": "Hệ thống thủy canh hồi lưu NFT và khí canh khép kín, kiểm soát dinh dưỡng tự động theo chuẩn GlobalGAP cho xà lách và rau gia vị.",
            "image": "https://images.unsplash.com/photo-1558449028-b53a39d100fc?auto=format&fit=crop&w=800&q=80",
            "supervisor": seeded_users["manager.lamdong@greenhouse.com"],
            "operator": [seeded_users["staff.hung@greenhouse.com"], seeded_users["staff.lan@greenhouse.com"]],
        },
    ]

    seeded_greenhouses = []
    for g_info in greenhouses_data:
        gh = Greenhouse.objects(name=g_info["name"]).first()
        if not gh:
            gh = Greenhouse(**g_info)
            gh.save()
            print(f"   + Đã tạo nhà kính: {gh.name}")
        else:
            gh.area = g_info["area"]
            gh.address = g_info["address"]
            gh.latitude = g_info["latitude"]
            gh.longitude = g_info["longitude"]
            gh.phone = g_info["phone"]
            gh.status = g_info["status"]
            gh.description = g_info["description"]
            gh.image = g_info["image"]
            gh.supervisor = g_info["supervisor"]
            gh.operator = g_info["operator"]
            gh.save()
            print(f"   = Đã cập nhật nhà kính: {gh.name}")
        seeded_greenhouses.append(gh)

    # Cập nhật nhà kính liên kết cho tài khoản người dùng
    seeded_users["staff.hung@greenhouse.com"].greenhouse = seeded_greenhouses[0]
    seeded_users["staff.hung@greenhouse.com"].save()
    seeded_users["staff.mai@greenhouse.com"].greenhouse = seeded_greenhouses[0]
    seeded_users["staff.mai@greenhouse.com"].save()
    seeded_users["staff.tuan@greenhouse.com"].greenhouse = seeded_greenhouses[1]
    seeded_users["staff.tuan@greenhouse.com"].save()
    seeded_users["staff.lan@greenhouse.com"].greenhouse = seeded_greenhouses[2]
    seeded_users["staff.lan@greenhouse.com"].save()

    # =========================================================================
    # 3. TẠO CÁC KHU VỰC / Ô LỒNG (GREENHOUSE CAGES - 6 KHU VỰC)
    # =========================================================================
    print("\n>> [3/14] Nạp dữ liệu Khu vực / Ô lồng (Greenhouse Cages)...")
    cages_data = [
        {"name": "Khu A - Cà Chua Cherry & Beef", "area": 750.0, "greenhouse": seeded_greenhouses[0], "image": "https://images.unsplash.com/photo-1592841200221-a6898f307baa?auto=format&fit=crop&w=600&q=80"},
        {"name": "Khu B - Dưa Leo Baby Nhật", "area": 750.0, "greenhouse": seeded_greenhouses[0], "image": "https://images.unsplash.com/photo-1604977042946-1eecc30f269e?auto=format&fit=crop&w=600&q=80"},
        {"name": "Khu C - Dâu Tây Dàn Treo A-Frame", "area": 900.0, "greenhouse": seeded_greenhouses[1], "image": "https://images.unsplash.com/photo-1464965911861-746a04b4bca6?auto=format&fit=crop&w=600&q=80"},
        {"name": "Khu D - Ớt Chuông Sweet Pepper", "area": 900.0, "greenhouse": seeded_greenhouses[1], "image": "https://images.unsplash.com/photo-1563565375-f3fdfdbefa83?auto=format&fit=crop&w=600&q=80"},
        {"name": "Khu E - Thủy Canh NFT Xà Lách", "area": 600.0, "greenhouse": seeded_greenhouses[2], "image": "https://images.unsplash.com/photo-1622383563227-04401ab4e5ea?auto=format&fit=crop&w=600&q=80"},
        {"name": "Khu F - Thảo Dược & Cải Xoăn Kale", "area": 600.0, "greenhouse": seeded_greenhouses[2], "image": "https://images.unsplash.com/photo-1524179091875-bf99a9a6af57?auto=format&fit=crop&w=600&q=80"},
    ]

    seeded_cages = []
    for c_info in cages_data:
        cage = GreenhouseCage.objects(name=c_info["name"], greenhouse=c_info["greenhouse"]).first()
        if not cage:
            cage = GreenhouseCage(**c_info)
            cage.save()
            print(f"   + Đã tạo khu vực: {cage.name}")
        else:
            cage.area = c_info["area"]
            cage.image = c_info["image"]
            cage.save()
            print(f"   = Đã cập nhật khu vực: {cage.name}")
        seeded_cages.append(cage)

    # Đồng bộ cages vào Greenhouse
    seeded_greenhouses[0].cages = [seeded_cages[0], seeded_cages[1]]
    seeded_greenhouses[0].save()
    seeded_greenhouses[1].cages = [seeded_cages[2], seeded_cages[3]]
    seeded_greenhouses[1].save()
    seeded_greenhouses[2].cages = [seeded_cages[4], seeded_cages[5]]
    seeded_greenhouses[2].save()

    # =========================================================================
    # 4. TẠO 10 DANH MỤC NÔNG SẢN (CATEGORIES)
    # =========================================================================
    print("\n>> [4/14] Nạp dữ liệu Danh mục Nông sản (10 danh mục)...")
    categories_data = [
        {"name": "Rau ăn quả VietGAP", "description": "Các loại quả giàu vitamin trồng trong nhà kính như cà chua, dưa leo, ớt chuông."},
        {"name": "Quả mọng & Trái cây đặc sản", "description": "Dâu tây giống Hana Nhật, dưa lưới hoàng kim canh tác hữu cơ giá trị kinh tế cao."},
        {"name": "Rau ăn lá thủy canh sạch", "description": "Xà lách Romaine, xà lách Mỡ, cải thủy canh tươi giòn đạt tiêu chuẩn an toàn thực phẩm."},
        {"name": "Rau củ hữu cơ Đà Lạt", "description": "Cà rốt Baby, khoai tây ruột vàng trồng trên đất bazan màu mỡ giàu khoáng chất."},
        {"name": "Rau siêu dinh dưỡng (Superfood)", "description": "Cải xoăn Kale xoăn, bó xôi giàu chất chống oxy hóa và vi chất có lợi cho sức khỏe."},
        {"name": "Rau gia vị & Thảo dược", "description": "Húng tây Basil, hương thảo Rosemary, bạc hà Peppermint phục vụ ẩm thực cao cấp."},
        {"name": "Cà chua đặc sản cao cấp", "description": "Cà chua Cherry đỏ, cà chua Beef Hà Lan và cà chua Chocolate xuất khẩu."},
        {"name": "Dưa leo xuất khẩu", "description": "Dưa leo Baby không hạt, vỏ mỏng, năng suất cao thu hoạch hàng ngày."},
        {"name": "Ớt ngọt & Ớt chuông", "description": "Ớt chuông ba màu vàng đỏ xanh, giòn ngọt, giàu vitamin C."},
        {"name": "Combo Nông sản sạch gia đình", "description": "Bộ sản phẩm rau củ quả tổng hợp theo tuần phục vụ bữa ăn gia đình tiện lợi."},
    ]

    seeded_categories = []
    for cat_info in categories_data:
        cat = Category.objects(name=cat_info["name"]).first()
        if not cat:
            cat = Category(**cat_info)
            cat.save()
            print(f"   + Đã tạo danh mục: {cat.name}")
        else:
            cat.description = cat_info["description"]
            cat.save()
            print(f"   = Đã cập nhật danh mục: {cat.name}")
        seeded_categories.append(cat)

    # =========================================================================
    # 5. TẠO 10 CÂY TRỒNG & GIỐNG CÂY (VEGETABLES)
    # =========================================================================
    print("\n>> [5/14] Nạp dữ liệu Cây trồng & Giống cây (10 cây trồng)...")
    vegetables_data = [
        {
            "name": "Cà chua Cherry đỏ F1 (Sweet Cherry Tomato)",
            "scientificName": "Solanum lycopersicum var. cerasiforme",
            "categoryName": "Rau ăn quả VietGAP",
            "category": seeded_categories[0],
            "harvestTime": 85.0,
            "growthDays": 85,
            "soilType": VegetableSoilType.SANDY.value,
            "minTemp": 18.0,
            "maxTemp": 28.0,
            "minHumidity": 60.0,
            "maxHumidity": 78.0,
            "expectedYield": 4.5,
            "yieldUnit": "kg/gốc",
            "description": "Quả tròn đỏ mọng, vị ngọt thanh, hàm lượng lycopene cao, kháng bệnh mốc sương tốt.",
            "image": "https://images.unsplash.com/photo-1592841200221-a6898f307baa?auto=format&fit=crop&w=600&q=80",
            "status": "active",
            "isActive": True,
            "stages": [
                {"name": "Ươm mầm & Cây con", "durationDays": 20, "order": 1},
                {"name": "Phát triển thân lá", "durationDays": 25, "order": 2},
                {"name": "Ra hoa thụ phấn", "durationDays": 15, "order": 3},
                {"name": "Đậu quả & Nuôi quả", "durationDays": 15, "order": 4},
                {"name": "Chín đỏ thu hoạch", "durationDays": 10, "order": 5},
            ]
        },
        {
            "name": "Cà chua Beef Hà Lan (Dutch Beef Tomato)",
            "scientificName": "Solanum lycopersicum L.",
            "categoryName": "Cà chua đặc sản cao cấp",
            "category": seeded_categories[6],
            "harvestTime": 95.0,
            "growthDays": 95,
            "soilType": VegetableSoilType.LOAMY.value,
            "minTemp": 17.0,
            "maxTemp": 27.0,
            "minHumidity": 65.0,
            "maxHumidity": 80.0,
            "expectedYield": 6.0,
            "yieldUnit": "kg/gốc",
            "description": "Quả to thịt dày, mọng nước, trọng lượng 250-350g/quả, thích hợp làm salad và ép nước.",
            "image": "https://images.unsplash.com/photo-1546470427-0d4db154ceb7?auto=format&fit=crop&w=600&q=80",
            "status": "active",
            "isActive": True,
            "stages": [
                {"name": "Ươm mầm", "durationDays": 22, "order": 1},
                {"name": "Sinh trưởng sinh dưỡng", "durationDays": 30, "order": 2},
                {"name": "Phân hóa mầm hoa", "durationDays": 18, "order": 3},
                {"name": "Nuôi quả lớn", "durationDays": 15, "order": 4},
                {"name": "Thu hoạch quả chín", "durationDays": 10, "order": 5},
            ]
        },
        {
            "name": "Dưa leo Baby Nhật Bản (Japanese Baby Cucumber)",
            "scientificName": "Cucumis sativus L.",
            "categoryName": "Dưa leo xuất khẩu",
            "category": seeded_categories[7],
            "harvestTime": 45.0,
            "growthDays": 45,
            "soilType": VegetableSoilType.PEATY.value,
            "minTemp": 20.0,
            "maxTemp": 30.0,
            "minHumidity": 65.0,
            "maxHumidity": 85.0,
            "expectedYield": 8.0,
            "yieldUnit": "kg/m²",
            "description": "Giống dưa leo mini không hạt, vỏ xanh bóng không gai, giòn ngọt tự nhiên, thu hoạch liên tục.",
            "image": "https://images.unsplash.com/photo-1604977042946-1eecc30f269e?auto=format&fit=crop&w=600&q=80",
            "status": "active",
            "isActive": True,
            "stages": [
                {"name": "Gieo hạt ươm khay", "durationDays": 10, "order": 1},
                {"name": "Xuất vườn leo giàn", "durationDays": 15, "order": 2},
                {"name": "Nở hoa cái", "durationDays": 8, "order": 3},
                {"name": "Thu hoạch rộ hàng ngày", "durationDays": 12, "order": 4},
            ]
        },
        {
            "name": "Dâu tây Hana Nhật Bản (Hana Strawberry)",
            "scientificName": "Fragaria × ananassa Duch.",
            "categoryName": "Quả mọng & Trái cây đặc sản",
            "category": seeded_categories[1],
            "harvestTime": 90.0,
            "growthDays": 90,
            "soilType": VegetableSoilType.SANDY.value,
            "minTemp": 15.0,
            "maxTemp": 25.0,
            "minHumidity": 60.0,
            "maxHumidity": 75.0,
            "expectedYield": 1.2,
            "yieldUnit": "kg/gốc",
            "description": "Quả dâu thơm nồng đặc trưng, độ ngọt Brix > 12, màu đỏ tươi bắt mắt, trồng trên giá thể dàn treo.",
            "image": "https://images.unsplash.com/photo-1464965911861-746a04b4bca6?auto=format&fit=crop&w=600&q=80",
            "status": "active",
            "isActive": True,
            "stages": [
                {"name": "Trồng cây cấy mô", "durationDays": 25, "order": 1},
                {"name": "Đâm ngó & Phát triển nhánh", "durationDays": 25, "order": 2},
                {"name": "Ra hoa thụ phấn ong", "durationDays": 20, "order": 3},
                {"name": "Thu hoạch dâu chín", "durationDays": 20, "order": 4},
            ]
        },
        {
            "name": "Ớt chuông Sweet Pepper Đà Lạt",
            "scientificName": "Capsicum annuum L. var. grossum",
            "categoryName": "Ớt ngọt & Ớt chuông",
            "category": seeded_categories[8],
            "harvestTime": 105.0,
            "growthDays": 105,
            "soilType": VegetableSoilType.LOAMY.value,
            "minTemp": 18.0,
            "maxTemp": 27.0,
            "minHumidity": 65.0,
            "maxHumidity": 80.0,
            "expectedYield": 7.5,
            "yieldUnit": "kg/m²",
            "description": "Vỏ dày giòn, màu sắc đỏ vàng tươi tắn, giàu vitamin C và chất xơ, không cay.",
            "image": "https://images.unsplash.com/photo-1563565375-f3fdfdbefa83?auto=format&fit=crop&w=600&q=80",
            "status": "active",
            "isActive": True,
            "stages": [
                {"name": "Gieo ươm cây con", "durationDays": 25, "order": 1},
                {"name": "Trồng luống & Buộc dây", "durationDays": 30, "order": 2},
                {"name": "Ra hoa & Đậu quả non", "durationDays": 25, "order": 3},
                {"name": "Lên màu & Thu hoạch", "durationDays": 25, "order": 4},
            ]
        },
        {
            "name": "Xà lách Romaine Thủy Canh (Hydroponic Romaine)",
            "scientificName": "Lactuca sativa L. var. longifolia",
            "categoryName": "Rau ăn lá thủy canh sạch",
            "category": seeded_categories[2],
            "harvestTime": 42.0,
            "growthDays": 42,
            "soilType": VegetableSoilType.PEATY.value,
            "minTemp": 16.0,
            "maxTemp": 24.0,
            "minHumidity": 65.0,
            "maxHumidity": 80.0,
            "expectedYield": 3.8,
            "yieldUnit": "kg/m²",
            "description": "Lá dài thẳng, gân lá giòn tan, vị ngọt mát đặc trưng, chuyên dùng cho món Caesar Salad.",
            "image": "https://images.unsplash.com/photo-1622383563227-04401ab4e5ea?auto=format&fit=crop&w=600&q=80",
            "status": "active",
            "isActive": True,
            "stages": [
                {"name": "Gieo mút xốp", "durationDays": 10, "order": 1},
                {"name": "Lên giàn ươm", "durationDays": 12, "order": 2},
                {"name": "Lên giàn chính NFT", "durationDays": 15, "order": 3},
                {"name": "Thu hoạch nguyên bẹ", "durationDays": 5, "order": 4},
            ]
        },
        {
            "name": "Xà lách Mỡ Butterhead (Butterhead Lettuce)",
            "scientificName": "Lactuca sativa var. capitata",
            "categoryName": "Rau ăn lá thủy canh sạch",
            "category": seeded_categories[2],
            "harvestTime": 40.0,
            "growthDays": 40,
            "soilType": VegetableSoilType.PEATY.value,
            "minTemp": 15.0,
            "maxTemp": 23.0,
            "minHumidity": 70.0,
            "maxHumidity": 85.0,
            "expectedYield": 3.2,
            "yieldUnit": "kg/m²",
            "description": "Búp cuộn tròn như đóa hoa, lá mềm béo ngậy như bơ, thích hợp ăn sống cuốn thịt nướng.",
            "image": "https://images.unsplash.com/photo-1556801712-76c8eb07bbc9?auto=format&fit=crop&w=600&q=80",
            "status": "active",
            "isActive": True,
            "stages": [
                {"name": "Ươm hạt mầm", "durationDays": 8, "order": 1},
                {"name": "Cây con ra lá thật", "durationDays": 12, "order": 2},
                {"name": "Cuộn búp trên máng", "durationDays": 15, "order": 3},
                {"name": "Thu hoạch búp", "durationDays": 5, "order": 4},
            ]
        },
        {
            "name": "Cải xoăn Kale Xoăn Xanh (Green Curly Kale)",
            "scientificName": "Brassica oleracea var. sabellica",
            "categoryName": "Rau siêu dinh dưỡng (Superfood)",
            "category": seeded_categories[4],
            "harvestTime": 65.0,
            "growthDays": 65,
            "soilType": VegetableSoilType.CLAY.value,
            "minTemp": 14.0,
            "maxTemp": 24.0,
            "minHumidity": 65.0,
            "maxHumidity": 80.0,
            "expectedYield": 4.0,
            "yieldUnit": "kg/m²",
            "description": "Nữ hoàng rau xanh với hàm lượng Canxi, Vitamin K, C vượt trội, lá xoăn dày màu xanh lục đậm.",
            "image": "https://images.unsplash.com/photo-1524179091875-bf99a9a6af57?auto=format&fit=crop&w=600&q=80",
            "status": "active",
            "isActive": True,
            "stages": [
                {"name": "Gieo khay ươm", "durationDays": 15, "order": 1},
                {"name": "Định hình gốc thân", "durationDays": 20, "order": 2},
                {"name": "Phát triển tán xoăn", "durationDays": 18, "order": 3},
                {"name": "Thu hoạch tỉa lá gốc", "durationDays": 12, "order": 4},
            ]
        },
        {
            "name": "Cà rốt Baby Đà Lạt (Dalat Baby Carrot)",
            "scientificName": "Daucus carota subsp. sativus",
            "categoryName": "Rau củ hữu cơ Đà Lạt",
            "category": seeded_categories[3],
            "harvestTime": 70.0,
            "growthDays": 70,
            "soilType": VegetableSoilType.SANDY.value,
            "minTemp": 15.0,
            "maxTemp": 22.0,
            "minHumidity": 60.0,
            "maxHumidity": 75.0,
            "expectedYield": 3.5,
            "yieldUnit": "kg/m²",
            "description": "Củ thon nhỏ dài 10-12cm, màu cam rực rỡ, thịt giòn ngọt, vỏ nhẵn bóng không xơ.",
            "image": "https://images.unsplash.com/photo-1598170845058-32b9d6a5da37?auto=format&fit=crop&w=600&q=80",
            "status": "active",
            "isActive": True,
            "stages": [
                {"name": "Gieo hạt thẳng luống", "durationDays": 15, "order": 1},
                {"name": "Tỉa cây con cách gốc", "durationDays": 20, "order": 2},
                {"name": "Tạo củ phình to", "durationDays": 25, "order": 3},
                {"name": "Thu hoạch củ baby", "durationDays": 10, "order": 4},
            ]
        },
        {
            "name": "Khoai tây ruột vàng Solara (Solara Yellow Potato)",
            "scientificName": "Solanum tuberosum L. cv. Solara",
            "categoryName": "Rau củ hữu cơ Đà Lạt",
            "category": seeded_categories[3],
            "harvestTime": 90.0,
            "growthDays": 90,
            "soilType": VegetableSoilType.LOAMY.value,
            "minTemp": 15.0,
            "maxTemp": 24.0,
            "minHumidity": 65.0,
            "maxHumidity": 75.0,
            "expectedYield": 4.8,
            "yieldUnit": "kg/m²",
            "description": "Giống khoai Đức thích nghi xuất sắc tại Đà Lạt, ruột vàng ươm, dẻo thơm, kháng rệp muội và sương mai.",
            "image": "https://images.unsplash.com/photo-1518977676601-b53f82aba655?auto=format&fit=crop&w=600&q=80",
            "status": "active",
            "isActive": True,
            "stages": [
                {"name": "Đặt mầm củ bi giống", "durationDays": 18, "order": 1},
                {"name": "Vun gốc đợt 1 & 2", "durationDays": 30, "order": 2},
                {"name": "Ra hoa đậu củ", "durationDays": 25, "order": 3},
                {"name": "Chín sinh lý & Đào củ", "durationDays": 17, "order": 4},
            ]
        },
    ]

    seeded_vegetables = []
    for veg_info in vegetables_data:
        veg = Vegetable.objects(name=veg_info["name"]).first()
        if not veg:
            veg = Vegetable(**veg_info)
            veg.save()
            print(f"   + Đã tạo giống cây: {veg.name}")
        else:
            for k, val in veg_info.items():
                setattr(veg, k, val)
            veg.save()
            print(f"   = Đã cập nhật giống cây: {veg.name}")
        seeded_vegetables.append(veg)

    # =========================================================================
    # 6. TẠO 10 LÔ HẠT GIỐNG (SEED BATCHES)
    # =========================================================================
    print("\n>> [6/14] Nạp dữ liệu Lô hạt giống (10 lô giống)...")
    seed_batches_data = [
        {
            "batchCode": "SEED-2026-TOM01",
            "crop": seeded_vegetables[0],
            "variety": "Takii Cherry F1",
            "supplier": "Takii Seed Corporation (Nhật Bản)",
            "origin": "Nhật Bản",
            "quantity": 5000.0,
            "initialQuantity": 5000.0,
            "unit": SeedUnit.HAT.value,
            "germinationRate": 96.5,
            "qualityStatus": SeedQualityStatus.PASSED.value,
            "status": SeedBatchStatus.AVAILABLE.value,
            "receivedDate": now - datetime.timedelta(days=45),
            "expiryDate": now + datetime.timedelta(days=550),
            "description": "Lô hạt cà chua cherry Takii nhập khẩu chính ngạch, bao bì mạ nhôm hút chân không.",
        },
        {
            "batchCode": "SEED-2026-TOM02",
            "crop": seeded_vegetables[1],
            "variety": "Rijk Zwaan Beef 348",
            "supplier": "Rijk Zwaan Vietnam LLC",
            "origin": "Hà Lan",
            "quantity": 3000.0,
            "initialQuantity": 3000.0,
            "unit": SeedUnit.HAT.value,
            "germinationRate": 95.0,
            "qualityStatus": SeedQualityStatus.PASSED.value,
            "status": SeedBatchStatus.AVAILABLE.value,
            "receivedDate": now - datetime.timedelta(days=60),
            "expiryDate": now + datetime.timedelta(days=480),
            "description": "Hạt giống cà chua Beef kháng ToMV và Verticillium, tỷ lệ nảy mầm đạt chuẩn quốc tế.",
        },
        {
            "batchCode": "SEED-2026-CUC01",
            "crop": seeded_vegetables[2],
            "variety": "Baby Enza Mini F1",
            "supplier": "Enza Zaden Seeds BV",
            "origin": "Hà Lan",
            "quantity": 10000.0,
            "initialQuantity": 10000.0,
            "unit": SeedUnit.HAT.value,
            "germinationRate": 98.2,
            "qualityStatus": SeedQualityStatus.PASSED.value,
            "status": SeedBatchStatus.AVAILABLE.value,
            "receivedDate": now - datetime.timedelta(days=30),
            "expiryDate": now + datetime.timedelta(days=600),
            "description": "Hạt giống dưa leo baby tự thụ phấn, sinh trưởng khỏe, phân nhánh chồi đều.",
        },
        {
            "batchCode": "SEED-2026-STR01",
            "crop": seeded_vegetables[3],
            "variety": "Hana Tochiotome Cấy Mô",
            "supplier": "Viện Sinh Học Nông Nghiệp Tây Nguyên",
            "origin": "Việt Nam",
            "quantity": 2500.0,
            "initialQuantity": 2500.0,
            "unit": SeedUnit.CAY_CON.value,
            "germinationRate": 94.0,
            "qualityStatus": SeedQualityStatus.PASSED.value,
            "status": SeedBatchStatus.RESERVED.value,
            "receivedDate": now - datetime.timedelta(days=50),
            "expiryDate": now + datetime.timedelta(days=120),
            "description": "Cây con dâu tây Hana nuôi cấy mô F1 sạch virus, rễ tơ phát triển khỏe mạnh.",
        },
        {
            "batchCode": "SEED-2026-PEP01",
            "crop": seeded_vegetables[4],
            "variety": "Syngenta Sweet Bell Trio",
            "supplier": "Syngenta Crop Protection",
            "origin": "Thụy Sĩ",
            "quantity": 4000.0,
            "initialQuantity": 4000.0,
            "unit": SeedUnit.HAT.value,
            "germinationRate": 95.5,
            "qualityStatus": SeedQualityStatus.PASSED.value,
            "status": SeedBatchStatus.AVAILABLE.value,
            "receivedDate": now - datetime.timedelta(days=40),
            "expiryDate": now + datetime.timedelta(days=500),
            "description": "Hạt ớt chuông lai F1 chịu nhiệt và ẩm, tán cây cứng cáp, quả phân bố đều trên thân.",
        },
        {
            "batchCode": "SEED-2026-ROM01",
            "crop": seeded_vegetables[5],
            "variety": "Romaine Paris Island Bejo",
            "supplier": "Bejo Zaden Hà Lan",
            "origin": "Hà Lan",
            "quantity": 20000.0,
            "initialQuantity": 20000.0,
            "unit": SeedUnit.HAT.value,
            "germinationRate": 97.0,
            "qualityStatus": SeedQualityStatus.PASSED.value,
            "status": SeedBatchStatus.AVAILABLE.value,
            "receivedDate": now - datetime.timedelta(days=20),
            "expiryDate": now + datetime.timedelta(days=700),
            "description": "Hạt bọc phấn màu xanh ngọc, thích ứng chuyên biệt cho gieo tự động trên mút xốp thủy canh.",
        },
        {
            "batchCode": "SEED-2026-BUT01",
            "crop": seeded_vegetables[6],
            "variety": "Butterhead Rex RZ",
            "supplier": "Rijk Zwaan Vietnam LLC",
            "origin": "Hà Lan",
            "quantity": 15000.0,
            "initialQuantity": 15000.0,
            "unit": SeedUnit.HAT.value,
            "germinationRate": 98.0,
            "qualityStatus": SeedQualityStatus.PASSED.value,
            "status": SeedBatchStatus.AVAILABLE.value,
            "receivedDate": now - datetime.timedelta(days=25),
            "expiryDate": now + datetime.timedelta(days=650),
            "description": "Giống xà lách mỡ kháng cháy bìa lá (Tipburn) và kháng rệp lá Nasonovia.",
        },
        {
            "batchCode": "SEED-2026-KAL01",
            "crop": seeded_vegetables[7],
            "variety": "Winterbor Curly Kale F1",
            "supplier": "Johnny's Selected Seeds (USA)",
            "origin": "Mỹ",
            "quantity": 8000.0,
            "initialQuantity": 8000.0,
            "unit": SeedUnit.HAT.value,
            "germinationRate": 93.5,
            "qualityStatus": SeedQualityStatus.PASSED.value,
            "status": SeedBatchStatus.AVAILABLE.value,
            "receivedDate": now - datetime.timedelta(days=35),
            "expiryDate": now + datetime.timedelta(days=520),
            "description": "Hạt giống cải kale xoăn sinh trưởng dài ngày, chịu lạnh cực tốt tại vùng cao nguyên Đà Lạt.",
        },
        {
            "batchCode": "SEED-2026-CAR01",
            "crop": seeded_vegetables[8],
            "variety": "Kuroda Baby Carrot F1",
            "supplier": "Takii Seed Corporation (Nhật Bản)",
            "origin": "Nhật Bản",
            "quantity": 5.0,
            "initialQuantity": 10.0,
            "unit": SeedUnit.GOI.value,
            "germinationRate": 92.0,
            "qualityStatus": SeedQualityStatus.PASSED.value,
            "status": SeedBatchStatus.AVAILABLE.value,
            "receivedDate": now - datetime.timedelta(days=90),
            "expiryDate": now + datetime.timedelta(days=360),
            "description": "Gói hạt giống cà rốt tí hon đã qua xử lý kích mầm, độ thuần di truyền 99%.",
        },
        {
            "batchCode": "SEED-2026-POT01",
            "crop": seeded_vegetables[9],
            "variety": "Solara Củ Bi F1",
            "supplier": "Viện Cây Lương Thực & Cây Thực Phẩm",
            "origin": "Việt Nam",
            "quantity": 300.0,
            "initialQuantity": 500.0,
            "unit": SeedUnit.KG.value,
            "germinationRate": 96.0,
            "qualityStatus": SeedQualityStatus.PASSED.value,
            "status": SeedBatchStatus.AVAILABLE.value,
            "receivedDate": now - datetime.timedelta(days=100),
            "expiryDate": now + datetime.timedelta(days=200),
            "description": "Củ giống khoai tây cấp siêu nguyên chủng đường kính 25-35mm, bảo quản kho lạnh 4°C.",
        },
    ]

    seeded_seed_batches = []
    for sb_info in seed_batches_data:
        sb = SeedBatch.objects(batchCode=sb_info["batchCode"]).first()
        if not sb:
            sb = SeedBatch(**sb_info)
            sb.save()
            print(f"   + Đã tạo lô hạt giống: {sb.batchCode} ({sb.variety})")
        else:
            for k, val in sb_info.items():
                setattr(sb, k, val)
            sb.save()
            print(f"   = Đã cập nhật lô hạt giống: {sb.batchCode}")
        seeded_seed_batches.append(sb)

    # =========================================================================
    # 7. TẠO 10 LUỐNG CANH TÁC (BEDS)
    # =========================================================================
    print("\n>> [7/14] Nạp dữ liệu Luống canh tác (10 luống)...")
    beds_data = [
        {
            "name": "Luống A-01 (Cà chua Cherry đỏ)",
            "bedCode": "BED-A01",
            "cage": seeded_cages[0],
            "size": 60.0,
            "length": 30.0,
            "width": 2.0,
            "height": 0.35,
            "soilType": VegetableSoilType.SANDY.value,
            "substrateType": "Xơ dừa xử lý tanin trộn phân trùn quế",
            "irrigationType": "Tưới nhỏ giọt bù áp đầu cắm 2L/h",
            "targetPh": 6.2,
            "targetEc": 1.8,
            "maxPlantCapacity": 450,
            "currentPlantCount": 420,
            "status": BedStatus.PLANTED.value,
            "growthStatus": GrowthStatus.GOOD.value,
            "growthStage": GrowthStage.DAU_QUA.value,
            "pestStatus": PestStatus.NONE.value,
            "crops": [seeded_vegetables[0]],
            "notes": "Cây đang nuôi chùm quả thứ 4, phát triển khỏe khoắn.",
            "image": "https://images.unsplash.com/photo-1592841200221-a6898f307baa?auto=format&fit=crop&w=600&q=80"
        },
        {
            "name": "Luống A-02 (Cà chua Beef Hà Lan)",
            "bedCode": "BED-A02",
            "cage": seeded_cages[0],
            "size": 60.0,
            "length": 30.0,
            "width": 2.0,
            "height": 0.35,
            "soilType": VegetableSoilType.LOAMY.value,
            "substrateType": "Đất đỏ bazan trộn tro trấu vi sinh",
            "irrigationType": "Tưới nhỏ giọt tự động hồi ẩm",
            "targetPh": 6.4,
            "targetEc": 2.0,
            "maxPlantCapacity": 400,
            "currentPlantCount": 380,
            "status": BedStatus.PLANTED.value,
            "growthStatus": GrowthStatus.EXCELLENT.value,
            "growthStage": GrowthStage.RA_HOA.value,
            "pestStatus": PestStatus.NONE.value,
            "crops": [seeded_vegetables[1]],
            "notes": "Hoa nở đồng đều, ong thụ phấn tích cực.",
            "image": "https://images.unsplash.com/photo-1546470427-0d4db154ceb7?auto=format&fit=crop&w=600&q=80"
        },
        {
            "name": "Luống B-01 (Dưa leo Baby Nhật)",
            "bedCode": "BED-B01",
            "cage": seeded_cages[1],
            "size": 50.0,
            "length": 25.0,
            "width": 2.0,
            "height": 0.30,
            "soilType": VegetableSoilType.PEATY.value,
            "substrateType": "Giá thể mùn dừa đóng bao PE hai lớp",
            "irrigationType": "Châm phân dinh dưỡng tự động Dosatron",
            "targetPh": 6.0,
            "targetEc": 1.9,
            "maxPlantCapacity": 500,
            "currentPlantCount": 490,
            "status": BedStatus.PLANTED.value,
            "growthStatus": GrowthStatus.GOOD.value,
            "growthStage": GrowthStage.THU_HOACH.value,
            "pestStatus": PestStatus.LOW.value,
            "pestDetail": "Xuất hiện rải rác vài đốm phấn trắng nhẹ, đã xử lý chế phẩm sinh học",
            "crops": [seeded_vegetables[2]],
            "notes": "Đang thu hoạch đợt rộ buổi sáng mỗi ngày 60-80kg.",
            "image": "https://images.unsplash.com/photo-1604977042946-1eecc30f269e?auto=format&fit=crop&w=600&q=80"
        },
        {
            "name": "Luống B-02 (Luống nghỉ gối vụ Dưa leo)",
            "bedCode": "BED-B02",
            "cage": seeded_cages[1],
            "size": 50.0,
            "length": 25.0,
            "width": 2.0,
            "height": 0.30,
            "soilType": VegetableSoilType.PEATY.value,
            "substrateType": "Giá thể mới ủ nấm đối kháng Trichoderma",
            "irrigationType": "Hệ thống tưới nhỏ giọt đã kiểm tra thông suốt",
            "targetPh": 6.5,
            "targetEc": 1.2,
            "maxPlantCapacity": 500,
            "currentPlantCount": 0,
            "status": BedStatus.AVAILABLE.value,
            "growthStatus": GrowthStatus.NONE.value,
            "growthStage": GrowthStage.NONE.value,
            "pestStatus": PestStatus.NONE.value,
            "crops": [],
            "notes": "Đất nghỉ sẵn sàng, chuẩn bị xuống giống dưa leo vụ mới.",
            "image": "https://images.unsplash.com/photo-1585320806297-9794b3e4eeae?auto=format&fit=crop&w=600&q=80"
        },
        {
            "name": "Luống C-01 (Dâu tây Hana A-Frame)",
            "bedCode": "BED-C01",
            "cage": seeded_cages[2],
            "size": 40.0,
            "length": 20.0,
            "width": 2.0,
            "height": 1.20,
            "soilType": VegetableSoilType.SANDY.value,
            "substrateType": "Giá thể xơ dừa chuyên dụng máng treo A-Frame",
            "irrigationType": "Tưới nhỏ giọt vi lượng định kỳ 4 lần/ngày",
            "targetPh": 5.8,
            "targetEc": 1.4,
            "maxPlantCapacity": 600,
            "currentPlantCount": 580,
            "status": BedStatus.PLANTED.value,
            "growthStatus": GrowthStatus.GOOD.value,
            "growthStage": GrowthStage.DAU_QUA.value,
            "pestStatus": PestStatus.NONE.value,
            "crops": [seeded_vegetables[3]],
            "notes": "Quả dâu bắt đầu ửng hồng, hương thơm nhẹ.",
            "image": "https://images.unsplash.com/photo-1464965911861-746a04b4bca6?auto=format&fit=crop&w=600&q=80"
        },
        {
            "name": "Luống C-02 (Dâu tây Hana Hữu Cơ)",
            "bedCode": "BED-C02",
            "cage": seeded_cages[2],
            "size": 40.0,
            "length": 20.0,
            "width": 2.0,
            "height": 1.20,
            "soilType": VegetableSoilType.SANDY.value,
            "substrateType": "Giá thể hữu cơ vi sinh than bùn",
            "irrigationType": "Tưới nhỏ giọt máng hồi lưu",
            "targetPh": 5.9,
            "targetEc": 1.5,
            "maxPlantCapacity": 600,
            "currentPlantCount": 550,
            "status": BedStatus.PLANTED.value,
            "growthStatus": GrowthStatus.AVERAGE.value,
            "growthStage": GrowthStage.PHAT_TRIEN.value,
            "pestStatus": PestStatus.LOW.value,
            "pestDetail": "Có dấu hiệu bọ trĩ nhẹ ở đầu lá ngọn non, đang phun tinh dầu sầu đâu Neem",
            "crops": [seeded_vegetables[3]],
            "notes": "Cây đang phục hồi đọt non, giữ ẩm mát vào buổi trưa.",
            "image": "https://images.unsplash.com/photo-1464965911861-746a04b4bca6?auto=format&fit=crop&w=600&q=80"
        },
        {
            "name": "Luống D-01 (Ớt chuông Sweet Pepper)",
            "bedCode": "BED-D01",
            "cage": seeded_cages[3],
            "size": 60.0,
            "length": 30.0,
            "width": 2.0,
            "height": 0.35,
            "soilType": VegetableSoilType.LOAMY.value,
            "substrateType": "Đất thịt nhẹ tơi xốp giàu kali",
            "irrigationType": "Tưới nhỏ giọt kết hợp bón phân hòa tan",
            "targetPh": 6.5,
            "targetEc": 2.2,
            "maxPlantCapacity": 350,
            "currentPlantCount": 340,
            "status": BedStatus.PLANTED.value,
            "growthStatus": GrowthStatus.EXCELLENT.value,
            "growthStage": GrowthStage.DAU_QUA.value,
            "pestStatus": PestStatus.NONE.value,
            "crops": [seeded_vegetables[4]],
            "notes": "Quả ớt chuông căng bóng, thành quả dày chắc.",
            "image": "https://images.unsplash.com/photo-1563565375-f3fdfdbefa83?auto=format&fit=crop&w=600&q=80"
        },
        {
            "name": "Luống D-02 (Luống sau thu hoạch Cà rốt)",
            "bedCode": "BED-D02",
            "cage": seeded_cages[3],
            "size": 50.0,
            "length": 25.0,
            "width": 2.0,
            "height": 0.30,
            "soilType": VegetableSoilType.SANDY.value,
            "substrateType": "Đất cát pha phù sa đã làm sạch rễ",
            "irrigationType": "Phun mưa cục bộ rửa đất",
            "targetPh": 6.6,
            "targetEc": 1.0,
            "maxPlantCapacity": 400,
            "currentPlantCount": 0,
            "status": BedStatus.HARVESTED.value,
            "growthStatus": GrowthStatus.NONE.value,
            "growthStage": GrowthStage.NONE.value,
            "pestStatus": PestStatus.NONE.value,
            "crops": [],
            "notes": "Vừa hoàn tất thu hoạch 1.250kg cà rốt baby, đang phơi ải đất.",
            "image": "https://images.unsplash.com/photo-1598170845058-32b9d6a5da37?auto=format&fit=crop&w=600&q=80"
        },
        {
            "name": "Luống E-01 (Giàn NFT Xà lách Romaine)",
            "bedCode": "BED-E01",
            "cage": seeded_cages[4],
            "size": 45.0,
            "length": 30.0,
            "width": 1.5,
            "height": 0.85,
            "soilType": VegetableSoilType.PEATY.value,
            "substrateType": "Máng nhựa uPVC chuyên dụng thủy canh màng mỏng NFT",
            "irrigationType": "Tuần hoàn dung dịch dinh dưỡng khép kín 24/7",
            "targetPh": 6.0,
            "targetEc": 1.6,
            "maxPlantCapacity": 800,
            "currentPlantCount": 780,
            "status": BedStatus.PLANTED.value,
            "growthStatus": GrowthStatus.GOOD.value,
            "growthStage": GrowthStage.PHAT_TRIEN.value,
            "pestStatus": PestStatus.NONE.value,
            "crops": [seeded_vegetables[5]],
            "notes": "Rau xà lách lên đều, tán lá xanh sáng không dính cặn bẩn.",
            "image": "https://images.unsplash.com/photo-1622383563227-04401ab4e5ea?auto=format&fit=crop&w=600&q=80"
        },
        {
            "name": "Luống F-01 (Giàn Cải Kale & Thảo dược)",
            "bedCode": "BED-F01",
            "cage": seeded_cages[5],
            "size": 45.0,
            "length": 30.0,
            "width": 1.5,
            "height": 0.85,
            "soilType": VegetableSoilType.PEATY.value,
            "substrateType": "Hệ thống máng uPVC và bồn chứa dinh dưỡng hữu cơ",
            "irrigationType": "Hệ thống bơm định lượng tự động",
            "targetPh": 6.2,
            "targetEc": 1.8,
            "maxPlantCapacity": 600,
            "currentPlantCount": 0,
            "status": BedStatus.MAINTENANCE.value,
            "growthStatus": GrowthStatus.NONE.value,
            "growthStage": GrowthStage.NONE.value,
            "pestStatus": PestStatus.NONE.value,
            "maintenanceReason": "Bảo trì súc rửa đường ống và thay mới lọc vi sinh định kỳ",
            "maintenanceStartDate": now - datetime.timedelta(days=2),
            "crops": [],
            "notes": "Đang bảo dưỡng hệ thống bơm tuần hoàn, dự kiến xong trong 2 ngày.",
            "image": "https://images.unsplash.com/photo-1524179091875-bf99a9a6af57?auto=format&fit=crop&w=600&q=80"
        },
    ]

    seeded_beds = []
    for b_info in beds_data:
        bed = Bed.objects(bedCode=b_info["bedCode"]).first()
        if not bed:
            bed = Bed(**b_info)
            bed.save()
            print(f"   + Đã tạo luống: {bed.name} ({bed.bedCode})")
        else:
            for k, val in b_info.items():
                setattr(bed, k, val)
            bed.save()
            print(f"   = Đã cập nhật luống: {bed.name} ({bed.bedCode})")
        seeded_beds.append(bed)

    # Gán luống vào lồng tương ứng
    seeded_cages[0].beds = [seeded_beds[0], seeded_beds[1]]
    seeded_cages[0].save()
    seeded_cages[1].beds = [seeded_beds[2], seeded_beds[3]]
    seeded_cages[1].save()
    seeded_cages[2].beds = [seeded_beds[4], seeded_beds[5]]
    seeded_cages[2].save()
    seeded_cages[3].beds = [seeded_beds[6], seeded_beds[7]]
    seeded_cages[3].save()
    seeded_cages[4].beds = [seeded_beds[8]]
    seeded_cages[4].save()
    seeded_cages[5].beds = [seeded_beds[9]]
    seeded_cages[5].save()

    # =========================================================================
    # 8. TẠO 10 VỤ MÙA / ĐỢT CANH TÁC (CROP CYCLES)
    # =========================================================================
    print("\n>> [8/14] Nạp dữ liệu Vụ mùa / Đợt canh tác (10 vụ mùa)...")
    crop_cycles_data = [
        {
            "cycleCode": "CYC-2026-TOM01",
            "name": "Vụ Cà Chua Cherry Xuân Hè 2026",
            "greenhouse": seeded_greenhouses[0],
            "cage": seeded_cages[0],
            "bed": seeded_beds[0],
            "crop": seeded_vegetables[0],
            "variety": "Takii Cherry F1",
            "seedBatch": seeded_seed_batches[0],
            "plannedStartDate": now - datetime.timedelta(days=50),
            "plannedEndDate": now + datetime.timedelta(days=35),
            "actualStartDate": now - datetime.timedelta(days=50),
            "expectedHarvestTime": 85.0,
            "targetYield": 1800.0,
            "plantedQuantity": 420.0,
            "deadQuantity": 5.0,
            "stage": CropCycleStage.DAU_QUA.value,
            "status": CropCycleStatus.ACTIVE.value,
            "notes": "Vụ mùa sinh trưởng đồng đều, quả đậu chùm dày và bóng đẹp.",
        },
        {
            "cycleCode": "CYC-2026-TOM02",
            "name": "Vụ Cà Chua Beef Hà Lan Cao Cấp",
            "greenhouse": seeded_greenhouses[0],
            "cage": seeded_cages[0],
            "bed": seeded_beds[1],
            "crop": seeded_vegetables[1],
            "variety": "Rijk Zwaan Beef 348",
            "seedBatch": seeded_seed_batches[1],
            "plannedStartDate": now - datetime.timedelta(days=40),
            "plannedEndDate": now + datetime.timedelta(days=55),
            "actualStartDate": now - datetime.timedelta(days=40),
            "expectedHarvestTime": 95.0,
            "targetYield": 2200.0,
            "plantedQuantity": 380.0,
            "deadQuantity": 4.0,
            "stage": CropCycleStage.RA_HOA.value,
            "status": CropCycleStatus.ACTIVE.value,
            "notes": "Đang nuôi chồi nhánh khỏe, cắm cọc đỡ ngọn.",
        },
        {
            "cycleCode": "CYC-2026-CUC01",
            "name": "Vụ Dưa Leo Baby Nhật Thu Hoạch Rộ",
            "greenhouse": seeded_greenhouses[0],
            "cage": seeded_cages[1],
            "bed": seeded_beds[2],
            "crop": seeded_vegetables[2],
            "variety": "Baby Enza Mini F1",
            "seedBatch": seeded_seed_batches[2],
            "plannedStartDate": now - datetime.timedelta(days=35),
            "plannedEndDate": now + datetime.timedelta(days=10),
            "actualStartDate": now - datetime.timedelta(days=35),
            "expectedHarvestTime": 45.0,
            "targetYield": 1200.0,
            "actualYield": 750.0,
            "plantedQuantity": 490.0,
            "deadQuantity": 8.0,
            "stage": CropCycleStage.THU_HOACH.value,
            "status": CropCycleStatus.HARVESTING.value,
            "notes": "Đã thu hoạch 750kg xuất khẩu cho hệ thống siêu thị.",
        },
        {
            "cycleCode": "CYC-2026-STR01",
            "name": "Vụ Dâu Tây Hana A-Frame Lô 1",
            "greenhouse": seeded_greenhouses[1],
            "cage": seeded_cages[2],
            "bed": seeded_beds[4],
            "crop": seeded_vegetables[3],
            "variety": "Hana Tochiotome Cấy Mô",
            "seedBatch": seeded_seed_batches[3],
            "plannedStartDate": now - datetime.timedelta(days=60),
            "plannedEndDate": now + datetime.timedelta(days=30),
            "actualStartDate": now - datetime.timedelta(days=60),
            "expectedHarvestTime": 90.0,
            "targetYield": 700.0,
            "plantedQuantity": 580.0,
            "deadQuantity": 10.0,
            "stage": CropCycleStage.DAU_QUA.value,
            "status": CropCycleStatus.ACTIVE.value,
            "notes": "Đang trong giai đoạn dâu chuyển màu sang đỏ cam.",
        },
        {
            "cycleCode": "CYC-2026-STR02",
            "name": "Vụ Dâu Tây Hana Hữu Cơ Lô 2",
            "greenhouse": seeded_greenhouses[1],
            "cage": seeded_cages[2],
            "bed": seeded_beds[5],
            "crop": seeded_vegetables[3],
            "variety": "Hana Tochiotome Cấy Mô",
            "seedBatch": seeded_seed_batches[3],
            "plannedStartDate": now - datetime.timedelta(days=30),
            "plannedEndDate": now + datetime.timedelta(days=60),
            "actualStartDate": now - datetime.timedelta(days=30),
            "expectedHarvestTime": 90.0,
            "targetYield": 650.0,
            "plantedQuantity": 550.0,
            "deadQuantity": 12.0,
            "stage": CropCycleStage.PHAT_TRIEN.value,
            "status": CropCycleStatus.ACTIVE.value,
            "notes": "Cắt tỉa ngó thừa, tập trung nuôi thân lá chính.",
        },
        {
            "cycleCode": "CYC-2026-PEP01",
            "name": "Vụ Ớt Chuông Sweet Pepper Đà Lạt",
            "greenhouse": seeded_greenhouses[1],
            "cage": seeded_cages[3],
            "bed": seeded_beds[6],
            "crop": seeded_vegetables[4],
            "variety": "Syngenta Sweet Bell Trio",
            "seedBatch": seeded_seed_batches[4],
            "plannedStartDate": now - datetime.timedelta(days=70),
            "plannedEndDate": now + datetime.timedelta(days=35),
            "actualStartDate": now - datetime.timedelta(days=70),
            "expectedHarvestTime": 105.0,
            "targetYield": 1500.0,
            "plantedQuantity": 340.0,
            "deadQuantity": 5.0,
            "stage": CropCycleStage.DAU_QUA.value,
            "status": CropCycleStatus.ACTIVE.value,
            "notes": "Quả đã đạt kích thước tiêu chuẩn, đang lên màu vàng đỏ.",
        },
        {
            "cycleCode": "CYC-2026-ROM01",
            "name": "Vụ Thủy Canh Xà Lách Romaine Đợt 4",
            "greenhouse": seeded_greenhouses[2],
            "cage": seeded_cages[4],
            "bed": seeded_beds[8],
            "crop": seeded_vegetables[5],
            "variety": "Romaine Paris Island Bejo",
            "seedBatch": seeded_seed_batches[5],
            "plannedStartDate": now - datetime.timedelta(days=25),
            "plannedEndDate": now + datetime.timedelta(days=17),
            "actualStartDate": now - datetime.timedelta(days=25),
            "expectedHarvestTime": 42.0,
            "targetYield": 800.0,
            "plantedQuantity": 780.0,
            "deadQuantity": 6.0,
            "stage": CropCycleStage.PHAT_TRIEN.value,
            "status": CropCycleStatus.ACTIVE.value,
            "notes": "Màng dinh dưỡng hồi lưu ổn định, pH 6.0, EC 1.6.",
        },
        {
            "cycleCode": "CYC-2026-CUC02",
            "name": "Vụ Dưa Leo Baby Kế Hoạch Vụ Thu",
            "greenhouse": seeded_greenhouses[0],
            "cage": seeded_cages[1],
            "bed": seeded_beds[3],
            "crop": seeded_vegetables[2],
            "variety": "Baby Enza Mini F1",
            "seedBatch": seeded_seed_batches[2],
            "plannedStartDate": now + datetime.timedelta(days=7),
            "plannedEndDate": now + datetime.timedelta(days=52),
            "expectedHarvestTime": 45.0,
            "targetYield": 1300.0,
            "plantedQuantity": 500.0,
            "deadQuantity": 0.0,
            "stage": CropCycleStage.GIEO_UOM.value,
            "status": CropCycleStatus.PLANNED.value,
            "notes": "Đã chuẩn bị khay ươm hạt mầm, chờ xuống luống B-02.",
        },
        {
            "cycleCode": "CYC-2026-CAR01",
            "name": "Vụ Cà Rốt Baby Đà Lạt Đợt 1 (Đã Chốt)",
            "greenhouse": seeded_greenhouses[1],
            "cage": seeded_cages[3],
            "bed": seeded_beds[7],
            "crop": seeded_vegetables[8],
            "variety": "Kuroda Baby Carrot F1",
            "seedBatch": seeded_seed_batches[8],
            "plannedStartDate": now - datetime.timedelta(days=80),
            "plannedEndDate": now - datetime.timedelta(days=10),
            "actualStartDate": now - datetime.timedelta(days=80),
            "actualEndDate": now - datetime.timedelta(days=10),
            "actualHarvestDate": now - datetime.timedelta(days=10),
            "expectedHarvestTime": 70.0,
            "targetYield": 1200.0,
            "actualYield": 1250.0,
            "plantedQuantity": 400.0,
            "deadQuantity": 15.0,
            "harvestRating": "Xuất sắc (Đạt 104% chỉ tiêu)",
            "stage": CropCycleStage.THU_HOACH.value,
            "status": CropCycleStatus.COMPLETED.value,
            "notes": "Thu hoạch hoàn tất, củ đạt chuẩn loại 1 đóng gói xuất khẩu.",
        },
        {
            "cycleCode": "CYC-2026-KAL01",
            "name": "Vụ Cải Xoăn Kale Hữu Cơ Vụ Đông",
            "greenhouse": seeded_greenhouses[2],
            "cage": seeded_cages[5],
            "bed": seeded_beds[9],
            "crop": seeded_vegetables[7],
            "variety": "Winterbor Curly Kale F1",
            "seedBatch": seeded_seed_batches[7],
            "plannedStartDate": now - datetime.timedelta(days=75),
            "plannedEndDate": now - datetime.timedelta(days=10),
            "actualStartDate": now - datetime.timedelta(days=75),
            "actualEndDate": now - datetime.timedelta(days=10),
            "actualHarvestDate": now - datetime.timedelta(days=10),
            "expectedHarvestTime": 65.0,
            "targetYield": 900.0,
            "actualYield": 920.0,
            "plantedQuantity": 600.0,
            "deadQuantity": 18.0,
            "harvestRating": "Tốt",
            "stage": CropCycleStage.THU_HOACH.value,
            "status": CropCycleStatus.COMPLETED.value,
            "notes": "Hoàn tất thu hoạch tỉa lá, đang bảo trì giàn trồng.",
        },
    ]

    seeded_crop_cycles = []
    for cc_info in crop_cycles_data:
        cc = CropCycle.objects(cycleCode=cc_info["cycleCode"]).first()
        alloc = BedAllocation(
            bed=cc_info["bed"],
            cage=cc_info["cage"],
            greenhouse=cc_info["greenhouse"],
            allocatedQuantity=cc_info.get("plantedQuantity", 100),
            areaUsed=cc_info["bed"].size or 50.0,
            status=BedAllocationStatus.ACTIVE.value
        )
        if not cc:
            cc = CropCycle(**cc_info)
            cc.allocations = [alloc]
            cc.save()
            print(f"   + Đã tạo vụ mùa: {cc.name} ({cc.cycleCode}) - {cc.status}")
        else:
            for k, val in cc_info.items():
                setattr(cc, k, val)
            cc.allocations = [alloc]
            cc.save()
            print(f"   = Đã cập nhật vụ mùa: {cc.name} ({cc.cycleCode})")
        seeded_crop_cycles.append(cc)

    # Cập nhật cropCycleInfo cho các luống
    for i, b in enumerate(seeded_beds):
        if i < len(seeded_crop_cycles):
            c_info = BedCropCycleInfo(
                startDate=seeded_crop_cycles[i].plannedStartDate,
                harvestDate=seeded_crop_cycles[i].plannedEndDate
            )
            b.cropCycle = c_info
            b.save()

    # =========================================================================
    # 9. TẠO 10 NHIỆM VỤ CHĂM SÓC & NHẬT KÝ (CARE TASKS)
    # =========================================================================
    print("\n>> [9/14] Nạp dữ liệu Nhiệm vụ chăm sóc & Nhật ký (10 nhiệm vụ)...")
    today_str = now.strftime("%Y-%m-%d")
    yesterday_str = (now - datetime.timedelta(days=1)).strftime("%Y-%m-%d")

    care_tasks_data = [
        {
            "title": "Châm dung dịch dinh dưỡng tưới nhỏ giọt A+B cho Cà chua",
            "taskType": CareTaskType.BON_PHAN.value,
            "cropCycle": seeded_crop_cycles[0],
            "bed": seeded_beds[0],
            "greenhouse": seeded_greenhouses[0],
            "assignedTo": seeded_users["staff.hung@greenhouse.com"],
            "amount": 150.0,
            "unit": "lít",
            "performedBy": "Lê Văn Hùng (KTV Dinh dưỡng)",
            "shift": CareTaskShift.MORNING.value,
            "taskDate": today_str,
            "status": CareTaskStatus.COMPLETED.value,
            "completedAt": now - datetime.timedelta(hours=4),
            "completedBy": seeded_users["staff.hung@greenhouse.com"],
            "notes": "EC bồn châm đo được 1.85 mS/cm, pH 6.2 chuẩn VietGAP.",
            "materials_used": [{"name": "Phân bón NPK hòa tan Haifa Multi-K", "quantity": 2.5, "unit": "kg"}],
            "proofImages": ["https://images.unsplash.com/photo-1585320806297-9794b3e4eeae?auto=format&fit=crop&w=600&q=80"]
        },
        {
            "title": "Tỉa chồi nách và quấn dây đỡ thân Cà chua Beef",
            "taskType": CareTaskType.TIA_CANH.value,
            "cropCycle": seeded_crop_cycles[1],
            "bed": seeded_beds[1],
            "greenhouse": seeded_greenhouses[0],
            "assignedTo": seeded_users["staff.mai@greenhouse.com"],
            "amount": 380.0,
            "unit": "gốc",
            "performedBy": "Phạm Thị Mai (Bác sĩ Cây trồng)",
            "shift": CareTaskShift.AFTERNOON.value,
            "taskDate": today_str,
            "status": CareTaskStatus.IN_PROGRESS.value,
            "notes": "Đã tỉa xong 200 gốc, gom chồi nách tiêu hủy tránh nấm bệnh.",
            "materials_used": [{"name": "Kẹp thân cà chua Bato", "quantity": 150, "unit": "chiếc"}]
        },
        {
            "title": "Thu hoạch dưa leo baby đợt sáng và đóng sọt mát",
            "taskType": CareTaskType.KHAC.value,
            "cropCycle": seeded_crop_cycles[2],
            "bed": seeded_beds[2],
            "greenhouse": seeded_greenhouses[0],
            "assignedTo": seeded_users["staff.lan@greenhouse.com"],
            "amount": 75.0,
            "unit": "kg",
            "performedBy": "Đặng Ngọc Lan (KTV Thu hoạch)",
            "shift": CareTaskShift.MORNING.value,
            "taskDate": today_str,
            "status": CareTaskStatus.COMPLETED.value,
            "completedAt": now - datetime.timedelta(hours=6),
            "completedBy": seeded_users["staff.lan@greenhouse.com"],
            "notes": "Dưa thẳng, xanh bóng, đường kính 2-2.5cm đạt chuẩn loại A xuất khẩu.",
            "proofImages": ["https://images.unsplash.com/photo-1604977042946-1eecc30f269e?auto=format&fit=crop&w=600&q=80"]
        },
        {
            "title": "Phun chế phẩm sinh học phòng ngừa bọ trĩ trên Dâu tây",
            "taskType": CareTaskType.PHUN_THUOC.value,
            "cropCycle": seeded_crop_cycles[4],
            "bed": seeded_beds[5],
            "greenhouse": seeded_greenhouses[1],
            "assignedTo": seeded_users["staff.mai@greenhouse.com"],
            "amount": 20.0,
            "unit": "lít",
            "performedBy": "Phạm Thị Mai",
            "shift": CareTaskShift.AFTERNOON.value,
            "taskDate": today_str,
            "status": CareTaskStatus.PENDING.value,
            "notes": "Sử dụng tinh dầu Neem Oil sinh học 0.3%, cách ly 0 ngày an toàn tuyệt đối.",
            "materials_used": [{"name": "Tinh dầu Neem Oil hữu cơ nguyên chất", "quantity": 60, "unit": "ml"}]
        },
        {
            "title": "Kiểm tra hệ thống bẫy dính vàng và lưới chắn côn trùng",
            "taskType": CareTaskType.KIEM_TRA.value,
            "cropCycle": seeded_crop_cycles[3],
            "bed": seeded_beds[4],
            "greenhouse": seeded_greenhouses[1],
            "assignedTo": seeded_users["staff.tuan@greenhouse.com"],
            "amount": 24.0,
            "unit": "tấm bẫy",
            "performedBy": "Hoàng Anh Tuấn",
            "shift": CareTaskShift.MORNING.value,
            "taskDate": yesterday_str,
            "status": CareTaskStatus.COMPLETED.value,
            "completedAt": now - datetime.timedelta(days=1, hours=3),
            "notes": "Mật độ côn trùng bám dính cực thấp (< 5 con/tấm), hệ thống lưới an toàn.",
        },
        {
            "title": "Tưới nước thẩm thấu bổ sung Canxi Bo chống thối đáy quả Ớt",
            "taskType": CareTaskType.TUOI_NUOC.value,
            "cropCycle": seeded_crop_cycles[5],
            "bed": seeded_beds[6],
            "greenhouse": seeded_greenhouses[1],
            "assignedTo": seeded_users["staff.hung@greenhouse.com"],
            "amount": 200.0,
            "unit": "lít",
            "performedBy": "Lê Văn Hùng",
            "shift": CareTaskShift.MORNING.value,
            "taskDate": today_str,
            "status": CareTaskStatus.COMPLETED.value,
            "completedAt": now - datetime.timedelta(hours=5),
            "notes": "Bổ sung Canxi Chelate chống hiện tượng Blossom End Rot ở chóp quả ớt chuông.",
        },
        {
            "title": "Đo kiểm EC/pH và bổ sung khoáng màng NFT Xà lách Romaine",
            "taskType": CareTaskType.KIEM_TRA.value,
            "cropCycle": seeded_crop_cycles[6],
            "bed": seeded_beds[8],
            "greenhouse": seeded_greenhouses[2],
            "assignedTo": seeded_users["staff.hung@greenhouse.com"],
            "amount": 500.0,
            "unit": "lít dung dịch",
            "performedBy": "Lê Văn Hùng",
            "shift": CareTaskShift.MORNING.value,
            "taskDate": today_str,
            "status": CareTaskStatus.COMPLETED.value,
            "completedAt": now - datetime.timedelta(hours=2),
            "notes": "Bồn chứa 5.000L ổn định, nhiệt độ nước 22.4°C rất mát cho rễ xà lách.",
        },
        {
            "title": "Rửa đường ống và khử trùng máng giàn trồng F-01",
            "taskType": CareTaskType.VE_SINH.value,
            "cropCycle": seeded_crop_cycles[9],
            "bed": seeded_beds[9],
            "greenhouse": seeded_greenhouses[2],
            "assignedTo": seeded_users["staff.tuan@greenhouse.com"],
            "amount": 100.0,
            "unit": "mét máng",
            "performedBy": "Hoàng Anh Tuấn",
            "shift": CareTaskShift.AFTERNOON.value,
            "taskDate": today_str,
            "status": CareTaskStatus.IN_PROGRESS.value,
            "notes": "Đang dùng dung dịch Oxy già H2O2 nông nghiệp nồng độ 1% để súc rửa máng uPVC.",
        },
        {
            "title": "Ủ giá thể vôi bột và nấm Trichoderma luống B-02",
            "taskType": CareTaskType.BON_PHAN.value,
            "cropCycle": seeded_crop_cycles[7],
            "bed": seeded_beds[3],
            "greenhouse": seeded_greenhouses[0],
            "assignedTo": seeded_users["staff.hung@greenhouse.com"],
            "amount": 50.0,
            "unit": "bao giá thể",
            "performedBy": "Lê Văn Hùng",
            "shift": CareTaskShift.MORNING.value,
            "taskDate": yesterday_str,
            "status": CareTaskStatus.COMPLETED.value,
            "notes": "Đảo trộn đều, đậy màng ủ yếm khí 5 ngày trước khi đưa cây con vào.",
        },
        {
            "title": "Cố định giàn lưới leo và chỉnh béc tưới Dưa leo Baby",
            "taskType": CareTaskType.LAM_GIAN.value,
            "cropCycle": seeded_crop_cycles[2],
            "bed": seeded_beds[2],
            "greenhouse": seeded_greenhouses[0],
            "assignedTo": seeded_users["staff.lan@greenhouse.com"],
            "amount": 25.0,
            "unit": "mét giàn",
            "performedBy": "Đặng Ngọc Lan",
            "shift": CareTaskShift.AFTERNOON.value,
            "taskDate": today_str,
            "status": CareTaskStatus.DELAYED.value,
            "delayedAt": now - datetime.timedelta(hours=1),
            "delayReason": "Tạm hoãn do ưu tiên đóng gói đơn hàng dưa leo xuất khẩu cho khách",
            "notes": "Sẽ thực hiện tiếp vào đầu ca sáng ngày mai.",
        },
    ]

    seeded_care_tasks = []
    for ct_info in care_tasks_data:
        ct = CareTask.objects(title=ct_info["title"], cropCycle=ct_info["cropCycle"]).first()
        if not ct:
            ct = CareTask(**ct_info)
            ct.save()
            print(f"   + Đã tạo nhiệm vụ chăm sóc: {ct.title} ({ct.status})")
        else:
            for k, val in ct_info.items():
                setattr(ct, k, val)
            ct.save()
            print(f"   = Đã cập nhật nhiệm vụ chăm sóc: {ct.title}")
        seeded_care_tasks.append(ct)

    # =========================================================================
    # 10. TẠO 10 BẢN GHI ĐO MÔI TRƯỜNG IOT (SENSOR READINGS)
    # =========================================================================
    print("\n>> [10/14] Nạp dữ liệu Đo lường Môi trường IoT (10 bản ghi gần nhất)...")
    sensor_readings_data = [
        {"greenhouse": seeded_greenhouses[0], "cage": seeded_cages[0], "bed": seeded_beds[0], "cropCycle": seeded_crop_cycles[0], "temperature": 24.2, "humidity": 72.5, "light": 38500, "soilMoisture": 68.0, "ph": 6.3, "ec": 1.85, "co2": 520, "recordedAt": now - datetime.timedelta(minutes=15)},
        {"greenhouse": seeded_greenhouses[0], "cage": seeded_cages[1], "bed": seeded_beds[2], "cropCycle": seeded_crop_cycles[2], "temperature": 25.1, "humidity": 70.0, "light": 42000, "soilMoisture": 71.5, "ph": 6.1, "ec": 1.92, "co2": 490, "recordedAt": now - datetime.timedelta(minutes=30)},
        {"greenhouse": seeded_greenhouses[1], "cage": seeded_cages[2], "bed": seeded_beds[4], "cropCycle": seeded_crop_cycles[3], "temperature": 21.8, "humidity": 76.0, "light": 29000, "soilMoisture": 65.0, "ph": 5.8, "ec": 1.45, "co2": 550, "recordedAt": now - datetime.timedelta(minutes=45)},
        {"greenhouse": seeded_greenhouses[1], "cage": seeded_cages[3], "bed": seeded_beds[6], "cropCycle": seeded_crop_cycles[5], "temperature": 26.4, "humidity": 68.5, "light": 46000, "soilMoisture": 64.0, "ph": 6.5, "ec": 2.15, "co2": 470, "recordedAt": now - datetime.timedelta(hours=1)},
        {"greenhouse": seeded_greenhouses[2], "cage": seeded_cages[4], "bed": seeded_beds[8], "cropCycle": seeded_crop_cycles[6], "temperature": 22.5, "humidity": 78.0, "light": 31000, "soilMoisture": 85.0, "ph": 6.0, "ec": 1.62, "co2": 580, "recordedAt": now - datetime.timedelta(hours=2)},
        {"greenhouse": seeded_greenhouses[0], "cage": seeded_cages[0], "bed": seeded_beds[1], "cropCycle": seeded_crop_cycles[1], "temperature": 23.9, "humidity": 74.0, "light": 36000, "soilMoisture": 69.2, "ph": 6.4, "ec": 1.95, "co2": 535, "recordedAt": now - datetime.timedelta(hours=3)},
        {"greenhouse": seeded_greenhouses[1], "cage": seeded_cages[2], "bed": seeded_beds[5], "cropCycle": seeded_crop_cycles[4], "temperature": 22.0, "humidity": 75.5, "light": 27500, "soilMoisture": 66.8, "ph": 5.9, "ec": 1.50, "co2": 560, "recordedAt": now - datetime.timedelta(hours=4)},
        {"greenhouse": seeded_greenhouses[0], "cage": seeded_cages[1], "bed": seeded_beds[2], "cropCycle": seeded_crop_cycles[2], "temperature": 27.2, "humidity": 65.0, "light": 52000, "soilMoisture": 67.0, "ph": 6.2, "ec": 1.88, "co2": 440, "recordedAt": now - datetime.timedelta(hours=5)},
        {"greenhouse": seeded_greenhouses[2], "cage": seeded_cages[4], "bed": seeded_beds[8], "cropCycle": seeded_crop_cycles[6], "temperature": 23.0, "humidity": 79.5, "light": 33000, "soilMoisture": 84.0, "ph": 6.0, "ec": 1.60, "co2": 575, "recordedAt": now - datetime.timedelta(hours=6)},
        {"greenhouse": seeded_greenhouses[1], "cage": seeded_cages[3], "bed": seeded_beds[6], "cropCycle": seeded_crop_cycles[5], "temperature": 25.8, "humidity": 71.0, "light": 41000, "soilMoisture": 65.5, "ph": 6.5, "ec": 2.10, "co2": 485, "recordedAt": now - datetime.timedelta(hours=7)},
    ]

    for sr_info in sensor_readings_data:
        sr = SensorReading.objects(greenhouse=sr_info["greenhouse"], recordedAt=sr_info["recordedAt"]).first()
        if not sr:
            sr = SensorReading(**sr_info)
            sr.save()
            print(f"   + Đã tạo điểm đo IoT: {sr_info['greenhouse'].name[:20]} | T={sr.temperature}°C, H={sr.humidity}%")

    # =========================================================================
    # 11. TẠO 10 CẢNH BÁO IOT & RỦI RO (ALERTS)
    # =========================================================================
    print("\n>> [11/14] Nạp dữ liệu Cảnh báo IoT & Rủi ro (10 cảnh báo)...")
    alerts_data = [
        {
            "title": "Nhiệt độ đỉnh trưa Nhà Kính 01 vượt ngưỡng 28°C",
            "message": "Nhiệt độ cảm biến tại Khu B đạt 28.5°C, tự động kích hoạt quạt hút thông gió và phun sương làm mát.",
            "type": AlertType.ENVIRONMENT.value,
            "metric": AlertMetric.TEMPERATURE.value,
            "severity": AlertSeverity.WARNING.value,
            "greenhouse": seeded_greenhouses[0],
            "cage": seeded_cages[1],
            "bed": seeded_beds[2],
            "cropCycle": seeded_crop_cycles[2],
            "status": AlertStatus.RESOLVED.value,
            "resolvedAt": now - datetime.timedelta(hours=1),
            "resolvedBy": "Hệ thống tự động (Automated Fan Cooling)",
        },
        {
            "title": "Độ ẩm đất Luống A-01 giảm nhanh dưới 60%",
            "message": "Độ ẩm giá thể xơ dừa giảm xuống 58%, kích hoạt van điện tưới nhỏ giọt khẩn cấp 15 phút.",
            "type": AlertType.IRRIGATION.value,
            "metric": AlertMetric.SOIL_MOISTURE.value,
            "severity": AlertSeverity.WARNING.value,
            "greenhouse": seeded_greenhouses[0],
            "cage": seeded_cages[0],
            "bed": seeded_beds[0],
            "cropCycle": seeded_crop_cycles[0],
            "status": AlertStatus.RESOLVED.value,
            "resolvedAt": now - datetime.timedelta(hours=3),
            "resolvedBy": "Lê Văn Hùng (KTV Dinh dưỡng)",
        },
        {
            "title": "Phát hiện dấu hiệu Mốc Sương trên quả cà chua luống A-01",
            "message": "Camera AI phát hiện 1 vùng tổn thương nghi nấm mốc sương (Phytophthora) trên vỏ quả, độ tin cậy 89%.",
            "type": AlertType.PEST.value,
            "severity": AlertSeverity.CRITICAL.value,
            "greenhouse": seeded_greenhouses[0],
            "cage": seeded_cages[0],
            "bed": seeded_beds[0],
            "cropCycle": seeded_crop_cycles[0],
            "status": AlertStatus.ACTIVE.value,
        },
        {
            "title": "Bơm hồi lưu máng NFT Nhà Kính 03 áp suất yếu",
            "message": "Cảm biến áp suất dòng chảy đường ống số 2 báo hiệu dòng chảy giảm 35%, nghi nghẹt lưới lọc.",
            "type": AlertType.EQUIPMENT.value,
            "severity": AlertSeverity.WARNING.value,
            "greenhouse": seeded_greenhouses[2],
            "cage": seeded_cages[4],
            "bed": seeded_beds[8],
            "cropCycle": seeded_crop_cycles[6],
            "status": AlertStatus.ACKNOWLEDGED.value,
        },
        {
            "title": "Dung dịch dinh dưỡng Dâu Tây vượt ngưỡng dẫn xuất",
            "message": "Dung dịch hồi lưu giàn treo có nồng độ muối khoáng tích tụ nhẹ, cần bổ sung nước sạch giải nồng độ.",
            "type": AlertType.ENVIRONMENT.value,
            "severity": AlertSeverity.WARNING.value,
            "greenhouse": seeded_greenhouses[1],
            "cage": seeded_cages[2],
            "bed": seeded_beds[4],
            "cropCycle": seeded_crop_cycles[3],
            "status": AlertStatus.ACTIVE.value,
        },
        {
            "title": "Độ ẩm không khí Nhà Kính 02 ban đêm cao (> 88%)",
            "message": "Ẩm độ cao kéo dài trên 4 tiếng làm tăng nguy cơ nấm xám Botrytis trên cuống hoa dâu tây.",
            "type": AlertType.ENVIRONMENT.value,
            "metric": AlertMetric.HUMIDITY.value,
            "severity": AlertSeverity.WARNING.value,
            "greenhouse": seeded_greenhouses[1],
            "cage": seeded_cages[2],
            "bed": seeded_beds[5],
            "cropCycle": seeded_crop_cycles[4],
            "status": AlertStatus.RESOLVED.value,
            "resolvedAt": now - datetime.timedelta(hours=8),
            "resolvedBy": "Tự động kích hoạt quạt đối lưu hút ẩm",
        },
        {
            "title": "Phát hiện vết bọ trĩ nhẹ trên lá Dâu tây luống C-02",
            "message": "Chẩn đoán hình ảnh nhận diện vết chích hút nhẹ trên búp đọt non, đề xuất phun tinh dầu Neem hữu cơ.",
            "type": AlertType.PEST.value,
            "severity": AlertSeverity.INFO.value,
            "greenhouse": seeded_greenhouses[1],
            "cage": seeded_cages[2],
            "bed": seeded_beds[5],
            "cropCycle": seeded_crop_cycles[4],
            "status": AlertStatus.ACTIVE.value,
        },
        {
            "title": "Cường độ ánh sáng Nhà Kính 01 thấp dưới ngưỡng quang hợp",
            "message": "Trời sương mù dày đặc làm cường độ ánh sáng giảm dưới 15.000 Lux, kích hoạt đèn LED quang sinh học bổ sung.",
            "type": AlertType.ENVIRONMENT.value,
            "metric": AlertMetric.LIGHT.value,
            "severity": AlertSeverity.INFO.value,
            "greenhouse": seeded_greenhouses[0],
            "cage": seeded_cages[0],
            "status": AlertStatus.RESOLVED.value,
            "resolvedAt": now - datetime.timedelta(hours=2),
            "resolvedBy": "Hoàng Anh Tuấn",
        },
        {
            "title": "Cảnh báo bảo trì giàn trồng Luống F-01 đến hạn",
            "message": "Giàn trồng đã phục vụ liên tục 2 vụ mùa, cần súc rửa hệ thống trước khi gieo vụ mới.",
            "type": AlertType.TASK.value,
            "severity": AlertSeverity.INFO.value,
            "greenhouse": seeded_greenhouses[2],
            "cage": seeded_cages[5],
            "bed": seeded_beds[9],
            "status": AlertStatus.ACKNOWLEDGED.value,
        },
        {
            "title": "Lô dưa leo baby thu hoạch đạt sản lượng mục tiêu tuần",
            "message": "Sản lượng thu hoạch cộng dồn đạt 750kg, vượt 15% so với kế hoạch tuần.",
            "type": AlertType.PRODUCTION.value,
            "severity": AlertSeverity.INFO.value,
            "greenhouse": seeded_greenhouses[0],
            "cage": seeded_cages[1],
            "cropCycle": seeded_crop_cycles[2],
            "status": AlertStatus.RESOLVED.value,
            "resolvedAt": now - datetime.timedelta(hours=4),
            "resolvedBy": "Đặng Ngọc Lan",
        },
    ]

    seeded_alerts = []
    for a_info in alerts_data:
        al = Alert.objects(title=a_info["title"], greenhouse=a_info.get("greenhouse")).first()
        if not al:
            al = Alert(**a_info)
            al.save()
            print(f"   + Đã tạo cảnh báo: {al.title} ({al.severity})")
        else:
            for k, val in a_info.items():
                setattr(al, k, val)
            al.save()
            print(f"   = Đã cập nhật cảnh báo: {al.title}")
        seeded_alerts.append(al)

    # =========================================================================
    # 12. TẠO 10 CA SÂU BỆNH HẠI & CHẨN ĐOÁN AI (PEST OBSERVATIONS)
    # =========================================================================
    print("\n>> [12/14] Nạp dữ liệu Nhật ký Sâu bệnh & Chẩn đoán AI (10 ca)...")
    pests_data = [
        {
            "pestType": "Bệnh Mốc Sương Quả Cà Chua (Late Blight Fruit Rot)",
            "severity": "high",
            "status": "critical",
            "is_healthy": False,
            "greenhouse": seeded_greenhouses[0],
            "cage": seeded_cages[0],
            "bed": seeded_beds[0],
            "cropCycle": seeded_crop_cycles[0],
            "symptoms": "Vỏ quả cà chua xuất hiện vết thối nâu nhạt óng nước loang rộng, mô thịt quả bị mềm nhũn do nấm Phytophthora infestans.",
            "image": "https://images.unsplash.com/photo-1592841200221-a6898f307baa?auto=format&fit=crop&w=600&q=80",
            "detections": [{"box_2d": [558, 393, 840, 728], "label_text": "Mốc sương 89%", "area_type": "Vết bệnh thối mốc sương trên quả", "confidence": 0.89}],
            "treatment": {
                "measure": "Cách ly quả bệnh, tiêu hủy xa khu trồng. Giảm ẩm độ nhà kính xuống dưới 75%, phun Nano Đồng hữu cơ.",
                "method": "biological",
                "appliedDate": now - datetime.timedelta(hours=6),
                "operator": "Phạm Thị Mai (Bác sĩ Cây trồng)",
                "result": "monitoring"
            }
        },
        {
            "pestType": "Sâu Đục Quả Cà Chua (Tomato Fruit Borer)",
            "severity": "medium",
            "status": "resolved",
            "is_healthy": False,
            "greenhouse": seeded_greenhouses[0],
            "cage": seeded_cages[0],
            "bed": seeded_beds[0],
            "cropCycle": seeded_crop_cycles[0],
            "symptoms": "Có lỗ đục tròn nhỏ gần cuống quả cà chua, có vết phân sâu đùn ra miệng lỗ.",
            "image": "https://images.unsplash.com/photo-1546470427-0d4db154ceb7?auto=format&fit=crop&w=600&q=80",
            "detections": [{"box_2d": [419, 535, 510, 675], "label_text": "Sâu đục quả 84%", "area_type": "Lỗ sâu đục trên quả", "confidence": 0.84}],
            "treatment": {
                "measure": "Bắt thủ công quả bị đục, thả ong ký sinh Trichogramma và phun chế phẩm vi khuẩn BT (Bacillus thuringiensis).",
                "method": "biological",
                "appliedDate": now - datetime.timedelta(days=3),
                "operator": "Phạm Thị Mai",
                "result": "resolved"
            }
        },
        {
            "pestType": "Bệnh Thối Đáy Quả Cà Chua (Blossom End Rot)",
            "severity": "medium",
            "status": "resolved",
            "is_healthy": False,
            "greenhouse": seeded_greenhouses[0],
            "cage": seeded_cages[0],
            "bed": seeded_beds[1],
            "cropCycle": seeded_crop_cycles[1],
            "symptoms": "Đáy quả cà chua xuất hiện vết thâm đen khô lõm sâu do rối loạn sinh lý thiếu hụt Canxi cục bộ.",
            "image": "https://images.unsplash.com/photo-1592841200221-a6898f307baa?auto=format&fit=crop&w=600&q=80",
            "detections": [{"box_2d": [600, 350, 820, 680], "label_text": "Thối đáy quả 85%", "area_type": "Vết bệnh trên quả", "confidence": 0.85}],
            "treatment": {
                "measure": "Bổ sung Canxi Chelate qua hệ thống tưới nhỏ giọt và điều hòa nhịp tưới không để giá thể bị khô hạn gián đoạn.",
                "method": "physical",
                "appliedDate": now - datetime.timedelta(days=5),
                "operator": "Lê Văn Hùng",
                "result": "resolved"
            }
        },
        {
            "pestType": "Bệnh Phấn Trắng Dưa Leo (Powdery Mildew)",
            "severity": "low",
            "status": "monitoring",
            "is_healthy": False,
            "greenhouse": seeded_greenhouses[0],
            "cage": seeded_cages[1],
            "bed": seeded_beds[2],
            "cropCycle": seeded_crop_cycles[2],
            "symptoms": "Mặt trên lá xuất hiện các đốm bột phấn màu trắng xám mịn rải rác.",
            "image": "https://images.unsplash.com/photo-1604977042946-1eecc30f269e?auto=format&fit=crop&w=600&q=80",
            "detections": [{"box_2d": [280, 210, 450, 390], "label_text": "Phấn trắng 82%", "area_type": "Vết phấn trắng trên lá", "confidence": 0.82}],
            "treatment": {
                "measure": "Phun dung dịch baking soda pha dầu khoáng sinh học nồng độ 0.5%, bật quạt đối lưu thông thoáng nhà màng.",
                "method": "biological",
                "appliedDate": now - datetime.timedelta(days=1),
                "operator": "Phạm Thị Mai",
                "result": "pending"
            }
        },
        {
            "pestType": "Bọ Trĩ Hút Nhựa Đọt Non Dâu Tây (Thrips)",
            "severity": "low",
            "status": "monitoring",
            "is_healthy": False,
            "greenhouse": seeded_greenhouses[1],
            "cage": seeded_cages[2],
            "bed": seeded_beds[5],
            "cropCycle": seeded_crop_cycles[4],
            "symptoms": "Mép lá non bị cong quăn queo, chóp lá thâm đồng, có bọ trĩ li ti bò ở mặt dưới lá.",
            "image": "https://images.unsplash.com/photo-1464965911861-746a04b4bca6?auto=format&fit=crop&w=600&q=80",
            "detections": [{"box_2d": [180, 250, 390, 480], "label_text": "Tổn thương bọ trĩ 80%", "area_type": "Lỗ thủng trên lá", "confidence": 0.80}],
            "treatment": {
                "measure": "Treo thêm bẫy dính màu xanh dương thu hút bọ trĩ trưởng thành, phun dịch tỏi ớt gừng tự nhiên.",
                "method": "biological",
                "appliedDate": now - datetime.timedelta(hours=12),
                "operator": "Phạm Thị Mai",
                "result": "pending"
            }
        },
        {
            "pestType": "Nhện Đỏ Hại Dâu Tây (Two-Spotted Spider Mite)",
            "severity": "low",
            "status": "resolved",
            "is_healthy": False,
            "greenhouse": seeded_greenhouses[1],
            "cage": seeded_cages[2],
            "bed": seeded_beds[4],
            "cropCycle": seeded_crop_cycles[3],
            "symptoms": "Mặt trên lá xuất hiện các chấm vàng lấm tấm, gân lá có tơ mỏng li ti.",
            "image": "https://images.unsplash.com/photo-1464965911861-746a04b4bca6?auto=format&fit=crop&w=600&q=80",
            "treatment": {
                "measure": "Tăng ẩm độ không khí bằng phun sương mù mịn, thả nhện bắt mồi Phytoseiidae thiên địch.",
                "method": "biological",
                "appliedDate": now - datetime.timedelta(days=7),
                "operator": "Phạm Thị Mai",
                "result": "resolved"
            }
        },
        {
            "pestType": "Bệnh Đốm Vòng Cà Chua (Early Blight)",
            "severity": "medium",
            "status": "resolved",
            "is_healthy": False,
            "greenhouse": seeded_greenhouses[0],
            "cage": seeded_cages[0],
            "bed": seeded_beds[1],
            "cropCycle": seeded_crop_cycles[1],
            "symptoms": "Lá già phía gốc xuất hiện đốm nâu có các vòng đồng tâm màu nâu sẫm (Alternaria solani).",
            "image": "https://images.unsplash.com/photo-1546470427-0d4db154ceb7?auto=format&fit=crop&w=600&q=80",
            "treatment": {
                "measure": "Vặt bỏ lá già sát gốc đem tiêu hủy, phun nấm đối kháng Chaetomium và Trichoderma.",
                "method": "biological",
                "appliedDate": now - datetime.timedelta(days=10),
                "operator": "Lê Văn Hùng",
                "result": "resolved"
            }
        },
        {
            "pestType": "Bệnh Thán Thư Quả Ớt Chuông (Anthracnose)",
            "severity": "medium",
            "status": "resolved",
            "is_healthy": False,
            "greenhouse": seeded_greenhouses[1],
            "cage": seeded_cages[3],
            "bed": seeded_beds[6],
            "cropCycle": seeded_crop_cycles[5],
            "symptoms": "Vết bệnh hình tròn trũng lõm trên vỏ quả ớt, xung quanh có quầng sẫm màu chứa chấm đen.",
            "image": "https://images.unsplash.com/photo-1563565375-f3fdfdbefa83?auto=format&fit=crop&w=600&q=80",
            "treatment": {
                "measure": "Hái bỏ quả chớm bệnh, không tưới nước lên tán quả vào buổi chiều tối.",
                "method": "physical",
                "appliedDate": now - datetime.timedelta(days=8),
                "operator": "Phạm Thị Mai",
                "result": "resolved"
            }
        },
        {
            "pestType": "Bệnh Khảm Lá Virus Cà Chua (ToMV)",
            "severity": "high",
            "status": "resolved",
            "is_healthy": False,
            "greenhouse": seeded_greenhouses[0],
            "cage": seeded_cages[0],
            "bed": seeded_beds[0],
            "cropCycle": seeded_crop_cycles[0],
            "symptoms": "Lá bị loang lổ xanh đậm xanh nhạt, phiến lá hơi nhăn nhúm dị dạng.",
            "image": "https://images.unsplash.com/photo-1592841200221-a6898f307baa?auto=format&fit=crop&w=600&q=80",
            "treatment": {
                "measure": "Nhổ bỏ cây nhiễm virus, khử trùng tay kéo cắt tỉa bằng cồn 70 độ, diệt rệp muỗi truyền bệnh.",
                "method": "physical",
                "appliedDate": now - datetime.timedelta(days=14),
                "operator": "Phạm Thị Mai",
                "result": "resolved"
            }
        },
        {
            "pestType": "Kiểm tra Cây Khỏe Mạnh Đạt Chuẩn VietGAP",
            "severity": "low",
            "status": "resolved",
            "is_healthy": True,
            "greenhouse": seeded_greenhouses[2],
            "cage": seeded_cages[4],
            "bed": seeded_beds[8],
            "cropCycle": seeded_crop_cycles[6],
            "symptoms": "Toàn bộ giàn xà lách Romaine sinh trưởng hoàn hảo, rễ trắng muốt, không có dấu vết sâu bệnh hại.",
            "image": "https://images.unsplash.com/photo-1622383563227-04401ab4e5ea?auto=format&fit=crop&w=600&q=80",
            "treatment": {
                "measure": "Duy trì chế độ dinh dưỡng thủy canh và vi khí hậu tối ưu.",
                "method": "biological",
                "appliedDate": now - datetime.timedelta(hours=2),
                "operator": "Lê Văn Hùng",
                "result": "resolved"
            }
        },
    ]

    seeded_pests = []
    for p_info in pests_data:
        po = PestObservation.objects(pestType=p_info["pestType"], cropCycle=p_info.get("cropCycle")).first()
        if not po:
            po = PestObservation(**p_info)
            po.save()
            print(f"   + Đã tạo ca dịch bệnh AI: {po.pestType} ({po.status})")
        else:
            for k, val in p_info.items():
                setattr(po, k, val)
            po.save()
            print(f"   = Đã cập nhật ca dịch bệnh AI: {po.pestType}")
        seeded_pests.append(po)

    # =========================================================================
    # 13. TẠO 10 SẢN PHẨM & KHO NÔNG SẢN THƯƠNG MẠI (PRODUCTS)
    # =========================================================================
    print("\n>> [13/14] Nạp dữ liệu Sản phẩm & Kho Nông sản (10 sản phẩm)...")
    products_data = [
        {
            "name": "Cà chua Cherry đỏ hữu cơ Đà Lạt",
            "sku": "SKU-TOM-CHERRY-01",
            "batchCode": "LOT-2026-TOM01",
            "type": "Cà chua",
            "crops": seeded_vegetables[0],
            "category": seeded_categories[0],
            "greenhouse": seeded_greenhouses[0],
            "cropCycle": seeded_crop_cycles[0],
            "seedBatch": seeded_seed_batches[0],
            "beds": [seeded_beds[0]],
            "grade": "A",
            "price": 45000.0,
            "originalPrice": 55000.0,
            "unit": ProductUnit.KG.value,
            "totalQuantity": 450.0,
            "soldQuantity": 180.0,
            "lossQuantity": 5.0,
            "minStockThreshold": 30.0,
            "status": ProductStatus.PACKAGED.value,
            "qualityStatus": ProductQuality.GOOD.value,
            "harvestDate": now - datetime.timedelta(days=2),
            "packagingDate": now - datetime.timedelta(days=1),
            "expiryDate": now + datetime.timedelta(days=12),
            "image": "https://images.unsplash.com/photo-1592841200221-a6898f307baa?auto=format&fit=crop&w=600&q=80",
            "description": "Cà chua cherry đỏ mọng, vị ngọt thanh giòn tan, giàu vitamin A và C, đạt chứng nhận VietGAP.",
            "storageGuide": "Bảo quản ngăn mát tủ lạnh 8-12°C được 10-14 ngày.",
            "isAvailableForSale": True,
            "featured": True,
            "blockchain": {
                "dataHash": "0x4a7b9c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b",
                "txHash": "0x789abc456def123789abc456def123789abc456def123789abc456def12345",
                "txStatus": "COMMITTED",
                "network": "Sepolia Testnet",
                "blockNumber": 5849201,
                "recordedAt": now.isoformat(),
                "isVerified": True
            }
        },
        {
            "name": "Cà chua Beef Hà Lan đóng khay",
            "sku": "SKU-TOM-BEEF-02",
            "batchCode": "LOT-2026-TOM02",
            "type": "Cà chua",
            "crops": seeded_vegetables[1],
            "category": seeded_categories[6],
            "greenhouse": seeded_greenhouses[0],
            "cropCycle": seeded_crop_cycles[1],
            "seedBatch": seeded_seed_batches[1],
            "beds": [seeded_beds[1]],
            "grade": "A",
            "price": 38000.0,
            "originalPrice": 45000.0,
            "unit": ProductUnit.KG.value,
            "totalQuantity": 350.0,
            "soldQuantity": 120.0,
            "lossQuantity": 4.0,
            "minStockThreshold": 25.0,
            "status": ProductStatus.PACKAGED.value,
            "qualityStatus": ProductQuality.GOOD.value,
            "harvestDate": now - datetime.timedelta(days=1),
            "packagingDate": now,
            "expiryDate": now + datetime.timedelta(days=10),
            "image": "https://images.unsplash.com/photo-1546470427-0d4db154ceb7?auto=format&fit=crop&w=600&q=80",
            "description": "Quả to đều, thịt dày đặc ruột, chuyên dùng cho các nhà hàng làm món nướng và sốt cà chua.",
            "isAvailableForSale": True,
            "featured": True,
        },
        {
            "name": "Dưa leo Baby Nhật giòn ngọt không hạt",
            "sku": "SKU-CUC-BABY-03",
            "batchCode": "LOT-2026-CUC01",
            "type": "Dưa leo",
            "crops": seeded_vegetables[2],
            "category": seeded_categories[7],
            "greenhouse": seeded_greenhouses[0],
            "cropCycle": seeded_crop_cycles[2],
            "seedBatch": seeded_seed_batches[2],
            "beds": [seeded_beds[2]],
            "grade": "A",
            "price": 32000.0,
            "originalPrice": 40000.0,
            "unit": ProductUnit.KG.value,
            "totalQuantity": 600.0,
            "soldQuantity": 350.0,
            "lossQuantity": 8.0,
            "minStockThreshold": 50.0,
            "status": ProductStatus.DELIVERED.value,
            "qualityStatus": ProductQuality.GOOD.value,
            "harvestDate": now - datetime.timedelta(days=1),
            "packagingDate": now - datetime.timedelta(days=1),
            "expiryDate": now + datetime.timedelta(days=7),
            "image": "https://images.unsplash.com/photo-1604977042946-1eecc30f269e?auto=format&fit=crop&w=600&q=80",
            "description": "Dưa hái buổi sáng tươi giòn, vỏ mỏng không gai, ăn trực tiếp không cần gọt vỏ.",
            "isAvailableForSale": True,
            "featured": True,
        },
        {
            "name": "Dâu tây Hana Nhật Bản hộp cao cấp 500g",
            "sku": "SKU-STRAW-HANA-04",
            "batchCode": "LOT-2026-STR01",
            "type": "Dâu tây",
            "crops": seeded_vegetables[3],
            "category": seeded_categories[1],
            "greenhouse": seeded_greenhouses[1],
            "cropCycle": seeded_crop_cycles[3],
            "seedBatch": seeded_seed_batches[3],
            "beds": [seeded_beds[4]],
            "grade": "A",
            "price": 180000.0,
            "originalPrice": 220000.0,
            "unit": ProductUnit.CARTON.value,
            "totalQuantity": 200.0,
            "soldQuantity": 140.0,
            "lossQuantity": 3.0,
            "minStockThreshold": 20.0,
            "status": ProductStatus.PACKAGED.value,
            "qualityStatus": ProductQuality.GOOD.value,
            "harvestDate": now - datetime.timedelta(days=1),
            "packagingDate": now,
            "expiryDate": now + datetime.timedelta(days=5),
            "image": "https://images.unsplash.com/photo-1464965911861-746a04b4bca6?auto=format&fit=crop&w=600&q=80",
            "description": "Dâu tây Hana trồng giàn treo A-frame công nghệ cao, quả ngọt ngào thơm nức.",
            "isAvailableForSale": True,
            "featured": True,
            "blockchain": {
                "dataHash": "0x3b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c",
                "txHash": "0x123456789abcdef123456789abcdef123456789abcdef123456789abcdef12",
                "txStatus": "COMMITTED",
                "network": "Sepolia Testnet",
                "blockNumber": 5849310,
                "recordedAt": now.isoformat(),
                "isVerified": True
            }
        },
        {
            "name": "Ớt chuông Sweet Pepper Đà Lạt ba màu",
            "sku": "SKU-PEP-BELL-05",
            "batchCode": "LOT-2026-PEP01",
            "type": "Ớt chuông",
            "crops": seeded_vegetables[4],
            "category": seeded_categories[8],
            "greenhouse": seeded_greenhouses[1],
            "cropCycle": seeded_crop_cycles[5],
            "seedBatch": seeded_seed_batches[4],
            "beds": [seeded_beds[6]],
            "grade": "A",
            "price": 55000.0,
            "originalPrice": 65000.0,
            "unit": ProductUnit.KG.value,
            "totalQuantity": 300.0,
            "soldQuantity": 110.0,
            "lossQuantity": 2.0,
            "minStockThreshold": 20.0,
            "status": ProductStatus.PACKAGED.value,
            "qualityStatus": ProductQuality.GOOD.value,
            "harvestDate": now - datetime.timedelta(days=2),
            "packagingDate": now - datetime.timedelta(days=1),
            "expiryDate": now + datetime.timedelta(days=14),
            "image": "https://images.unsplash.com/photo-1563565375-f3fdfdbefa83?auto=format&fit=crop&w=600&q=80",
            "description": "Ớt chuông đỏ vàng xanh, vị giòn ngọt thanh mát không cay, giàu vitamin C chống oxy hóa.",
            "isAvailableForSale": True,
        },
        {
            "name": "Xà lách Romaine thủy canh hữu cơ",
            "sku": "SKU-LET-ROM-06",
            "batchCode": "LOT-2026-ROM01",
            "type": "Xà lách",
            "crops": seeded_vegetables[5],
            "category": seeded_categories[2],
            "greenhouse": seeded_greenhouses[2],
            "cropCycle": seeded_crop_cycles[6],
            "seedBatch": seeded_seed_batches[5],
            "beds": [seeded_beds[8]],
            "grade": "A",
            "price": 40000.0,
            "originalPrice": 48000.0,
            "unit": ProductUnit.KG.value,
            "totalQuantity": 250.0,
            "soldQuantity": 160.0,
            "lossQuantity": 3.0,
            "minStockThreshold": 15.0,
            "status": ProductStatus.PACKAGED.value,
            "qualityStatus": ProductQuality.GOOD.value,
            "harvestDate": now - datetime.timedelta(days=1),
            "packagingDate": now,
            "expiryDate": now + datetime.timedelta(days=6),
            "image": "https://images.unsplash.com/photo-1622383563227-04401ab4e5ea?auto=format&fit=crop&w=600&q=80",
            "description": "Xà lách Romaine giòn ngọt, tán lá xoăn búp dài, dùng cho món salad trộn chuẩn vị Âu.",
            "isAvailableForSale": True,
            "featured": True,
        },
        {
            "name": "Xà lách Mỡ Butterhead búp bơ mềm",
            "sku": "SKU-LET-BUT-07",
            "batchCode": "LOT-2026-BUT01",
            "type": "Xà lách",
            "crops": seeded_vegetables[6],
            "category": seeded_categories[2],
            "greenhouse": seeded_greenhouses[2],
            "cropCycle": seeded_crop_cycles[6],
            "seedBatch": seeded_seed_batches[6],
            "beds": [seeded_beds[8]],
            "grade": "A",
            "price": 42000.0,
            "originalPrice": 50000.0,
            "unit": ProductUnit.KG.value,
            "totalQuantity": 180.0,
            "soldQuantity": 90.0,
            "lossQuantity": 2.0,
            "minStockThreshold": 15.0,
            "status": ProductStatus.PROCESSING.value,
            "qualityStatus": ProductQuality.GOOD.value,
            "harvestDate": now,
            "packagingDate": now,
            "expiryDate": now + datetime.timedelta(days=5),
            "image": "https://images.unsplash.com/photo-1556801712-76c8eb07bbc9?auto=format&fit=crop&w=600&q=80",
            "description": "Lá mềm mướt béo ngậy như bơ, cuộn thành từng búp xinh xắn, an toàn 100% không dư lượng hóa chất.",
            "isAvailableForSale": True,
        },
        {
            "name": "Cải xoăn Kale xoăn siêu dinh dưỡng",
            "sku": "SKU-KALE-CURL-08",
            "batchCode": "LOT-2026-KAL01",
            "type": "Cải Kale",
            "crops": seeded_vegetables[7],
            "category": seeded_categories[4],
            "greenhouse": seeded_greenhouses[2],
            "cropCycle": seeded_crop_cycles[9],
            "seedBatch": seeded_seed_batches[7],
            "beds": [seeded_beds[9]],
            "grade": "A",
            "price": 65000.0,
            "originalPrice": 75000.0,
            "unit": ProductUnit.KG.value,
            "totalQuantity": 150.0,
            "soldQuantity": 110.0,
            "lossQuantity": 1.0,
            "minStockThreshold": 10.0,
            "status": ProductStatus.SHIPPED.value,
            "qualityStatus": ProductQuality.GOOD.value,
            "harvestDate": now - datetime.timedelta(days=3),
            "packagingDate": now - datetime.timedelta(days=2),
            "expiryDate": now + datetime.timedelta(days=8),
            "image": "https://images.unsplash.com/photo-1524179091875-bf99a9a6af57?auto=format&fit=crop&w=600&q=80",
            "description": "Rau cải kale xoăn giàu chất chống oxy hóa, thích hợp làm nước ép detox và salad giữ dáng.",
            "isAvailableForSale": True,
        },
        {
            "name": "Cà rốt Baby Đà Lạt loại 1",
            "sku": "SKU-CAR-BABY-09",
            "batchCode": "LOT-2026-CAR01",
            "type": "Cà rốt",
            "crops": seeded_vegetables[8],
            "category": seeded_categories[3],
            "greenhouse": seeded_greenhouses[1],
            "cropCycle": seeded_crop_cycles[8],
            "seedBatch": seeded_seed_batches[8],
            "beds": [seeded_beds[7]],
            "grade": "A",
            "price": 48000.0,
            "originalPrice": 58000.0,
            "unit": ProductUnit.KG.value,
            "totalQuantity": 500.0,
            "soldQuantity": 380.0,
            "lossQuantity": 6.0,
            "minStockThreshold": 40.0,
            "status": ProductStatus.DELIVERED.value,
            "qualityStatus": ProductQuality.GOOD.value,
            "harvestDate": now - datetime.timedelta(days=5),
            "packagingDate": now - datetime.timedelta(days=4),
            "expiryDate": now + datetime.timedelta(days=15),
            "image": "https://images.unsplash.com/photo-1598170845058-32b9d6a5da37?auto=format&fit=crop&w=600&q=80",
            "description": "Củ cà rốt tí hon giòn ngọt, vỏ nhẵn bóng không xơ, luộc hấp hoặc xào bơ tỏi thơm ngon.",
            "isAvailableForSale": True,
        },
        {
            "name": "Khoai tây ruột vàng Solara Đà Lạt",
            "sku": "SKU-POT-SOL-10",
            "batchCode": "LOT-2026-POT01",
            "type": "Khoai tây",
            "crops": seeded_vegetables[9],
            "category": seeded_categories[3],
            "greenhouse": seeded_greenhouses[1],
            "cropCycle": seeded_crop_cycles[8],
            "seedBatch": seeded_seed_batches[9],
            "beds": [seeded_beds[7]],
            "grade": "A",
            "price": 35000.0,
            "originalPrice": 42000.0,
            "unit": ProductUnit.KG.value,
            "totalQuantity": 800.0,
            "soldQuantity": 420.0,
            "lossQuantity": 10.0,
            "minStockThreshold": 50.0,
            "status": ProductStatus.PACKAGED.value,
            "qualityStatus": ProductQuality.GOOD.value,
            "harvestDate": now - datetime.timedelta(days=6),
            "packagingDate": now - datetime.timedelta(days=5),
            "expiryDate": now + datetime.timedelta(days=30),
            "image": "https://images.unsplash.com/photo-1518977676601-b53f82aba655?auto=format&fit=crop&w=600&q=80",
            "description": "Khoai tây giống Đức ruột vàng dẻo bùi, chiên giòn hay hầm súp đều dậy mùi thơm tự nhiên.",
            "isAvailableForSale": True,
        },
    ]

    seeded_products = []
    for p_info in products_data:
        prod = Product.objects(sku=p_info["sku"]).first()
        if not prod:
            prod = Product(**p_info)
            prod.save()
            print(f"   + Đã tạo sản phẩm: {prod.name} ({prod.sku})")
        else:
            for k, val in p_info.items():
                setattr(prod, k, val)
            prod.save()
            print(f"   = Đã cập nhật sản phẩm: {prod.name} ({prod.sku})")
        seeded_products.append(prod)

    # =========================================================================
    # 14. TẠO 10 ĐƠN HÀNG THƯƠNG MẠI ĐIỆN TỬ (ORDERS)
    # =========================================================================
    print("\n>> [14/14] Nạp dữ liệu Đơn hàng Nông sản Khách hàng (10 đơn hàng)...")
    orders_data = [
        {
            "orderCode": "ORD-2026-001",
            "user": seeded_users["customer.an@gmail.com"],
            "customerName": "Vũ Thái An (Siêu thị Xanh)",
            "customerPhone": "0912000008",
            "customerEmail": "customer.an@gmail.com",
            "shippingAddress": "128 Hai Bà Trưng, Phường Bến Nghé, Quận 1, TP. Hồ Chí Minh",
            "note": "Giao xe tải lạnh trước 07:00 sáng tại cửa kho siêu thị",
            "status": "completed",
            "paymentMethod": "banking",
            "totalAmount": 2850000.0,
            "items": [
                {"productId": str(seeded_products[0].id), "name": seeded_products[0].name, "price": 45000.0, "quantity": 30.0, "unit": "kg", "subtotal": 1350000.0},
                {"productId": str(seeded_products[2].id), "name": seeded_products[2].name, "price": 32000.0, "quantity": 30.0, "unit": "kg", "subtotal": 960000.0},
                {"productId": str(seeded_products[5].id), "name": seeded_products[5].name, "price": 40000.0, "quantity": 13.5, "unit": "kg", "subtotal": 540000.0},
            ]
        },
        {
            "orderCode": "ORD-2026-002",
            "user": seeded_users["customer.binh@gmail.com"],
            "customerName": "Nguyễn Thanh Bình (Bếp ăn Hữu Cơ)",
            "customerPhone": "0912000009",
            "customerEmail": "customer.binh@gmail.com",
            "shippingAddress": "45 Nguyễn Thông, Phường Võ Thị Sáu, Quận 3, TP. Hồ Chí Minh",
            "note": "Rau xà lách cần bọc giấy báo giữ ẩm cẩn thận",
            "status": "shipping",
            "paymentMethod": "banking",
            "totalAmount": 1420000.0,
            "items": [
                {"productId": str(seeded_products[5].id), "name": seeded_products[5].name, "price": 40000.0, "quantity": 15.0, "unit": "kg", "subtotal": 600000.0},
                {"productId": str(seeded_products[6].id), "name": seeded_products[6].name, "price": 42000.0, "quantity": 10.0, "unit": "kg", "subtotal": 420000.0},
                {"productId": str(seeded_products[7].id), "name": seeded_products[7].name, "price": 65000.0, "quantity": 6.0, "unit": "kg", "subtotal": 390000.0},
            ]
        },
        {
            "orderCode": "ORD-2026-003",
            "user": seeded_users["customer.chi@gmail.com"],
            "customerName": "Lê Kim Chi",
            "customerPhone": "0912000010",
            "customerEmail": "customer.chi@gmail.com",
            "shippingAddress": "Tòa Landmark 81, Phường 22, Quận Bình Thạnh, TP. Hồ Chí Minh",
            "note": "Gọi trước khi giao 15 phút, gửi lễ tân",
            "status": "confirmed",
            "paymentMethod": "momo",
            "totalAmount": 540000.0,
            "items": [
                {"productId": str(seeded_products[3].id), "name": seeded_products[3].name, "price": 180000.0, "quantity": 2.0, "unit": "hộp", "subtotal": 360000.0},
                {"productId": str(seeded_products[0].id), "name": seeded_products[0].name, "price": 45000.0, "quantity": 2.0, "unit": "kg", "subtotal": 90000.0},
                {"productId": str(seeded_products[2].id), "name": seeded_products[2].name, "price": 32000.0, "quantity": 2.8, "unit": "kg", "subtotal": 90000.0},
            ]
        },
        {
            "orderCode": "ORD-2026-004",
            "user": seeded_users["customer.an@gmail.com"],
            "customerName": "Vũ Thái An",
            "customerPhone": "0912000008",
            "customerEmail": "customer.an@gmail.com",
            "shippingAddress": "128 Hai Bà Trưng, Phường Bến Nghé, Quận 1, TP. Hồ Chí Minh",
            "note": "Đơn hàng cà chua Beef và ớt chuông đợt 2",
            "status": "pending",
            "paymentMethod": "banking",
            "totalAmount": 1860000.0,
            "items": [
                {"productId": str(seeded_products[1].id), "name": seeded_products[1].name, "price": 38000.0, "quantity": 25.0, "unit": "kg", "subtotal": 950000.0},
                {"productId": str(seeded_products[4].id), "name": seeded_products[4].name, "price": 55000.0, "quantity": 16.5, "unit": "kg", "subtotal": 910000.0},
            ]
        },
        {
            "orderCode": "ORD-2026-005",
            "user": seeded_users["customer.binh@gmail.com"],
            "customerName": "Nguyễn Thanh Bình",
            "customerPhone": "0912000009",
            "customerEmail": "customer.binh@gmail.com",
            "shippingAddress": "45 Nguyễn Thông, Phường Võ Thị Sáu, Quận 3, TP. Hồ Chí Minh",
            "note": "Khoai tây và cà rốt giao trước thứ 6",
            "status": "completed",
            "paymentMethod": "banking",
            "totalAmount": 1690000.0,
            "items": [
                {"productId": str(seeded_products[8].id), "name": seeded_products[8].name, "price": 48000.0, "quantity": 20.0, "unit": "kg", "subtotal": 960000.0},
                {"productId": str(seeded_products[9].id), "name": seeded_products[9].name, "price": 35000.0, "quantity": 20.8, "unit": "kg", "subtotal": 730000.0},
            ]
        },
        {
            "orderCode": "ORD-2026-006",
            "user": seeded_users["customer.chi@gmail.com"],
            "customerName": "Lê Kim Chi",
            "customerPhone": "0912000010",
            "customerEmail": "customer.chi@gmail.com",
            "shippingAddress": "Tòa Landmark 81, Phường 22, Quận Bình Thạnh, TP. Hồ Chí Minh",
            "note": "Combo rau xanh ăn kiêng",
            "status": "completed",
            "paymentMethod": "cod",
            "totalAmount": 345000.0,
            "items": [
                {"productId": str(seeded_products[5].id), "name": seeded_products[5].name, "price": 40000.0, "quantity": 3.0, "unit": "kg", "subtotal": 120000.0},
                {"productId": str(seeded_products[7].id), "name": seeded_products[7].name, "price": 65000.0, "quantity": 2.0, "unit": "kg", "subtotal": 130000.0},
                {"productId": str(seeded_products[2].id), "name": seeded_products[2].name, "price": 32000.0, "quantity": 3.0, "unit": "kg", "subtotal": 95000.0},
            ]
        },
        {
            "orderCode": "ORD-2026-007",
            "user": seeded_users["customer.an@gmail.com"],
            "customerName": "Vũ Thái An",
            "customerPhone": "0912000008",
            "customerEmail": "customer.an@gmail.com",
            "shippingAddress": "128 Hai Bà Trưng, Phường Bến Nghé, Quận 1, TP. Hồ Chí Minh",
            "note": "Dâu tây hộp làm quà tặng đối tác",
            "status": "completed",
            "paymentMethod": "banking",
            "totalAmount": 1800000.0,
            "items": [
                {"productId": str(seeded_products[3].id), "name": seeded_products[3].name, "price": 180000.0, "quantity": 10.0, "unit": "hộp", "subtotal": 1800000.0},
            ]
        },
        {
            "orderCode": "ORD-2026-008",
            "user": seeded_users["customer.chi@gmail.com"],
            "customerName": "Lê Kim Chi",
            "customerPhone": "0912000010",
            "customerEmail": "customer.chi@gmail.com",
            "shippingAddress": "Tòa Landmark 81, Phường 22, Quận Bình Thạnh, TP. Hồ Chí Minh",
            "note": "Khách đặt nhầm số lượng, đã yêu cầu hủy",
            "status": "cancelled",
            "paymentMethod": "cod",
            "totalAmount": 420000.0,
            "items": [
                {"productId": str(seeded_products[4].id), "name": seeded_products[4].name, "price": 55000.0, "quantity": 4.0, "unit": "kg", "subtotal": 220000.0},
                {"productId": str(seeded_products[0].id), "name": seeded_products[0].name, "price": 45000.0, "quantity": 4.4, "unit": "kg", "subtotal": 200000.0},
            ]
        },
        {
            "orderCode": "ORD-2026-009",
            "user": seeded_users["customer.binh@gmail.com"],
            "customerName": "Nguyễn Thanh Bình",
            "customerPhone": "0912000009",
            "customerEmail": "customer.binh@gmail.com",
            "shippingAddress": "45 Nguyễn Thông, Phường Võ Thị Sáu, Quận 3, TP. Hồ Chí Minh",
            "note": "Đơn hàng định kỳ thứ Hai tuần tới",
            "status": "confirmed",
            "paymentMethod": "banking",
            "totalAmount": 2150000.0,
            "items": [
                {"productId": str(seeded_products[0].id), "name": seeded_products[0].name, "price": 45000.0, "quantity": 20.0, "unit": "kg", "subtotal": 900000.0},
                {"productId": str(seeded_products[2].id), "name": seeded_products[2].name, "price": 32000.0, "quantity": 25.0, "unit": "kg", "subtotal": 800000.0},
                {"productId": str(seeded_products[5].id), "name": seeded_products[5].name, "price": 40000.0, "quantity": 11.2, "unit": "kg", "subtotal": 450000.0},
            ]
        },
        {
            "orderCode": "ORD-2026-010",
            "user": seeded_users["customer.chi@gmail.com"],
            "customerName": "Lê Kim Chi",
            "customerPhone": "0912000010",
            "customerEmail": "customer.chi@gmail.com",
            "shippingAddress": "Tòa Landmark 81, Phường 22, Quận Bình Thạnh, TP. Hồ Chí Minh",
            "note": "Giao giờ hành chính",
            "status": "pending",
            "paymentMethod": "momo",
            "totalAmount": 475000.0,
            "items": [
                {"productId": str(seeded_products[3].id), "name": seeded_products[3].name, "price": 180000.0, "quantity": 1.0, "unit": "hộp", "subtotal": 180000.0},
                {"productId": str(seeded_products[0].id), "name": seeded_products[0].name, "price": 45000.0, "quantity": 3.0, "unit": "kg", "subtotal": 135000.0},
                {"productId": str(seeded_products[4].id), "name": seeded_products[4].name, "price": 55000.0, "quantity": 2.9, "unit": "kg", "subtotal": 160000.0},
            ]
        },
    ]

    seeded_orders = []
    for o_info in orders_data:
        ord_obj = Order.objects(orderCode=o_info["orderCode"]).first()
        if not ord_obj:
            ord_obj = Order(**o_info)
            ord_obj.save()
            print(f"   + Đã tạo đơn hàng: {ord_obj.orderCode} ({ord_obj.status}) - {ord_obj.totalAmount:,.0f} VNĐ")
        else:
            for k, val in o_info.items():
                setattr(ord_obj, k, val)
            ord_obj.save()
            print(f"   = Đã cập nhật đơn hàng: {ord_obj.orderCode}")
        seeded_orders.append(ord_obj)

    # =========================================================================
    # 15. TẠO 10 THÔNG BÁO HỆ THỐNG (NOTIFICATIONS)
    # =========================================================================
    print("\n>> Nạp bổ sung Thông báo Hệ thống (10 thông báo)...")
    notifications_data = [
        {"title": "Cảnh báo Nhiệt độ vượt ngưỡng", "message": "Nhiệt độ tại Nhà Kính 01 (Khu B) đạt 28.5°C, đã kích hoạt hệ thống làm mát tự động.", "type": NotificationType.SENSOR_ALERT.value, "severity": NotificationSeverity.WARNING.value, "userId": seeded_users["manager.dalat@greenhouse.com"], "greenhouseId": seeded_greenhouses[0], "isRead": False},
        {"title": "Phát hiện vết bệnh qua camera AI", "message": "Camera giám sát phát hiện triệu chứng Mốc Sương trên quả cà chua tại Luống A-01.", "type": NotificationType.PEST.value, "severity": NotificationSeverity.DANGER.value, "userId": seeded_users["staff.mai@greenhouse.com"], "greenhouseId": seeded_greenhouses[0], "isRead": False},
        {"title": "Nhắc lịch châm phân dinh dưỡng", "message": "Đến giờ châm dung dịch dinh dưỡng A+B cho Cà chua cherry luống A-01 ca sáng.", "type": NotificationType.CARE.value, "severity": NotificationSeverity.INFO.value, "userId": seeded_users["staff.hung@greenhouse.com"], "isRead": True},
        {"title": "Đơn hàng mới từ Siêu thị Xanh", "message": "Đơn hàng ORD-2026-001 (2.850.000 VNĐ) đã được thanh toán qua chuyển khoản ngân hàng.", "type": NotificationType.SYSTEM.value, "severity": NotificationSeverity.SUCCESS.value, "userId": seeded_users["manager.dalat@greenhouse.com"], "isRead": True},
        {"title": "Thu hoạch dưa leo baby hoàn tất", "message": "Kỹ thuật viên Đặng Ngọc Lan đã ghi nhận thu hoạch 75kg dưa leo baby sáng nay.", "type": NotificationType.CROP_CYCLE.value, "severity": NotificationSeverity.INFO.value, "userId": seeded_users["manager.dalat@greenhouse.com"], "isRead": False},
        {"title": "Đơn hàng ORD-2026-002 đang vận chuyển", "message": "Tài xế xe lạnh đang vận chuyển đơn rau hữu cơ đến Bếp ăn Hữu Cơ Quận 3.", "type": NotificationType.SYSTEM.value, "severity": NotificationSeverity.INFO.value, "userId": seeded_users["customer.binh@gmail.com"], "isRead": False},
        {"title": "Lô sản phẩm Dâu Tây đã ghi nhận Blockchain", "message": "Lô LOT-2026-STR01 đã được xác thực trên mạng Sepolia Testnet tại Block #5849310.", "type": NotificationType.SYSTEM.value, "severity": NotificationSeverity.SUCCESS.value, "userId": seeded_users["admin@greenhouse.com"], "isRead": True},
        {"title": "Cảnh báo áp suất bơm tuần hoàn NFT", "message": "Áp suất dòng chảy bơm Nhà Kính 03 bị sụt giảm, kỹ thuật viên cần kiểm tra rọ lọc rác.", "type": NotificationType.SENSOR_ALERT.value, "severity": NotificationSeverity.WARNING.value, "userId": seeded_users["staff.tuan@greenhouse.com"], "greenhouseId": seeded_greenhouses[2], "isRead": False},
        {"title": "Bảo dưỡng định kỳ máng giàn F-01", "message": "Khu F đang bảo trì định kỳ 6 tháng, tạm ngưng cấp dinh dưỡng máng trồng.", "type": NotificationType.SYSTEM.value, "severity": NotificationSeverity.INFO.value, "userId": seeded_users["manager.lamdong@greenhouse.com"], "greenhouseId": seeded_greenhouses[2], "isRead": True},
        {"title": "Xác nhận đặt hàng thành công", "message": "Cảm ơn quý khách Lê Kim Chi đã đặt mua Dâu tây Hana hộp cao cấp (ORD-2026-003).", "type": NotificationType.SYSTEM.value, "severity": NotificationSeverity.SUCCESS.value, "userId": seeded_users["customer.chi@gmail.com"], "isRead": True},
    ]

    for notif_info in notifications_data:
        notif = Notification.objects(title=notif_info["title"], userId=notif_info["userId"]).first()
        if not notif:
            notif = Notification(**notif_info)
            notif.save()
            print(f"   + Đã tạo thông báo: {notif.title}")

    # =========================================================================
    # 16. TẠO 10 PHIÊN HỘI THOẠI TRỢ LÝ AI (CHAT SESSIONS)
    # =========================================================================
    print("\n>> Nạp bổ sung Phiên hội thoại Trợ lý Cây trồng AI (10 phiên)...")
    chat_sessions_data = [
        {
            "sessionId": "SESSION-AI-001",
            "user": seeded_users["manager.dalat@greenhouse.com"],
            "title": "Tư vấn điều hòa EC/pH chống thối mốc sương Cà chua",
            "messages": [
                {"role": "user", "content": "AI hãy phân tích nguyên nhân cà chua cherry dễ bị thối quả mốc sương khi ẩm độ vượt 80%?"},
                {"role": "assistant", "content": "Bệnh mốc sương do nấm Phytophthora infestans phát triển mạnh khi ẩm độ trên 80% kết hợp giọt nước đọng trên vỏ quả. Cần tăng tốc quạt thông gió, duy trì ẩm độ 65-75%, ngưng tưới vào chiều tối và định kỳ bổ sung Canxi Bo để vách tế bào vỏ quả cứng cáp hơn."}
            ]
        },
        {
            "sessionId": "SESSION-AI-002",
            "user": seeded_users["staff.mai@greenhouse.com"],
            "title": "Phác đồ phòng trừ bọ trĩ sinh học trên Dâu tây Hana",
            "messages": [
                {"role": "user", "content": "Dâu tây đang ra hoa có dấu hiệu bọ trĩ, có thể dùng chế phẩm nào an toàn cho ong thụ phấn?"},
                {"role": "assistant", "content": "Tuyệt đối không phun thuốc hóa học trong thời kỳ nở hoa. Bạn nên dùng tinh dầu Neem Oil nồng độ 0.3% hoặc dịch chiết tỏi ớt gừng phun vào sáng sớm hoặc chiều mát khi ong đã về tổ, kết hợp treo bẫy dính màu xanh dương ở độ cao 20cm phía trên tán lá."}
            ]
        },
        {
            "sessionId": "SESSION-AI-003",
            "user": seeded_users["staff.hung@greenhouse.com"],
            "title": "Công thức châm dinh dưỡng thủy canh NFT Xà lách Romaine",
            "messages": [
                {"role": "user", "content": "Cho tôi ngưỡng EC và pH tối ưu cho xà lách Romaine giai đoạn phát triển thân lá?"},
                {"role": "assistant", "content": "Ngưỡng chuẩn VietGAP cho Romaine: EC từ 1.4 đến 1.8 mS/cm, pH ổn định trong dải 5.8 - 6.3. Giữ nhiệt độ bồn dung dịch dưới 24°C để phòng ngừa thối rễ Pythium."}
            ]
        },
        {
            "sessionId": "SESSION-AI-004",
            "user": seeded_users["manager.lamdong@greenhouse.com"],
            "title": "Quy trình vệ sinh khử trùng nhà màng trước gieo vụ mới",
            "messages": [
                {"role": "user", "content": "Cần các bước nào để vệ sinh máng trồng sau khi thu hoạch vụ cải kale?"},
                {"role": "assistant", "content": "Quy trình 3 bước: 1. Thu gom toàn bộ tàn dư rễ lá; 2. Súc rửa hệ thống bằng nước áp lực cao; 3. Tuần hoàn dung dịch Oxy già H2O2 nông nghiệp 1% hoặc Cloramin B trong 2 tiếng, sau đó xả sạch bằng nước tinh khiết trước khi xuống giống mới."}
            ]
        },
        {
            "sessionId": "SESSION-AI-005",
            "user": seeded_users["customer.an@gmail.com"],
            "title": "Tra cứu quy trình chuẩn VietGAP và truy xuất nguồn gốc",
            "messages": [
                {"role": "user", "content": "Làm thế nào để quét mã QR kiểm tra nhật ký chăm sóc trên Blockchain của lô cà chua?"},
                {"role": "assistant", "content": "Quý khách mở camera điện thoại hoặc ứng dụng Zalo quét mã QR in trên bao bì hộp cà chua. Trang Traceability sẽ hiển thị toàn bộ nhật ký gieo trồng, ngày bón phân, nhiệt độ nhà kính và mã Hash xác thực trên mạng Ethereum Sepolia."}
            ]
        },
        {
            "sessionId": "SESSION-AI-006",
            "user": seeded_users["staff.lan@greenhouse.com"],
            "title": "Kỹ thuật bảo quản dưa leo baby giữ độ giòn ngọt sau hái",
            "messages": [
                {"role": "user", "content": "Dưa leo baby hái buổi sáng nên hạ nhiệt độ bảo quản như thế nào?"},
                {"role": "assistant", "content": "Sau khi hái, đưa ngay vào phòng đệm mát 18°C trong 1 tiếng để thoát nhiệt đồng ruộng, sau đó đóng khay bọc màng thở và bảo quản ở kho mát 10-12°C, độ ẩm 85-90% để dưa không bị héo vỏ và giữ trọn độ giòn."}
            ]
        },
        {
            "sessionId": "SESSION-AI-007",
            "user": seeded_users["staff.tuan@greenhouse.com"],
            "title": "Hiệu chuẩn cảm biến độ ẩm đất và pH tự động",
            "messages": [
                {"role": "user", "content": "Bao lâu thì cần hiệu chuẩn lại điện cực cảm biến pH công nghiệp?"},
                {"role": "assistant", "content": "Cảm biến pH tiếp xúc dung dịch dinh dưỡng liên tục nên được hiệu chuẩn định kỳ 15 ngày/lần bằng dung dịch chuẩn pH 4.01 và pH 7.00 để tránh sai số dẫn đến châm sai axit/kiềm."}
            ]
        },
        {
            "sessionId": "SESSION-AI-008",
            "user": seeded_users["customer.chi@gmail.com"],
            "title": "Hướng dẫn bảo quản Dâu tây Hana tại nhà",
            "messages": [
                {"role": "user", "content": "Dâu tây mua về để tủ lạnh được bao lâu và có nên rửa trước khi cất không?"},
                {"role": "assistant", "content": "Quý khách không nên rửa dâu trước khi cất vì nước đọng làm dâu nhanh mềm nhũn. Hãy lót khăn giấy khô dưới đáy hộp và để ngăn mát tủ lạnh, chỉ rửa dâu ngay trước khi thưởng thức. Dâu sẽ tươi ngon trong 5-7 ngày."}
            ]
        },
        {
            "sessionId": "SESSION-AI-009",
            "user": seeded_users["admin@greenhouse.com"],
            "title": "Báo cáo hiệu suất năng suất toàn trang trại tháng này",
            "messages": [
                {"role": "user", "content": "Tổng kết sơ bộ các vụ mùa đang thu hoạch và tỷ lệ đạt chuẩn chất lượng loại A?"},
                {"role": "assistant", "content": "Hệ thống ghi nhận 10 vụ mùa đang vận hành, trong đó vụ Dưa leo Baby và Cà rốt Baby đạt tỷ lệ loại A trên 94%, năng suất vượt 8-12% so với định mức nhờ kiểm soát vi khí hậu tự động và tưới nhỏ giọt chính xác."}
            ]
        },
        {
            "sessionId": "SESSION-AI-010",
            "user": seeded_users["staff.mai@greenhouse.com"],
            "title": "Nhận dạng đốm lá Alternaria trên cây họ Cà",
            "messages": [
                {"role": "user", "content": "Làm thế nào phân biệt đốm vòng Alternaria với đốm vi khuẩn Xanthomonas?"},
                {"role": "assistant", "content": "Đốm vòng Alternaria có các vòng tròn đồng tâm đặc trưng như bia bắn cung và quầng vàng bao quanh; còn đốm vi khuẩn Xanthomonas thường có hình đa giác góc cạnh bị giới hạn bởi gân lá và có viền ướt sũng nước dưới mặt lá."}
            ]
        },
    ]

    for cs_info in chat_sessions_data:
        cs = ChatSession.objects(sessionId=cs_info["sessionId"]).first()
        if not cs:
            cs = ChatSession(**cs_info)
            cs.save()
            print(f"   + Đã tạo phiên chat AI: {cs.title} ({cs.sessionId})")

    # =========================================================================
    # HOÀN TẤT & BÁO CÁO TỔNG KẾT
    # =========================================================================
    print_banner("HOÀN TẤT NẠP TOÀN BỘ DỮ LIỆU MẪU THÀNH CÔNG!")
    print("""
Thống kê dữ liệu hiện có trong Database (MongoDB Atlas):
  • Nhà kính (Greenhouse)         : {} nhà kính
  • Khu vực / Ô lồng (Cage)       : {} khu vực
  • Luống canh tác (Bed)          : {} luống
  • Tài khoản người dùng (User)   : {} tài khoản
  • Danh mục nông sản (Category)  : {} danh mục
  • Cây trồng / Giống (Vegetable) : {} loại
  • Lô hạt giống (SeedBatch)      : {} lô
  • Vụ mùa canh tác (CropCycle)   : {} vụ mùa
  • Nhiệm vụ chăm sóc (CareTask)  : {} nhiệm vụ
  • Đo lường IoT (SensorReading)  : {} bản ghi
  • Cảnh báo rủi ro (Alert)       : {} cảnh báo
  • Sâu bệnh hại AI (PestObs)     : {} ca bệnh
  • Kho sản phẩm (Product)        : {} sản phẩm
  • Đơn hàng khách hàng (Order)   : {} đơn hàng
  • Thông báo hệ thống (Notif)    : {} thông báo
  • Hội thoại Trợ lý AI (Chat)    : {} phiên tư vấn

Tài khoản đăng nhập mẫu kiểm thử phân quyền:
  1. Quản trị viên (Admin)       : admin@greenhouse.com       | Mật khẩu: Abcd@1234
  2. Quản lý trang trại (Manager): manager.dalat@greenhouse.com | Mật khẩu: Abcd@1234
  3. Kỹ thuật viên (Staff)       : staff.hung@greenhouse.com   | Mật khẩu: Abcd@1234
  4. Khách hàng (Customer/User)  : customer.an@gmail.com      | Mật khẩu: Abcd@1234
""".format(
        Greenhouse.objects.count(),
        GreenhouseCage.objects.count(),
        Bed.objects.count(),
        User.objects.count(),
        Category.objects.count(),
        Vegetable.objects.count(),
        SeedBatch.objects.count(),
        CropCycle.objects.count(),
        CareTask.objects.count(),
        SensorReading.objects.count(),
        Alert.objects.count(),
        PestObservation.objects.count(),
        Product.objects.count(),
        Order.objects.count(),
        Notification.objects.count(),
        ChatSession.objects.count(),
    ))


if __name__ == "__main__":
    seed_all()
