# QuynhPham_2251220133_QuanLyNhaKinh# GHGreenhouseFarm — Hệ Thống Quản Lý Nhà Kính Thông Minh & Truy Xuất Nguồn Gốc

> **Bản Giới Thiệu Tổng Quan Dự Án (Project Brief Overview)**  
> **Hệ sinh thái:** Smart Greenhouse IoT • Multimodal AI Plant Doctor • Blockchain Sepolia Provenance  
> **Nền tảng:** Web Application (React 18 SPA + Django 5 REST Framework + MongoDB Atlas)  
> **Năm thực hiện:** 2026

---

## 1. GIỚI THIỆU CHUNG (PROJECT OVERVIEW)

**GHGreenhouseFarm** là giải pháp phần mềm quản trị trang trại thông minh (Farm Operating System), được xây dựng nhằm giải quyết bài toán số hóa quy trình sản xuất nông nghiệp công nghệ cao theo tiêu chuẩn.

Hệ thống kết hợp ba trụ cột công nghệ tiên tiến:
1. **IoT Telemetry & Giám sát Vi khí hậu thời gian thực:** Thu thập các chỉ số nhiệt độ, độ ẩm không khí, ánh sáng, độ ẩm đất, pH, EC và CO2.
2. **Trí tuệ nhân tạo (AI) chẩn đoán bệnh học cây trồng:** Ứng dụng mô hình thị giác học sâu Google Gemini Multimodal Vision kết hợp định vị tổn thương YOLOv8 và cơ sở tri thức.
3. **Sổ cái minh bạch Blockchain:** Lưu trữ mã băm SHA-256 bất biến của dữ liệu canh tác lên mạng Ethereum Sepolia, cam kết chống giả mạo tem nhãn truy xuất nguồn gốc.

---

## 2. BỐI CẢNH & MỤC TIÊU DỰ ÁN

Tại các vùng nông nghiệp công nghệ cao, phương thức ghi chép nhật ký thủ công và phụ thuộc kinh nghiệm cá nhân bộc lộ nhiều hạn chế:
- **Khó phát hiện dịch bệnh sớm:** Nhầm lẫn triệu chứng nấm, vi khuẩn và côn trùng chích hút dẫn đến xử lý sai thuốc bảo vệ thực vật.
- **Gian lận tem nhãn truy xuất:** Mã QR tĩnh dễ bị làm giả hoặc sao chép khi đưa ra thị trường.
- **Điều phối công việc thiếu tức thời:** Không có kênh phân công và kiểm soát ca làm việc chéo giữa các phân khu nhà màng.

**Mục tiêu của dự án:** Xây dựng hệ thống khép kín từ khâu gieo hạt F1, chăm sóc, thu hoạch, dán tem QR On-Chain cho đến sàn thương mại điện tử phục vụ khách hàng.

---

## 3. CÁC TÍNH NĂNG CỐT LÕI (CORE FEATURES)

Hệ thống được tổ chức thành 4 phân nhóm nghiệp vụ chính:

### 3.1. Quản Lý Cơ Sở Hạ Tầng & Canh Tác
- **Quy hoạch 3 tầng:** Quản lý theo cấu trúc `Nhà kính (Greenhouse)` ➔ `Lồng màng (Cage)` ➔ `Luống đất (Bed)`.
- **Bản đồ số mặt bằng:** Trực quan hóa vị trí luống, loại đất, béc tưới, chỉ số pH/EC và tọa độ GPS trên bản đồ Leaflet.
- **Vụ mùa & Giống F1:** Lập kế hoạch vụ trồng, phân bổ luống canh tác (Multi-Bed Allocation) và quản lý xuất/nhập kho hạt giống.
- **Lập lịch chăm sóc tự động:** Đặt lịch tưới nước, bón phân, tỉa cành với trình quét nền APScheduler. Hỗ trợ điều động nhân sự chéo lồng.

### 3.2. Giám Sát Vi Khí Hậu & Cảnh Báo IoT
- **Biểu đồ Telemetry:** Cập nhật dữ liệu cảm biến thời gian thực qua giao thức WebSocket (Socket.IO).
- **Hệ thống cảnh báo (Alerts):** Tự động phát hiện chỉ số môi trường vượt ngưỡng an toàn và phát thông báo chuông khẩn cấp.
- **Ghi nhận thủ công:** Cho phép kỹ thuật viên nhập bổ sung số đo khi trạm cảm biến bước vào chu kỳ bảo trì.

