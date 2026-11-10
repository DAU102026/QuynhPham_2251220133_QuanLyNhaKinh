import os
import sys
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

if __name__ == "__main__":
    port = int(os.getenv("PORT", 8020))
    print(f"[Django Smart Farm] Khởi chạy Server ASGI (HTTP + WebSockets) trên cổng: {port}")
    uvicorn.run(
        "core.asgi:application",
        host="0.0.0.0",
        port=port,
        reload=True,
        lifespan="off"
    )
