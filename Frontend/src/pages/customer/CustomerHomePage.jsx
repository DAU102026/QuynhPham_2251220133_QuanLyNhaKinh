import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import api from "../../api/client";
import { useCart } from "../../context/CartContext";
import QrScannerModal from "../../components/common/QrScannerModal";
import "./CustomerHomePage.css";

export default function CustomerHomePage() {
  const [featuredProducts, setFeaturedProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [traceSearch, setTraceSearch] = useState("");
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [addedId, setAddedId] = useState(null);

  const { addToCart } = useCart();
  const navigate = useNavigate();

  useEffect(() => {
    const fetchFeatured = async () => {
      try {
        const res = await api.get("/public/products?featured=true&limit=8");
        if (res.data?.success) {
          setFeaturedProducts(res.data.data);
        }
      } catch (err) {
        console.error("Failed to load featured products", err);
      } finally {
        setLoading(false);
      }
    };
    fetchFeatured();
  }, []);

  const handleTraceSubmit = (e) => {
    e.preventDefault();
    if (traceSearch.trim()) {
      navigate(`/traceability?code=${encodeURIComponent(traceSearch.trim())}`);
    }
  };

  const handleScanSuccess = (code) => {
    setIsScannerOpen(false);
    if (code) {
      navigate(`/traceability?code=${encodeURIComponent(code)}`);
    }
  };

  const handleAddToCart = (product) => {
    addToCart(product, 1);
    setAddedId(product._id);
    setTimeout(() => setAddedId(null), 1500);
  };

  const formatPrice = (val) =>
    new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(val || 0);

  return (
    <div className="cust-home-page">
      {/* ── 1. HERO BANNER ── */}
      <section className="cust-hero-section">
        <div className="cust-hero-container">
          <div className="cust-hero-content">
            <div className="cust-hero-badge">
              <span>🌱 NÔNG SẢN SẠCH CHUẨN CÔNG NGHỆ CAO</span>
            </div>
            <h1 className="cust-hero-title">
              Rau Củ Tươi Ngon
              <br />
              <span className="cust-hero-highlight">Thu Hoạch Trực Tiếp</span> Từ Nhà Kính
            </h1>
            <p className="cust-hero-desc">
              Canh tác khép kín trong nhà màng vi khí hậu IoT hiện đại, không sử dụng thuốc BVTV độc hại.
              Mỗi sản phẩm đều có mã QR minh bạch toàn bộ phả hệ gieo trồng và bón phân.
            </p>

            <div className="cust-hero-actions">
              <Link to="/shop" className="cust-btn-shop-now">
                🛒 Mua Nông Sản Ngay
              </Link>
              <Link to="/about" className="cust-btn-tour">
                🏡 Khám Phá Nhà Kính
              </Link>
            </div>

            {/* Quick Trace Search Form */}
            <div className="cust-hero-trace-box">
              <span className="cust-trace-label">🔍 Tra Cứu Truy Xuất Nhanh Bằng Tem QR:</span>
              <form onSubmit={handleTraceSubmit} className="cust-trace-form">
                <input
                  type="text"
                  placeholder="Nhập mã lô hoặc mã QR (VD: PRD-2026-001)..."
                  value={traceSearch}
                  onChange={(e) => setTraceSearch(e.target.value)}
                  className="cust-trace-input"
                />
                <button
                  type="button"
                  className="cust-btn-qr-scan"
                  onClick={() => setIsScannerOpen(true)}
                  title="Bật camera quét mã QR"
                >
                  📷
                </button>
                <button type="submit" className="cust-btn-trace-submit">
                  Kiểm tra ➔
                </button>
              </form>
            </div>
          </div>

          <div className="cust-hero-visual">
            <div className="cust-hero-card-featured">
              <div className="cust-hero-img-box">
                <img
                  src="https://images.unsplash.com/photo-1540420773420-3366772f4999?auto=format&fit=crop&w=800&q=80"
                  alt="Nông trại rau sạch GreenHouse"
                  className="cust-hero-img"
                />
                <span className="cust-hero-live-badge">🟢 Đang thu hoạch sáng nay</span>
              </div>
              <div className="cust-hero-card-info">
                <h4>Rau Xanh Thủy Canh & Nhà Kính Đạt Chuẩn</h4>
                <p>Nhiệt độ 24°C • Độ ẩm 72% • Vi chất tự nhiên</p>
                <div className="cust-hero-metrics">
                  <div>
                    <strong>100%</strong>
                    <small>Sạch chuẩn VietGAP</small>
                  </div>
                  <div>
                    <strong>0%</strong>
                    <small>Dư lượng hóa chất</small>
                  </div>
                  <div>
                    <strong>24/7</strong>
                    <small>Giám sát cảm biến IoT</small>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── 2. VALUE PROPOSITIONS (4 CAM KẾT VÀNG) ── */}
      <section className="cust-values-section">
        <div className="cust-values-grid">
          <div className="cust-value-card">
            <div className="cust-value-icon">🌡️</div>
            <h3>Khí Hậu IoT Tự Động</h3>
            <p>Hệ thống cảm biến đo nhiệt độ, độ ẩm và tưới vi sinh nhỏ giọt cân bằng 24/7.</p>
          </div>

          <div className="cust-value-card">
            <div className="cust-value-icon">🏅</div>
            <h3>Chuẩn VietGAP Minh Bạch</h3>
            <p>Tuyệt đối không phun thuốc trừ sâu hóa học, bảo vệ sức khỏe cho cả gia đình.</p>
          </div>

          <div className="cust-value-card">
            <div className="cust-value-icon">🔍</div>
            <h3>Truy Xuất Nguồn Gốc Số</h3>
            <p>Quét mã QR để xem ảnh thực tế từ lúc gieo hạt, luống trồng tới ngày thu hoạch.</p>
          </div>

          <div className="cust-value-card">
            <div className="cust-value-icon">🚚</div>
            <h3>Tươi Ngon Trong Ngày</h3>
            <p>Thu hoạch sáng sớm từ luống nhà màng và giao ngay tới tay khách hàng.</p>
          </div>
        </div>
      </section>

      {/* ── 3. FEATURED PRODUCTS (SẢN PHẨM TIÊU BIỂU) ── */}
      <section className="cust-featured-section">
        <div className="cust-section-header">
          <div>
            <span className="cust-eyebrow">MÙA VỤ BỘI THU</span>
            <h2 className="cust-section-title">Nông Sản Tiêu Biểu Trong Ngày</h2>
          </div>
          <Link to="/shop" className="cust-view-all-link">
            Xem tất cả nông sản ➔
          </Link>
        </div>

        {loading ? (
          <div className="cust-loading-state">
            <div className="cust-spinner" />
            <p>Đang kiểm tra nông sản tươi trong nhà kính...</p>
          </div>
        ) : (
          <div className="cust-products-grid">
            {featuredProducts.map((p) => (
              <div key={p._id} className="cust-product-card">
                <div className="cust-card-thumb">
                  {p.image ? (
                    <img src={p.image} alt={p.name} className="cust-product-img" />
                  ) : (
                    <div className="cust-product-img-fallback">🥬</div>
                  )}
                  {p.originalPrice && p.originalPrice > p.price && (
                    <span className="cust-badge-sale">
                      Giảm {Math.round(((p.originalPrice - p.price) / p.originalPrice) * 100)}%
                    </span>
                  )}
                  <span className="cust-badge-unit">ĐVT: {p.unit}</span>
                </div>

                <div className="cust-card-content">
                  <span className="cust-card-cat">
                    {p.categoryName || (typeof p.category === "object" ? p.category?.name : p.category) || "Rau củ quả"}
                  </span>
                  <Link to={`/shop/${p._id}`} className="cust-card-title-link">
                    <h3 className="cust-card-title">{p.name}</h3>
                  </Link>

                  <div className="cust-card-pricing">
                    <strong className="cust-card-price">{formatPrice(p.price)}</strong>
                    {p.originalPrice && p.originalPrice > p.price && (
                      <span className="cust-card-original-price">{formatPrice(p.originalPrice)}</span>
                    )}
                  </div>

                  <div className="cust-card-origins">
                    <span title="Nhà kính canh tác">🏡 {p.greenhouse?.name || "Nhà Kính Số 1"}</span>
                    {p.batchCode && <span>🏷️ {p.batchCode}</span>}
                  </div>

                  <div className="cust-card-actions">
                    <button
                      type="button"
                      className={`cust-btn-add-cart ${addedId === p._id ? "added" : ""}`}
                      onClick={() => handleAddToCart(p)}
                    >
                      {addedId === p._id ? "✓ Đã thêm" : "🛒 Thêm Giỏ"}
                    </button>
                    <Link
                      to={`/traceability?code=${p.batchCode || p._id}`}
                      className="cust-btn-trace-link"
                      title="Xem phả hệ nguồn gốc"
                    >
                      🔍
                    </Link>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* ── 4. 4-STEP FARM PROCESS (QUY TRÌNH CANH TÁC) ── */}
      <section className="cust-process-section">
        <div className="cust-process-intro">
          <span className="cust-eyebrow">HÀNH TRÌNH TỪ HẠT GIỐNG ĐẾN BÀN ĂN</span>
          <h2 className="cust-section-title">Quy Trình 4 Bước Chuẩn VietGAP Số Hóa</h2>
          <p>
            Từng nhánh rau được nuôi dưỡng với sự kết hợp hài hòa giữa thổ nhưỡng hữu cơ và
            hệ thống tự động hóa thông minh.
          </p>
        </div>

        <div className="cust-process-grid">
          <div className="cust-process-step">
            <div className="cust-step-number">01</div>
            <div className="cust-step-icon">🌱</div>
            <h3>Gieo Ươm Chuẩn F1</h3>
            <p>Hạt giống tuyển chọn kháng sâu bệnh tự nhiên, giá thể xơ dừa vi sinh đã khử trùng nhiệt.</p>
          </div>

          <div className="cust-process-step">
            <div className="cust-step-number">02</div>
            <div className="cust-step-icon">💧</div>
            <h3>Tưới Nhỏ Giọt IoT</h3>
            <p>Dinh dưỡng hòa tan được phân phối chính xác từng mililit theo độ ẩm và nhu cầu của từng loại cây.</p>
          </div>

          <div className="cust-process-step">
            <div className="cust-step-number">03</div>
            <div className="cust-step-icon">🩺</div>
            <h3>Kiểm Định Sâu Bệnh AI</h3>
            <p>Kỹ sư nông nghiệp kết hợp thuật toán thị giác AI phát hiện sớm côn trùng, tuyệt đối không dùng hóa chất.</p>
          </div>

          <div className="cust-process-step">
            <div className="cust-step-number">04</div>
            <div className="cust-step-icon">📦</div>
            <h3>Đóng Tem QR & Giao Nhanh</h3>
            <p>Thu hoạch lúc 6h sáng, đóng gói bao bì sinh học, dán tem QR Blockchain và chuyển tới gia đình bạn.</p>
          </div>
        </div>
      </section>

      {/* ── 5. FARM TOUR CALL TO ACTION ── */}
      <section className="cust-cta-section">
        <div className="cust-cta-box">
          <div className="cust-cta-text">
            <h2>Trải Nghiệm Thực Tế Tại Nhà Kính Đà Lạt</h2>
            <p>
              Chúng tôi luôn chào đón bạn cùng gia đình ghé thăm khu canh tác, tự tay hái rau tươi
              và trải nghiệm mô hình nông nghiệp thông minh thời đại 4.0.
            </p>
            <div className="cust-cta-buttons">
              <Link to="/about" className="cust-btn-white">
                🏡 Xem Giới Thiệu & Bản Đồ Nhà Kính
              </Link>
              <Link to="/contact" className="cust-btn-outline-white">
                📞 Liên Hệ Đặt Lịch
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Scanner Modal */}
      {isScannerOpen && (
        <QrScannerModal
          isOpen={isScannerOpen}
          onClose={() => setIsScannerOpen(false)}
          onScan={handleScanSuccess}
        />
      )}
    </div>
  );
}
