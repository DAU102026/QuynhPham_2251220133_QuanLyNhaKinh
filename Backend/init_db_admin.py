#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
Script tự động khởi tạo / đảm bảo tài khoản Admin và cấu trúc dữ liệu MongoDB.
Chạy an toàn (idempotent) mỗi khi server khởi động trên Render hoặc Local.
"""

import os
import sys
import datetime
import logging

# Thiết lập encoding UTF-8
if hasattr(sys.stdout, "reconfigure"):
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

ROOT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, ROOT_DIR)
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'core.settings')

import django
django.setup()

from apps.users.models import User
from common.enums import UserRole

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("InitDBAdmin")


def ensure_admin_account(email: str, password: str, name: str, phone: str = "0900000001"):
    """
    Đảm bảo tài khoản admin luôn tồn tại, đúng mật khẩu và ở trạng thái active.
    Nếu chưa có -> Tạo mới.
    Nếu đã có -> Cập nhật quyền admin, mở khóa tài khoản và đồng bộ mật khẩu.
    """
    try:
        user = User.objects(email=email).first()
        if not user:
            # Tìm số điện thoại không trùng lặp nếu phone đã dùng
            p = phone
            idx = 1
            while User.objects(phone=p).first():
                p = f"09{str(idx).zfill(8)}"
                idx += 1

            user = User(
                name=name,
                email=email,
                phone=p,
                role=UserRole.ADMIN.value,
                isVerified=True,
                isActive=True,
                is_active=True,
                failedLoginAttempts=0,
                lockoutUntil=None
            )
            user.set_password(password)
            user.save()
            logger.info(f"✅ [InitDB] ĐÃ TẠO MỚI tài khoản Admin: {email}")
        else:
            changed = False
            if user.role != UserRole.ADMIN.value:
                user.role = UserRole.ADMIN.value
                changed = True
            if not user.is_active_account():
                user.isVerified = True
                user.isActive = True
                user.is_active = True
                changed = True
            if (user.failedLoginAttempts or 0) > 0 or user.lockoutUntil is not None:
                user.failedLoginAttempts = 0
                user.lockoutUntil = None
                changed = True
            
            # Chỉ đồng bộ lại mật khẩu mặc định nếu user chưa có password hash
            if not getattr(user, 'password', None):
                user.set_password(password)
                changed = True
                logger.info(f"🔑 [InitDB] Đã khởi tạo mật khẩu ban đầu cho Admin: {email}")

            if changed:
                user.save()
                logger.info(f"🔄 [InitDB] Đã cập nhật trạng thái hợp lệ cho Admin: {email}")
            else:
                logger.info(f"👌 [InitDB] Tài khoản Admin {email} đã sẵn sàng hoạt động.")
        return user
    except Exception as e:
        logger.error(f"❌ [InitDB] Lỗi khi kiểm tra tài khoản {email}: {e}")
        return None


def main():
    print("=" * 70)
    print("🚀 [InitDB] Bắt đầu kiểm tra và khởi tạo dữ liệu quản trị tự động...")
    print("=" * 70)

    admin_configs = [
        (
            os.environ.get("INIT_ADMIN_1_EMAIL", "").strip(),
            os.environ.get("INIT_ADMIN_1_PASSWORD", ""),
            "Quản Trị Viên Hệ Thống",
            "0900000001",
            "INIT_ADMIN_1_EMAIL / INIT_ADMIN_1_PASSWORD",
        ),
        (
            os.environ.get("INIT_ADMIN_2_EMAIL", "").strip(),
            os.environ.get("INIT_ADMIN_2_PASSWORD", ""),
            "Trần Văn Quản Trị",
            "0912000001",
            "INIT_ADMIN_2_EMAIL / INIT_ADMIN_2_PASSWORD",
        ),
    ]

    for email, password, name, phone, env_hint in admin_configs:
        if not email or not password:
            logger.warning(f"⚠️ [InitDB] Bỏ qua khởi tạo Admin do chưa cấu hình biến môi trường {env_hint}.")
            continue
        ensure_admin_account(email=email, password=password, name=name, phone=phone)

    print("=" * 70)
    print("✅ [InitDB] Hoàn tất quá trình khởi tạo dữ liệu quản trị.")
    print("=" * 70)


if __name__ == "__main__":
    main()