### 3.3. Bác Sĩ Cây Trồng AI & Trợ Lý Hội Thoại
- **Chẩn đoán lá bệnh qua ảnh:** Tải ảnh chụp thực địa để AI phân tích tác nhân nấm, vi khuẩn, thiếu dinh dưỡng hoặc côn trùng hại.
- **Phác đồ điều trị kép:** Cung cấp giải pháp sinh học an toàn (Dầu neem, Trichoderma) và hoạt chất hóa học khi nguy cấp.
- **Farm Trả lời:** Trợ lý trả lời ngôn ngữ tự nhiên, tích hợp công cụ tra cứu số liệu sống từ cơ sở dữ liệu.

### 3.4. Chuỗi Cung Ứng, Blockchain & Cổng Khách Hàng
- **Thu hoạch & Đóng gói:** Cân sản lượng thực tế, phân phẩm cấp A/B/C, dán tem mã QR định danh lô hàng.
- **Khắc Hash On-Chain:** Đẩy mã băm SHA-256 dữ liệu phả hệ lên Hợp đồng thông minh Sepolia. Hỗ trợ tính năng Re-seal có giải trình.
- **Cửa hàng E-Commerce:** Khách hàng xem danh mục nông sản sạch, đặt hàng trực tuyến và quét mã QR kiểm tra nguồn gốc.

### 3.5. Tóm Tắt Một Số API Endpoints Cốt Lõi
- `POST /api/auth/login`: Xác thực tài khoản người dùng và nhận JWT Token.
- `GET /api/greenhouse`: Danh sách cơ sở nhà kính và trạng thái vận hành.
- `POST /api/crop-cycle`: Khởi tạo vụ mùa mới, tự động phân bổ luống canh tác.
- `GET /api/care-task`: Danh sách nhiệm vụ chăm sóc và ca trực định kỳ.
- `POST /api/diagnosis/image`: Tải ảnh lá bệnh để AI Gemini & YOLOv8 phân tích.
- `POST /api/product`: Tạo lô nông sản sau thu hoạch, tự động khắc mã băm lên chuỗi.
- `GET /api/traceability/lot/:code`: Cổng công khai quét mã QR tra cứu nguồn gốc.

---

## 4. HỆ THỐNG PHÂN QUYỀN VAI TRÒ (RBAC)

Hệ thống thiết lập 4 vai trò người dùng với ma trận kiểm soát truy cập nghiêm ngặt:

```text
[Quản trị viên - Admin]
  ├── Toàn quyền quản trị tài khoản, phân quyền, cấu hình hệ thống
  └── Toàn quyền CRUD trên mọi nhà kính, vụ mùa, kho hàng và Blockchain

[Quản lý trang trại - Manager]
  ├── Quản trị toàn bộ các nhà kính, lồng và luống đất trong trang trại
  ├── Điều phối nhân sự: Phân công ca làm việc cho bất kỳ nhân viên nào
  ├── Lập kế hoạch vụ mùa, định giá nông sản, dán tem QR xuất kho
  └── Tái niêm phong Sổ cái Blockchain (Reseal bắt buộc nhập lý do)

[Nhân viên kỹ thuật - Staff]
  ├── Giới hạn hoạt động trong nhà kính được phân công (user.greenhouse)
  ├── Tạo luống mới, tạo vụ gieo trồng (Không được phép xóa luống)
  ├── Nhận việc thường trực hoặc ca làm việc được Quản lý điều động chéo
  ├── Chụp ảnh lá bệnh gửi AI khám bệnh ngoài đồng
  └── Cập nhật nhật ký vận chuyển (Bị khóa thông tin phả hệ cốt lõi)

[Khách hàng / Người dùng - User]
  └── Quét mã QR tra cứu tính toàn vẹn phả hệ canh tác On-Chain
```

---

## 5. KIẾN TRÚC HỆ THỐNG (SYSTEM ARCHITECTURE)

Hệ thống hoạt động theo mô hình Client-Server phân lớp với 4 tầng chức năng chuyên biệt:

1. **Tầng Giao Diện Người Dùng (Client Layer):**
   - Ứng dụng Single Page Application (SPA) phát triển bằng React 18 và Vite.
   - Phân tách rõ ràng giữa phân hệ Quản trị vận hành nội bộ (`/workspace`) và Cổng thương mại điện tử phục vụ khách hàng (`/shop`).
   - Tương thích tốt trên cả máy tính để bàn (Desktop) và điện thoại di động (Mobile).

