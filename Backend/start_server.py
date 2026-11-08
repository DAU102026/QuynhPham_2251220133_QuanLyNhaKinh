import os
import uvicorn
from dotenv import load_dotenv

load_dotenv()

if __name__ == "__main__":
    port = int(os.getenv("PORT", 8020))
    print(f"🚀 Đang khởi chạy máy chủ ASGI Greenhouse Backend tại http://0.0.0.0:{port}...")
    uvicorn.run("core.asgi:application", host="0.0.0.0", port=port, reload=False)
