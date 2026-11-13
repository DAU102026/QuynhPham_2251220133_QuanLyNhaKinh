FROM python:3.11-slim

# Ngăn Python tạo bytecode .pyc và bật log trực tiếp không buffer
ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1
ENV PORT=8020

WORKDIR /app

# Cài đặt PyTorch CPU siêu nhẹ (tiết kiệm 2.5GB dung lượng CUDA không cần thiết)
RUN pip install --no-cache-dir --upgrade pip && \
    pip install --no-cache-dir torch torchvision --index-url https://download.pytorch.org/whl/cpu

# Cài đặt các thư viện còn lại
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && \
    (pip uninstall -y opencv-python || true) && \
    pip install --no-cache-dir --force-reinstall opencv-python-headless

# Sao chép toàn bộ mã nguồn Backend
COPY . .

EXPOSE 8020

# Khởi chạy tự động nạp dữ liệu mẫu seed dump, đảm bảo tài khoản admin, migrate và khởi động ASGI uvicorn
CMD ["sh", "-c", "python scripts/import_seed_data.py || true && python init_db_admin.py && python manage.py migrate --noinput && uvicorn core.asgi:application --host 0.0.0.0 --port ${PORT:-8020}"]
