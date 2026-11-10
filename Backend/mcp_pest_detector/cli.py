"""
CLI Test Script for MCP Pest Detector.
Cho phép kiểm tra nhanh các chức năng mà không cần khởi động toàn bộ MCP Client.
"""

import sys
import os
import json
import asyncio

# Đảm bảo UTF-8 cho console Windows
sys.stdout.reconfigure(encoding='utf-8')

# Thêm đường dẫn project
CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
BACKEND_ROOT = os.path.dirname(CURRENT_DIR)
for path in [BACKEND_ROOT, CURRENT_DIR]:
    if path not in sys.path:
        sys.path.insert(0, path)

from src.knowledge_base import search_knowledge_base, get_all_supported_crops
from src.vision_analyzer import analyze_plant_disease
from src.greenhouse_sync import GreenhouseSyncClient

async def main():
    print("=" * 60)
    print("  GREENHOUSE PEST DETECTOR - TEST MENU")
    print("=" * 60)
    print("1. Tra cứu từ điển bệnh hại (Offline Knowledge Base)")
    print("2. Liệt kê các loại cây trồng được hỗ trợ")
    print("3. Thoát")
    print("=" * 60)

    choice = input("Chọn chức năng (1-3): ").strip()

    if choice == "1":
        query = input("Nhập tên bệnh hoặc triệu chứng (vd: sương mai, héo xanh, bọ trĩ): ").strip()
        crop = input("Loại cây (để trống nếu tìm tất cả): ").strip()
        results = search_knowledge_base(query, crop if crop else None)
        print("\n--- KẾT QUẢ TÌM KIẾM ---")
        print(json.dumps(results, ensure_ascii=False, indent=2))

    elif choice == "2":
        crops = get_all_supported_crops()
        print("\n--- DANH SÁCH CÂY TRỒNG HỖ TRỢ ---")
        for c in crops:
            print(f"- {c}")

    else:
        print("Đã thoát.")

if __name__ == "__main__":
    asyncio.run(main())
