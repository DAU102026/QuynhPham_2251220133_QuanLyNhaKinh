# ==========================================
# Giai đoạn 1: Build mã nguồn React + Vite
# ==========================================
FROM node:20-alpine AS builder

WORKDIR /app

# Copy dependencies manifest
COPY package*.json ./

# Cài đặt toàn bộ thư viện
RUN npm ci

# Sao chép toàn bộ mã nguồn Frontend
COPY . .

# Build phiên bản static production (xuất ra /app/dist)
RUN npm run build

# ==========================================
# Giai đoạn 2: Khởi chạy Web Server Nginx
# ==========================================
FROM nginx:alpine

# Sao chép các tệp static đã build từ Giai đoạn 1 vào thư mục gốc của Nginx
COPY --from=builder /app/dist /usr/share/nginx/html

# Ghi đè cấu hình Nginx với Reverse Proxy sang Backend
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