2. **Tầng Cổng Giao Tiếp & Xử Lý Trung Tâm (Server & Gateway Layer):**
   - Máy chủ Uvicorn ASGI lắng nghe tại cổng `8020`, xử lý đồng thời luồng REST API và WebSocket.
   - Django 5 REST Framework phụ trách xác thực JWT, định tuyến, phân quyền và kiểm soát luồng nghiệp vụ.
   - Máy chủ `python-socketio` AsyncServer đảm nhiệm truyền phát thông báo và số đo vi khí hậu thời gian thực.
   - Bộ lập lịch nền `APScheduler` tự động kích hoạt các ca chăm sóc định kỳ theo múi giờ Việt Nam.

3. **Tầng Lưu Trữ Dữ Liệu (Persistence Layer):**
   - Cụm cơ sở dữ liệu NoSQL MongoDB Atlas lưu trữ toàn bộ các thực thể nghiệp vụ thông qua MongoEngine ODM.
   - Bộ nhớ tạm `LocMemCache` hỗ trợ quản lý tốc độ truy vấn (Rate Limiting) và chống tấn công từ chối dịch vụ.

4. **Tầng Dịch Vụ Ngoại Vi (External Services):**
   - Dịch vụ AI đám mây Google Gemini Multimodal Vision kết hợp mô hình YOLOv8 nhận diện bệnh cây trồng.
   - Mạng Blockchain Ethereum Sepolia lưu vết các bản ghi mã băm của từng lô nông sản xuất kho.
   - Đám mây Cloudinary lưu trữ và phân phối hình ảnh lá bệnh, ảnh phả hệ và tem nhãn QR.

---

## 6. NGĂN XẾP CÔNG NGHỆ (TECHNOLOGY STACK)

| Phân Tầng | Công Nghệ Sử Dụng | Phiên Bản | Ghi Chú Kỹ Thuật |
|:---|:---|:---:|:---|
| **Frontend** | React, Vite | `18.3 / 5.4` | Single Page Application, tối ưu tốc độ tải trang |
| **Giao diện & Icon** | Lucide React | `1.59` | Bộ biểu tượng đồ họa đồng bộ |
| **Điều hướng** | React Router DOM | `6.28` | Phân quyền tuyến đường `ProtectedRoute` |
| **Quét mã QR** | HTML5-QRCode, jsQR | `2.3 / 1.4` | Nhận diện mã vạch và QR qua Camera |
| **Backend** | Django, DRF | `5.1 / 3.15` | Xử lý nghiệp vụ, API, Serializer, RBAC |
| **Máy chủ ASGI** | Uvicorn, Socket.IO | `0.30 / 5.11` | Chạy song song HTTP REST và WebSocket |
| **Cơ sở dữ liệu** | MongoDB Atlas | `7.0+` | Quản lý dữ liệu NoSQL qua MongoEngine ODM |
| **Tác vụ nền** | APScheduler | `3.10` | Bộ quét lịch canh tác tự động theo múi giờ VN |
| **Trí tuệ nhân tạo** | Gemini Vision, YOLOv8 | `2.5 / 8.x` | Học sâu thị giác chẩn đoán mầm bệnh thực vật |
| **Blockchain** | Web3.py, Solidity | `6.18 / 0.8` | Smart contract `GreenhouseSupplyChain.sol` |
| **Lưu trữ ảnh** | Cloudinary | `1.40` | Lưu trữ ảnh phả hệ và hiện trường sâu bệnh |

---

## 7. ĐIỂM NỔI BẬT: BÁC SĨ CÂY TRỒNG AI

Hệ thống AI không đưa ra chẩn đoán ngẫu nhiên mà tuân thủ **Kiến trúc Hybrid 3 lớp**:

1. **Lớp 1 - Thị giác học sâu đa phương thức (Gemini + YOLOv8):**
   - Phân tích đồng thời ảnh chụp đốm lá cùng mô tả triệu chứng của nông dân.
   - Khoanh vùng tổn thương bằng Bounding Box để đo lường mức độ lây lan.
2. **Lớp 2 - Rào chắn quang học chống ảo giác (Optical Guardrails):**
   - Áp dụng nguyên tắc trung thực quang học: Nếu lá giữ màu xanh khỏe mạnh, hệ thống xác nhận `Cây Khỏe Mạnh`, ngăn chặn báo động giả.
3. **Lớp 3 - Cơ sở tri thức bệnh học:**
   - Chuẩn hóa tên khoa học (*Phytophthora infestans*, *Septoria lycopersici*...).
   - Đưa ra phác đồ phòng trị sinh học (Nano bạc, dầu neem) và hóa học an toàn.

