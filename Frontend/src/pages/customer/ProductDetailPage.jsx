import { useState, useEffect } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import api from "../../api/client";
import { useCart } from "../../context/CartContext";
import "./ProductDetailPage.css";

export default function ProductDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { addToCart } = useCart();

  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [quantity, setQuantity] = useState(1);
  const [addedNotice, setAddedNotice] = useState(false);

  useEffect(() => {
    const fetchDetail = async () => {
      setLoading(true);
      try {
        const res = await api.get(`/public/products/${id}`);
        if (res.data?.success) {
          setProduct(res.data.data);
        }
      } catch (err) {
        console.error("Failed to load product detail", err);
      } finally {
        setLoading(false);
      }
    };
    fetchDetail();
  }, [id]);

  const handleAddToCart = () => {
    if (!product) return;
    addToCart(product, quantity);
    setAddedNotice(true);
    setTimeout(() => setAddedNotice(false), 2000);
  };

  const handleBuyNow = () => {
    if (!product) return;
    addToCart(product, quantity);
    // Có thể mở CartModal hoặc chuyển tiếp
    navigate("/shop");
  };

  const formatPrice = (val) =>
    new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(val || 0);

  if (loading) {
    return (
      <div className="cust-detail-loading">
        <div className="cust-spinner" />
        <p>Đang tải thông tin nông sản từ nhà kính...</p>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="cust-detail-notfound">
        <h2>Không tìm thấy nông sản này</h2>
        <p>Sản phẩm có thể đã hết mùa vụ hoặc ngừng mở bán.</p>
        <Link to="/shop" className="cust-btn-back-shop">
          ← Quay lại Cửa hàng nông sản
        </Link>
      </div>
    );
  }

  const discountPercent =
    product.originalPrice && product.originalPrice > product.price
      ? Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100)
      : null;

  const categoryNameDisplay =
    product.categoryName ||
    (typeof product.category === "object" ? product.category?.name : product.category) ||
    "Nông sản sạch";

  return (
    <div className="cust-detail-page">
      {/* Breadcrumbs */}
      <nav className="cust-breadcrumbs">
        <Link to="/">Trang chủ</Link>
        <span>›</span>
        <Link to="/shop">Cửa hàng</Link>
        <span>›</span>
        {categoryNameDisplay && (
          <>
            <Link to={`/shop?category=${encodeURIComponent(categoryNameDisplay)}`}>
              {categoryNameDisplay}
            </Link>
            <span>›</span>
          </>
        )}
        <span className="current">{product.name}</span>
      </nav>

      {/* Main Grid: Gallery & Actions */}
      <div className="cust-detail-grid">
        {/* Left: Images */}
        <div className="cust-detail-visual">
          <div className="cust-detail-main-img-box">
            {product.image ? (
              <img src={product.image} alt={product.name} className="cust-detail-main-img" />
            ) : (
              <div className="cust-detail-placeholder">🌱</div>
            )}
            {discountPercent && (
              <span className="detail-badge-sale">Giảm {discountPercent}%</span>
            )}
            <span className="detail-badge-vietgap">🏅 Chuẩn VietGAP Số Hóa</span>
          </div>
        </div>

        {/* Right: Info & Cart Actions */}
        <div className="cust-detail-info">
          <span className="cust-detail-cat">{categoryNameDisplay}</span>
          <h1 className="cust-detail-title">{product.name}</h1>

          <div className="cust-detail-pricing">
            <strong className="detail-price-main">{formatPrice(product.price)}</strong>
            <span className="detail-unit">/ {product.unit}</span>
            {product.originalPrice && product.originalPrice > product.price && (
              <span className="detail-price-old">{formatPrice(product.originalPrice)}</span>
            )}
          </div>

          <p className="cust-detail-desc">
            {product.description ||
              "Nông sản tươi ngon thu hoạch từ luống nhà màng ứng dụng công nghệ tưới nhỏ giọt tự động. Đảm bảo 100% không dư lượng hóa chất độc hại, giữ trọn vị giòn ngọt thanh mát tự nhiên."}
          </p>

          {/* High-tech Greenhouse provenance card */}
          <div className="detail-provenance-box">
            <h4>🌱 Thông Tin Nông Nghiệp & Nguồn Gốc</h4>
            <div className="provenance-grid">
              <div className="prov-item">
                <span className="prov-label">Cơ sở canh tác:</span>
                <strong className="prov-val">{product.greenhouse?.name || "Nhà Kính Số 1 (Đà Lạt)"}</strong>
              </div>
              {product.batchCode && (
                <div className="prov-item">
                  <span className="prov-label">Mã lô thu hoạch:</span>
                  <strong className="prov-val" style={{ color: "#0f766e" }}>{product.batchCode}</strong>
                </div>
              )}
              <div className="prov-item">
                <span className="prov-label">Phương thức trồng:</span>
                <strong className="prov-val">Thủy canh / Giá thể vi sinh khép kín</strong>
              </div>
              <div className="prov-item">
                <span className="prov-label">Tình trạng kho:</span>
                <strong className="prov-val" style={{ color: "#16a34a" }}>🟢 Sẵn sàng thu hoạch giao ngay</strong>
              </div>
            </div>

            {/* Traceability Link Button */}
            <div style={{ marginTop: "14px" }}>
              <Link
                to={`/traceability?code=${product.batchCode || product._id}`}
                className="btn-open-trace-cert"
              >
                <span>🔍</span> Xem Chứng Thư Truy Xuất Nguồn Gốc Số Của Lô Này ➔
              </Link>
            </div>
          </div>

          {/* Stepper & Add to Cart */}
          <div className="cust-detail-actions-panel">
            <div className="detail-stepper">
              <button
                type="button"
                className="btn-stepper"
                onClick={() => setQuantity(Math.max(1, quantity - 1))}
              >
                -
              </button>
              <span className="stepper-val">{quantity}</span>
              <button
                type="button"
                className="btn-stepper"
                onClick={() => setQuantity(quantity + 1)}
              >
                +
              </button>
            </div>

            <button
              type="button"
              className="btn-detail-add-cart"
              onClick={handleAddToCart}
            >
              🛒 Thêm Vào Giỏ Hàng
            </button>
          </div>

          {addedNotice && (
            <div className="detail-added-alert">
              <span>✓</span> Đã thêm <strong>{quantity} {product.unit}</strong> vào giỏ hàng thành công!
            </div>
          )}

          {/* Storage Guide */}
          <div className="detail-storage-guide">
            <strong>❄️ Hướng dẫn bảo quản & Sử dụng:</strong>
            <p>
              {product.storageGuide ||
                "Bảo quản trong ngăn mát tủ lạnh ở nhiệt độ từ 4°C — 8°C trong túi thoáng khí. Rửa sạch nhẹ nhàng bằng nước mát trước khi chế biến hoặc ăn tươi sống."}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
