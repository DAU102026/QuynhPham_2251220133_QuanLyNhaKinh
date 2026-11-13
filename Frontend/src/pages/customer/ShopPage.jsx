import { useState, useEffect } from "react";
import { Link, useSearchParams } from "react-router-dom";
import api from "../../api/client";
import { useCart } from "../../context/CartContext";
import "./ShopPage.css";

export default function ShopPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [addedId, setAddedId] = useState(null);

  const initialSearch = searchParams.get("q") || "";
  const initialCategory = searchParams.get("category") || "";

  const [searchTerm, setSearchTerm] = useState(initialSearch);
  const [selectedCategory, setSelectedCategory] = useState(initialCategory);
  const [sortBy, setSortBy] = useState("newest"); // 'newest' | 'price_asc' | 'price_desc'

  const { addToCart } = useCart();

  // Tải danh mục
  useEffect(() => {
    const fetchCats = async () => {
      try {
        const res = await api.get("/public/categories");
        if (res.data?.success) {
          setCategories(res.data.data);
        }
      } catch (e) {
        console.error("Failed to load categories", e);
      }
    };
    fetchCats();
  }, []);

  // Tải danh sách sản phẩm
  useEffect(() => {
    const fetchProducts = async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (searchTerm) params.append("search", searchTerm);
        if (selectedCategory) params.append("category", selectedCategory);
        if (sortBy) params.append("sort", sortBy);

        const res = await api.get(`/public/products?${params.toString()}`);
        if (res.data?.success) {
          setProducts(res.data.data);
        }
      } catch (err) {
        console.error("Failed to load products", err);
      } finally {
        setLoading(false);
      }
    };

    fetchProducts();
  }, [searchTerm, selectedCategory, sortBy]);

  const handleCategorySelect = (cat) => {
    setSelectedCategory(cat);
    if (cat) {
      searchParams.set("category", cat);
    } else {
      searchParams.delete("category");
    }
    setSearchParams(searchParams);
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (searchTerm) {
      searchParams.set("q", searchTerm);
    } else {
      searchParams.delete("q");
    }
    setSearchParams(searchParams);
  };

  const handleAddToCart = (product) => {
    addToCart(product, 1);
    setAddedId(product._id);
    setTimeout(() => setAddedId(null), 1500);
  };

  const formatPrice = (val) =>
    new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(val || 0);

  return (
    <div className="cust-shop-page">
      {/* ── 1. SHOP HERO ── */}
      <section className="shop-hero-banner">
        <div className="shop-hero-container">
          <span className="cust-eyebrow" style={{ color: "#a7f3d0" }}>
            CỬA HÀNG NÔNG SẢN THỰC PHẨM SẠCH
          </span>
          <h1>Nông Sản Thu Hoạch Trực Tiếp Từ Luống</h1>
          <p>
            Chọn rau củ quả yêu thích của bạn. Mỗi mẻ nông sản đều được kiểm tra độ an toàn vi sinh
            và truy xuất minh bạch từ nhà kính tới bàn ăn.
          </p>
        </div>
      </section>

      {/* ── 2. CATALOG & FILTER BAR ── */}
      <div className="shop-main-container">
        {/* Filter controls */}
        <div className="shop-filter-bar">
          {/* Search box */}
          <form onSubmit={handleSearchSubmit} className="shop-search-box">
            <span className="search-icon">🔍</span>
            <input
              type="text"
              placeholder="Tìm kiếm rau cải, ớt chuông, cà rốt..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
            {searchTerm && (
              <button
                type="button"
                className="btn-clear-search"
                onClick={() => setSearchTerm("")}
              >
                ✕
              </button>
            )}
          </form>

          {/* Sort dropdown */}
          <div className="shop-sort-box">
            <label>Sắp xếp theo:</label>
            <select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
              <option value="newest">Mới nhất</option>
              <option value="price_asc">Giá: Thấp đến Cao</option>
              <option value="price_desc">Giá: Cao đến Thấp</option>
            </select>
          </div>
        </div>

        {/* Category Pills */}
        <div className="shop-category-pills">
          <button
            type="button"
            className={`cat-pill ${selectedCategory === "" ? "active" : ""}`}
            onClick={() => handleCategorySelect("")}
          >
            Tất cả ({products.length})
          </button>
          {categories.map((c) => (
            <button
              key={c}
              type="button"
              className={`cat-pill ${selectedCategory === c ? "active" : ""}`}
              onClick={() => handleCategorySelect(c)}
            >
              {c}
            </button>
          ))}
        </div>

        {/* ── 3. PRODUCT GRID ── */}
        {loading ? (
          <div className="shop-loading-box">
            <div className="cust-spinner" />
            <p>Đang chuẩn bị danh sách nông sản tươi...</p>
          </div>
        ) : products.length === 0 ? (
          <div className="shop-empty-box">
            <span className="empty-icon">🥬</span>
            <h3>Không tìm thấy nông sản nào phù hợp</h3>
            <p>Vui lòng thử tìm với từ khóa khác hoặc chọn xem tất cả sản phẩm.</p>
            <button
              type="button"
              className="btn-reset-filters"
              onClick={() => {
                setSearchTerm("");
                setSelectedCategory("");
              }}
            >
              Xem lại toàn bộ sản phẩm
            </button>
          </div>
        ) : (
          <div className="shop-products-grid">
            {products.map((p) => (
              <div key={p._id} className="shop-product-card">
                <div className="shop-card-thumb">
                  <Link to={`/shop/${p._id}`}>
                    {p.image ? (
                      <img src={p.image} alt={p.name} className="shop-product-img" />
                    ) : (
                      <div className="shop-product-fallback">🌱</div>
                    )}
                  </Link>

                  {p.originalPrice && p.originalPrice > p.price && (
                    <span className="shop-badge-sale">
                      Giảm {Math.round(((p.originalPrice - p.price) / p.originalPrice) * 100)}%
                    </span>
                  )}
                  <span className="shop-badge-unit">ĐVT: {p.unit}</span>
                </div>

                <div className="shop-card-info">
                  <span className="shop-card-cat">
                    {p.categoryName || (typeof p.category === "object" ? p.category?.name : p.category) || "Nông sản"}
                  </span>
                  <Link to={`/shop/${p._id}`} className="shop-card-title-link">
                    <h3 className="shop-card-name">{p.name}</h3>
                  </Link>

                  <div className="shop-card-pricing">
                    <strong className="shop-price-current">{formatPrice(p.price)}</strong>
                    {p.originalPrice && p.originalPrice > p.price && (
                      <span className="shop-price-old">{formatPrice(p.originalPrice)}</span>
                    )}
                  </div>

                  <div className="shop-card-origin-info">
                    <span>🏡 {p.greenhouse?.name || "Nhà Kính Số 1 (Xuân Thọ)"}</span>
                    {p.batchCode && <span>🏷️ Lô: {p.batchCode}</span>}
                  </div>

                  <div className="shop-card-actions">
                    <button
                      type="button"
                      className={`btn-shop-add-cart ${addedId === p._id ? "added" : ""}`}
                      onClick={() => handleAddToCart(p)}
                    >
                      {addedId === p._id ? "✓ Đã thêm" : "🛒 Thêm Giỏ"}
                    </button>
                    <Link
                      to={`/shop/${p._id}`}
                      className="btn-shop-detail"
                      title="Xem chi tiết & Hướng dẫn bảo quản"
                    >
                      Chi tiết
                    </Link>
                    <Link
                      to={`/traceability?code=${p.batchCode || p._id}`}
                      className="btn-shop-trace"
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
      </div>
    </div>
  );
}