*Kết quả kiểm định lâm sàng trên 1,000 mẫu ảnh:* Độ chuẩn xác **100%**, F1-Score **82.35%**, thời gian phản hồi trung bình **~3.19 giây**.

---

## 8. ĐIỂM NỔI BẬT: TRUY XUẤT NGUỒN GỐC BLOCKCHAIN

Để bảo vệ thương hiệu nông sản sạch, hệ thống triển khai Smart Contract trên mạng **Ethereum Sepolia**:

- **Khởi tạo dữ liệu phả hệ:** Khi hoàn tất thu hoạch, hệ thống tổng hợp thông tin gồm giống cây, mã luống, ngày gieo trồng, nhật ký phân bón, ngày thu hoạch và kết quả kiểm định KCS.
- **Tính toán mã băm SHA-256:** Toàn bộ chuỗi thông tin trên được chuẩn hóa và băm một chiều thành chuỗi ký tự bất biến (`dataHash`).
- **Ghi nhận lên chuỗi khối (On-Chain):** Backend sử dụng thư viện `Web3.py` gọi hàm `registerBatch(dataHash)` của hợp đồng thông minh để lưu trữ vĩnh viễn trên mạng Sepolia Testnet và nhận về mã giao dịch `txHash`.
- **Phát hành tem nhãn QR:** Hệ thống sinh mã QR gắn liền với mã định danh lô hàng để in ấn và dán trực tiếp lên bao bì sản phẩm.
- **Cơ chế xác thực toàn vẹn:** Khi khách hàng quét mã QR, máy chủ sẽ tính toán lại mã băm từ dữ liệu hiện tại trong cơ sở dữ liệu và đối soát trực tiếp với mã băm đã lưu trên Blockchain:
  - *Nếu trùng khớp:* Hệ thống hiển thị huy hiệu xác nhận **Nông sản nguyên bản**, kèm thông tin chi tiết từng chặng canh tác và liên kết kiểm tra giao dịch trên Etherscan.
  - *Nếu không trùng khớp:* Hệ thống ngay lập tức đưa ra cảnh báo **Dữ liệu đã bị can thiệp trái phép**, giúp bảo vệ quyền lợi người tiêu dùng.

---

## 9. HƯỚNG DẪN CÀI ĐẶT & CHẠY NHANH (QUICK START)

### 9.1. Yêu Cầu Cần Có
- Python 3.10+ & Node.js 18+
- Tài khoản MongoDB Atlas (hoặc MongoDB Local cổng 27017)

### 9.2. Khởi Chạy Backend
```bash
# 1. Truy cập thư mục Backend
cd Backend

# 2. Tạo và kích hoạt môi trường ảo
python -m venv .venv
# Trên Windows:
.\.venv\Scripts\Activate.ps1
# Trên Linux/macOS:
source .venv/bin/activate

# 3. Cài đặt thư viện
pip install -r requirements.txt

# 4. Khởi chạy máy chủ ASGI
python start_server.py
```
*Backend hoạt động tại:* `http://localhost:8020`

### 9.3. Khởi Chạy Frontend
```bash
# 1. Mở cửa sổ dòng lệnh mới và truy cập Frontend
cd Frontend_GreenHouse

# 2. Cài đặt gói thư viện Node.js
npm install

# 3. Chạy môi trường phát triển Vite
npm run dev
```
*Frontend hoạt động tại:* `http://localhost:5173`

---

## 10. CẤU TRÚC THƯ MỤC TỔNG THỂ

```text
greenhousev2-main/
├── Backend_GreenHouse_Django/   # Mã nguồn Backend Django 5 REST Framework
│   ├── apps/                    # Các phân hệ: users, greenhouses, cultivation, iot...
│   ├── contracts/               # Hợp đồng thông minh GreenhouseSupplyChain.sol
│   ├── core/                    # Cấu hình Django settings, asgi, urls
│   ├── requirements.txt         # Thư viện Python
│   └── start_server.py          # Script khởi chạy máy chủ ASGI Uvicorn
├── Frontend_GreenHouse/         # Mã nguồn Frontend React 18 + Vite
│   ├── src/                     # Components, Context, Pages, Layouts
│   └── package.json             # Danh sách dependencies Node.js
├── dataset/                     # Dữ liệu ảnh bệnh thực địa (1,251 mẫu kiểm định)
├── docs/                        # Tài liệu đặc tả yêu cầu, kiến trúc và kiểm thử
├── figma/                       # Thiết kế Figma/Sketch và các HTML Export Hub
└── README_new.md                # Bản tóm lược tổng quan dự án (File này)
```

