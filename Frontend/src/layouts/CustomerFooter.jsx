import { Link } from "react-router-dom";
import "./CustomerLayout.css";

export default function CustomerFooter() {
  return (
    <footer className="customer-footer">
      <div className="cust-footer-top">
        <div className="cust-footer-container">
          {/* Column 1: Thương hiệu */}
          <div className="cust-footer-col">
            <div className="cust-footer-brand">
              <span className="cust-footer-logo">🌱</span>
              <div>
                <strong>GREENHOUSE FARM</strong>
                <small>Nông Trại Nhà Kính Thông Minh</small>
              </div>
            </div>
            <p className="cust-footer-desc">
              Tiên phong ứng dụng công nghệ vi khí hậu IoT tự động, nhật ký canh tác số hóa minh bạch và tiêu chuẩn VietGAP 100% không dư lượng hóa chất độc hại.
            </p>
            <div className="cust-footer-badges">
              <span className="cert-badge">🏅 Chuẩn VietGAP</span>
              <span className="cert-badge">🍃 100% Organic</span>
              <span className="cert-badge">🔗 Blockchain QR</span>
            </div>
          </div>

          {/* Column 2: Liên kết nhanh */}
          <div className="cust-footer-col">
            <h4 className="cust-footer-heading">Khám Phá Nhanh</h4>
            <ul className="cust-footer-links">
              <li><Link to="/">🏠 Trang chủ Nông trại</Link></li>
              <li><Link to="/about">🏡 Giới thiệu & Bản đồ nhà kính</Link></li>
              <li><Link to="/shop">🥦 Cửa hàng rau củ quả tươi</Link></li>
              <li><Link to="/traceability">🔍 Tra cứu truy xuất nguồn gốc</Link></li>
              <li><Link to="/contact">📞 Đặt lịch tham quan & Liên hệ</Link></li>
            </ul>
          </div>

          {/* Column 3: Danh mục nổi bật */}
          <div className="cust-footer-col">
            <h4 className="cust-footer-heading">Nông Sản Tiêu Biểu</h4>
            <ul className="cust-footer-links">
              <li><Link to="/shop?q=cải">🍃 Rau cải ngọt nhà màng</Link></li>
              <li><Link to="/shop?q=ớt">🌶️ Ớt chuông giòn ngọt Đà Lạt</Link></li>
              <li><Link to="/shop?q=bắp cải">🥬 Bắp cải tươi thu hoạch sáng</Link></li>
              <li><Link to="/shop?q=cam">🍊 Cam sành mọng nước</Link></li>
              <li><Link to="/shop?q=cà rốt">🥕 Cà rốt hữu cơ củ giòn</Link></li>
            </ul>
          </div>

          {/* Column 4: Liên hệ & Tọa độ */}
          <div className="cust-footer-col">
            <h4 className="cust-footer-heading">Thông Tin Nông Trại</h4>
            <div className="cust-footer-contact">
              <p>📍 <strong>Địa chỉ:</strong> Thôn Đa Quý, Xã Xuân Thọ, TP. Đà Lạt, Lâm Đồng</p>
              <p>📞 <strong>Hotline đặt rau:</strong> <a href="tel:0988123456">0988 123 456</a></p>
              <p>✉️ <strong>Email:</strong> contact@greenhousefarm.vn</p>
              <p>⏰ <strong>Giờ mở cửa đón khách:</strong> 07:30 - 17:30 (Thứ 2 - Chủ Nhật)</p>
            </div>
            <div style={{ marginTop: "12px" }}>
              <Link to="/about#map" className="cust-btn-map-link">
                🗺️ Xem bản đồ đường đi ➔
              </Link>
            </div>
          </div>
        </div>
      </div>

      <div className="cust-footer-bottom">
        <div className="cust-footer-container cust-bottom-row">
          <p>© {new Date().getFullYear()} GreenHouse Farm Co., Ltd. Tất cả quyền được bảo lưu.</p>
          <div className="cust-bottom-links">
            <Link to="/about">Chính sách chất lượng</Link>
            <span>•</span>
            <Link to="/contact">Chính sách giao nhận</Link>
            <span>•</span>
            <Link to="/traceability">Minh bạch nguồn gốc</Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
