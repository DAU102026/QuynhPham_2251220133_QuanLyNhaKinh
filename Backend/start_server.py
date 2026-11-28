import os
import sys
import socket
import subprocess

# Tự động kích hoạt .venv nếu người dùng chạy bằng python toàn cục
current_dir = os.path.dirname(os.path.abspath(__file__))
venv_python = os.path.join(current_dir, ".venv", "Scripts", "python.exe")
if os.path.exists(venv_python) and sys.executable.lower() != os.path.abspath(venv_python).lower():
    sys.exit(subprocess.call([venv_python] + sys.argv))

import uvicorn
from dotenv import load_dotenv

load_dotenv()

if hasattr(sys.stdout, 'reconfigure'):
    try:
        sys.stdout.reconfigure(encoding='utf-8')
    except Exception:
        pass


def is_port_in_use(port: int, host: str = "127.0.0.1") -> bool:
    """Kiểm tra cổng đã có tiến trình khác lắng nghe hay chưa để tránh xung đột trên Windows."""
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.settimeout(1.0)
        return sock.connect_ex((host, port)) == 0


if __name__ == "__main__":
    port = int(os.getenv("PORT", 8020))
    if is_port_in_use(port):
        print(f"⚠️ Cổng {port} đã có máy chủ khác đang chạy! Vui lòng tắt tiến trình cũ trước khi khởi chạy lại.")
        sys.exit(1)

    # Đảm bảo tài khoản admin luôn sẵn sàng
    try:
        from init_db_admin import main as run_init_admin
        run_init_admin()
    except Exception as e:
        print(f"[Django Smart Farm] Cảnh báo khởi tạo admin: {e}")

    # Tự động kiểm tra và đồng bộ dữ liệu mẫu an toàn (Idempotent Auto-Seed)
    try:
        from scripts.import_seed_data import seed_database
        seed_database()
        print("[Seed] Đã kiểm tra và đồng bộ dữ liệu mẫu thành công")
    except Exception as e:
        print(f"[Django Smart Farm] Cảnh báo nạp seed data: {e}")

    print(f"[Django Smart Farm] Khởi chạy Server ASGI (HTTP + WebSockets) trên cổng: {port}")
    uvicorn.run(
        "core.asgi:application",
        host="0.0.0.0",
        port=port,
        reload=True,
        lifespan="off"
    )
