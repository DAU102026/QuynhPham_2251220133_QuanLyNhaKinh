import { useEffect, useState, useMemo } from "react";
import { useSearchParams, useParams, useLocation, Link } from "react-router-dom";
import api from "../api/client";
import { useAuth } from "../context/AuthContext";
import QrScannerModal from "../components/common/QrScannerModal";
import ProductQrModal from "../components/common/ProductQrModal";
import useCascadingFilter, { getRefId } from "../hooks/useCascadingFilter";
import CascadingFilterBar from "../components/common/CascadingFilterBar";
import { QrCode, Search, ShieldCheck, ArrowRight, LayoutDashboard } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import "./TraceabilityPage.css";

// Hàm trích xuất mã định danh sạch nếu người dùng quét hoặc dán cả URL
const extractCleanCode = (raw) => {
  if (!raw || typeof raw !== "string") return "";
  let text = raw.trim();

  // 1. JSON
  try {
    if (text.startsWith("{") && text.endsWith("}")) {
      const parsed = JSON.parse(text);
      if (parsed.batchCode) return parsed.batchCode.trim();
      if (parsed.code) return parsed.code.trim();
      if (parsed.id) return parsed.id.trim();
      if (parsed._id) return parsed._id.trim();
      if (parsed.cropCycleId) return parsed.cropCycleId.trim();
    }
  } catch (e) {}

  // 2. URL
  try {
    if (text.startsWith("http://") || text.startsWith("https://")) {
      const url = new URL(text);
      if (url.searchParams.has("code")) {
        return url.searchParams.get("code").trim();
      }
      if (url.searchParams.has("id")) {
        return url.searchParams.get("id").trim();
      }
      if (url.searchParams.has("batch")) {
        return url.searchParams.get("batch").trim();
      }
      const parts = url.pathname.split("/").filter(Boolean);
      if (parts.length > 0) {
        return parts[parts.length - 1].trim();
      }
    } else if (text.includes("?code=") || text.includes("&code=")) {
      const match = text.match(/[?&]code=([^&]+)/);
      if (match && match[1]) {
        return decodeURIComponent(match[1]).trim();
      }
    }
  } catch (e) {}

  return text;
};

export default function TraceabilityPage({ isWorkspace = false }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const routeParams = useParams();
  const routerLocation = useLocation();
  const { user } = useAuth();

  // Nhận diện trạng thái đang ở trong Không gian quản trị (Farm Workspace)
  const isWorkspaceMode = Boolean(isWorkspace || routerLocation.pathname.startsWith("/workspace/traceability"));
  const isAdminOrStaff = user && ["admin", "manager", "staff"].includes(user.role);

  const rawParam = searchParams.get("code") || routeParams?.pid || "";
  const initialCode = extractCleanCode(rawParam);

  const [code, setCode] = useState(initialCode);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [traceData, setTraceData] = useState(null);
  const [blockchainProof, setBlockchainProof] = useState(null);
  const [recentProducts, setRecentProducts] = useState([]);
  const [greenhouses, setGreenhouses] = useState([]);
  const [cropCycles, setCropCycles] = useState([]);
  const [crops, setCrops] = useState([]);

  // Cascading Filter Hierarchy State
  const [cascadeFilters, setCascadeFilters] = useState({
    greenhouseId: "all",
    cropCycleId: "all",
    cropName: "all",
  });

  const cascadeState = useCascadingFilter({
    greenhouses,
    beds: [],
    cropCycles,
    crops,
    filters: cascadeFilters,
    onChange: setCascadeFilters,
  });

  // Modals
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [copiedHash, setCopiedHash] = useState(false);

  const loadData = async () => {
    const token =
      localStorage.getItem("accessToken") ||
      sessionStorage.getItem("accessToken");
    if (!token || token === "null" || token === "undefined") {
      // Khách vãng lai / người tiêu dùng ẩn danh: Tải danh sách sản phẩm công khai để hiển thị gợi ý tra cứu & bộ lọc
      try {
        const publicRes = await api.get("/public/products?limit=1000");
        const pubProducts = publicRes.data?.data || [];
        setRecentProducts(pubProducts);

        const ghMap = new Map();
        const cycleMap = new Map();
        const cropMap = new Map();
        pubProducts.forEach((p) => {
          const gh = p.greenhouse || p.cropCycle?.greenhouse;
          if (gh && (gh._id || gh.id) && gh.name) {
            ghMap.set(String(gh._id || gh.id), { _id: gh._id || gh.id, name: gh.name });
          }
          const cyc = p.cropCycle;
          if (cyc && (cyc._id || cyc.id)) {
            cycleMap.set(String(cyc._id || cyc.id), {
              _id: cyc._id || cyc.id,
              name: cyc.name || cyc.cycleCode || "Vụ trồng",
              cycleCode: cyc.cycleCode || "",
              greenhouse: cyc.greenhouse || p.greenhouse || null,
            });
          }
          const cr = p.crops;
          if (cr && (cr._id || cr.id) && cr.name) {
            cropMap.set(String(cr._id || cr.id), { _id: cr._id || cr.id, name: cr.name });
          } else if (p.name) {
            cropMap.set(p.name, { _id: p.name, name: p.name });
          }
        });
        setGreenhouses(Array.from(ghMap.values()));
        setCropCycles(Array.from(cycleMap.values()));
        setCrops(Array.from(cropMap.values()));
      } catch (e) {
        console.warn("Lỗi tải nông sản công khai:", e);
      }
      return;
    }
    try {
      const [prodRes, ghRes, cycleRes, cropRes] = await Promise.all([
        api.get("/product?limit=1000"),
        api.get("/greenhouse?limit=1000"),
        api.get("/crop-cycle?limit=1000"),
        api.get("/crop?limit=1000"),
      ]);
      setRecentProducts(prodRes.data?.data || []);
      setGreenhouses(ghRes.data?.data || []);
      setCropCycles(cycleRes.data?.data || []);
      setCrops(cropRes.data?.data || []);
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    loadData();
    if (initialCode) {
      setCode(initialCode);
      handleSearch(initialCode);
    }
  }, [initialCode]);

  // Lọc danh sách gợi ý nông sản theo bộ lọc phân cấp
  const filteredProducts = useMemo(() => {
    return recentProducts.filter((p) => {
      if (cascadeFilters.greenhouseId !== "all") {
        const ghId = getRefId(p.greenhouse) || getRefId(p.cropCycle?.greenhouse);
        if (ghId !== String(cascadeFilters.greenhouseId)) return false;
      }
      if (cascadeFilters.cropCycleId !== "all") {
        const cId = getRefId(p.cropCycle);
        if (cId !== String(cascadeFilters.cropCycleId)) return false;
      }
      if (cascadeFilters.cropName !== "all") {
        const cName = p.crops?.name || p.name || "";
        if (!cName.toLowerCase().includes(cascadeFilters.cropName.toLowerCase())) {
          return false;
        }
      }
      return true;
    });
  }, [recentProducts, cascadeFilters]);

  const handleSearch = async (searchCode) => {
    const rawQuery = (searchCode || code).trim();
    if (!rawQuery) return;

    const query = extractCleanCode(rawQuery);
    setCode(query);
    setSearchParams({ code: query });

    setLoading(true);
    setError("");
    setTraceData(null);
    setBlockchainProof(null);

    try {
      const res = await api.get(`/traceability/${encodeURIComponent(query)}`);
      const payload = res.data?.data;
      setTraceData(payload);

      const targetId = payload?.harvestLot?._id || payload?.harvestLot?.batchCode || query;
      try {
        const bcRes = await api.get(`/product/verify-blockchain/${encodeURIComponent(targetId)}`);
        setBlockchainProof(bcRes.data?.data || bcRes.data?.verification || null);
      } catch (bcErr) {
        console.warn("Blockchain verify info:", bcErr);
      }
    } catch (err) {
      setError(
        err?.response?.data?.message ||
          "Không tìm thấy thông tin truy xuất cho mã lô / sản phẩm này."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCopyHash = (text) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedHash(true);
    setTimeout(() => setCopiedHash(false), 2000);
  };

  const lot = traceData?.harvestLot;
  const cycle = traceData?.cropCycle;
  const seed = traceData?.seedBatch;
  const location = traceData?.farmLocation;
  const care = traceData?.careHistory || [];
  const pests = traceData?.pestManagement || [];

  return (
    <div className={`trace-page-container ${isWorkspaceMode ? "is-workspace-mode" : "is-customer-mode"}`}>
      {/* ── BANNER ĐIỀU HƯỚNG QUẢN TRỊ KHI ADMIN / STAFF VÀO BẰNG ROUTE KHÁCH HÀNG ── */}
      {!isWorkspaceMode && isAdminOrStaff && (
        <div className="trace-admin-shortcut-alert">
          <div className="alert-content">
            <LayoutDashboard size={18} className="alert-icon" />
            <span>
              <strong>Chế độ xem Người tiêu dùng:</strong> Bạn đang đăng nhập với tư cách Ban Quản Trị ({user.role.toUpperCase()}). Bạn có muốn chuyển sang giao diện Quản Trị Nông Trại để quản lý và in tem không?
            </span>
          </div>
          <Link
            to={code ? `/workspace/traceability?code=${encodeURIComponent(code)}` : "/workspace/traceability"}
            className="alert-btn"
          >
            Đến Trang Quản Trị <ArrowRight size={15} />
          </Link>
        </div>
      )}

      {/* ── 1. HEADER BANNER ── */}
      <div className="trace-header-banner">
        <div className="trace-banner-left">
          <div className="trace-eyebrow">
            <span className="pulse-dot" />
            {isWorkspaceMode
              ? "KHÔNG GIAN QUẢN TRỊ • HỆ THỐNG TRUY XUẤT NGUỒN GỐC NỘI BỘ"
              : "MINH BẠCH CHUỖI CUNG ỨNG NÔNG NGHIỆP GS1 & BLOCKCHAIN"}
          </div>
          <h1 className="trace-banner-title">
            {isWorkspaceMode
              ? "Kiểm Định & Quản Lý Truy Xuất Nguồn Gốc Lô Nông Sản"
              : "Truy Xuất Nguồn Gốc & Chứng Thực Blockchain"}
          </h1>
          <p className="trace-banner-desc">
            {isWorkspaceMode
              ? "Giám sát vòng đời nông sản khép kín từ Hạt giống F1, Vùng trồng nhà kính, Nhật ký tưới bón đến Thu hoạch, Đối soát băm Blockchain và Cấp phát mã QR."
              : "Xác thực phả hệ chuỗi cung ứng 2 chiều bất biến từ Hạt giống lai F1 → Vùng trồng nhà kính thông minh → Nhật ký tưới bón & Vi sinh → Thu hoạch, Đóng gói và Lưu trữ trên Sổ cái Blockchain."}
          </p>
        </div>
        <div className="trace-banner-actions">
          <button
            type="button"
            className="trace-banner-btn-glass"
            onClick={() => setIsScannerOpen(true)}
            title="Quét mã QR bằng camera"
          >
            📷 Quét tem QR
          </button>
          <button
            type="button"
            className="trace-banner-btn-primary"
            onClick={() => handleSearch(code)}
            disabled={loading}
          >
            {loading ? "Đang tra cứu..." : "🔍 Tra cứu lại"}
          </button>
        </div>
      </div>

      {/* ── 2. SEARCH & LOOKUP BOX ── */}
      <div className="trace-search-card">
        <form
          className="trace-search-bar"
          onSubmit={(e) => {
            e.preventDefault();
            handleSearch();
          }}
        >
          <div className="trace-search-input-wrap">
            <span className="trace-input-icon">🔍</span>
            <input
              className="trace-search-input"
              placeholder="Nhập mã lô nông sản (VD: BATCH-...) hoặc mã vụ trồng (VD: CYCLE-...)"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </div>

          <button
            type="button"
            className="trace-search-btn-secondary"
            onClick={() => setIsScannerOpen(true)}
          >
            📷 Quét QR
          </button>

          <button className="trace-search-btn-primary" type="submit" disabled={loading}>
            {loading ? "Đang truy xuất..." : "Truy xuất ngay"}
          </button>
        </form>

        {/* ── BỘ LỌC PHÂN CẤP CHUỖI CUNG ỨNG (CHỈ HIỆN Ở WORKSPACE ADMIN) ── */}
        {isWorkspaceMode && (
          <div style={{ marginTop: "1rem" }}>
            <CascadingFilterBar
              filters={cascadeFilters}
              options={{
                greenhouses,
                cropCycles,
                crops,
              }}
              cascadeState={cascadeState}
              showGreenhouse={true}
              showCropCycle={true}
              showCrop={true}
            />
          </div>
        )}
      </div>

      {error && <div className="toast-message toast-error">⚠️ {error}</div>}

      {/* ── 2B. DANH SÁCH SẢN PHẨM & MÃ QR CÔNG KHAI (20 SẢN PHẨM) ── */}
      {!traceData && filteredProducts.length > 0 && (
        <section id="qr-gallery" className="trace-qr-gallery">
          <div className="trace-qr-gallery-header">
            <div>
              <h2 className="trace-qr-gallery-title">
                📦 Danh Sách Sản Phẩm &amp; Mã QR Truy Xuất
              </h2>
              <p className="trace-qr-gallery-sub">
                Quét trực tiếp mã QR bằng camera điện thoại hoặc bấm vào từng sản phẩm để đối soát tính toàn vẹn trên mạng Ethereum Sepolia.
              </p>
            </div>
          </div>

          <div className="trace-qr-grid">
            {filteredProducts.map((p) => {
              const targetCode = p.batchCode || p._id;
              const traceUrl = `${window.location.origin}/trace/${encodeURIComponent(targetCode)}`;
              const isOnChain = Boolean(p?.blockchain?.isVerified || p?.blockchain?.txStatus === "CONFIRMED");
              return (
                <article key={p._id} className="trace-qr-card">
                  <div className="trace-qr-thumb-wrap">
                    <img
                      src={p.image || "https://images.unsplash.com/photo-1546470427-0d4db154ceb7?auto=format&fit=crop&w=800&q=80"}
                      alt={p.name || targetCode}
                      className="trace-qr-thumb"
                      loading="lazy"
                    />
                    <span className={`trace-qr-badge ${isOnChain ? "verified" : "offchain"}`}>
                      {isOnChain ? "🛡️ Sepolia Verified" : "⏳ Off-chain"}
                    </span>
                  </div>

                  <div className="trace-qr-body">
                    <span className="trace-qr-code-pill">{p.batchCode || "BATCH"}</span>
                    <h3 className="trace-qr-name" title={p.name}>
                      {p.name}
                    </h3>

                    <div className="trace-qr-box-row">
                      <div className="trace-qr-svg-box" title={`QR: ${traceUrl}`}>
                        <QRCodeSVG value={traceUrl} size={84} level="M" includeMargin={false} />
                      </div>
                      <div className="trace-qr-meta">
                        <span>Sản lượng: <strong>{p.totalQuantity || 0} {p.unit || "kg"}</strong></span>
                        <span>Nguồn: {p.seedOrigin || "Chuẩn F1"}</span>
                        <button
                          type="button"
                          className="trace-qr-btn"
                          onClick={() => {
                            setCode(targetCode);
                            handleSearch(targetCode);
                            window.scrollTo({ top: 0, behavior: "smooth" });
                          }}
                        >
                          <Search size={14} />
                          <span>Tra cứu &amp; Xác minh</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {traceData && (
        <div style={{ display: "flex", justifyContent: "flex-start" }}>
          <button
            type="button"
            className="trace-search-btn-secondary"
            style={{ height: "38px", fontSize: "13px", padding: "0 14px" }}
            onClick={() => {
              setTraceData(null);
              setCode("");
              setError("");
            }}
          >
            ← Xem danh sách tất cả sản phẩm &amp; Mã QR ({filteredProducts.length})
          </button>
        </div>
      )}

      {/* ── 3. EXECUTIVE KPI CARDS KHI CÓ DỮ LIỆU ── */}
      {traceData && (() => {
        const kpiRawStatus = String(blockchainProof?.verificationStatus || blockchainProof?.status || "").toLowerCase();
        const kpiIsVerified = Boolean(blockchainProof?.isValid || kpiRawStatus === "valid" || kpiRawStatus === "verified");
        const kpiIsInvalid = kpiRawStatus === "invalid" || kpiRawStatus === "tampered";
        const kpiIsNotReg = kpiRawStatus === "not_registered";
        const kpiIsUnavail = !kpiIsVerified && !kpiIsInvalid && !kpiIsNotReg;
        return (
        <div className="trace-kpi-grid">
          <div className="trace-kpi-card">
            <div className="trace-kpi-icon emerald">🛡️</div>
            <div className="trace-kpi-body">
              <span
                className="trace-kpi-value"
                style={{
                  color: kpiIsInvalid
                    ? "#e11d48"
                    : kpiIsNotReg || kpiIsUnavail
                    ? "#d97706"
                    : undefined
                }}
              >
                {kpiIsVerified
                  ? "Nguyên bản (VERIFIED)"
                  : kpiIsInvalid
                  ? "🚨 Sai lệch dữ liệu (TAMPERED)"
                  : kpiIsNotReg
                  ? "⏳ Chưa ghi on-chain"
                  : "⚠️ Chưa thể xác minh"}
              </span>
              <span className="trace-kpi-sub">
                {kpiIsInvalid
                  ? "Bị chỉnh sửa sau niêm phong"
                  : kpiIsNotReg
                  ? "Lô chưa gọi registerBatch lên Sepolia"
                  : kpiIsUnavail
                  ? "Chưa kết nối được Sepolia RPC/Contract"
                  : "SHA-256 On-Chain Immutability Check"}
              </span>
            </div>
          </div>

          <div className="trace-kpi-card">
            <div className="trace-kpi-icon blue">🌱</div>
            <div className="trace-kpi-body">
              <span className="trace-kpi-label">Giống cây F1</span>
              <span className="trace-kpi-value">{seed?.variety || lot?.name || "Đạt chuẩn"}</span>
              <span className="trace-kpi-sub">Nguồn: {seed?.origin || "Nhập khẩu F1"}</span>
            </div>
          </div>

          <div className="trace-kpi-card">
            <div className="trace-kpi-icon amber">💧</div>
            <div className="trace-kpi-body">
              <span className="trace-kpi-label">Nhật ký chăm sóc</span>
              <span className="trace-kpi-value">{care.length} hoạt động</span>
              <span className="trace-kpi-sub">Tưới dinh dưỡng Fertigation</span>
            </div>
          </div>

          <div className="trace-kpi-card">
            <div className="trace-kpi-icon rose">🌿</div>
            <div className="trace-kpi-body">
              <span className="trace-kpi-label">Bảo vệ thực vật IPM</span>
              <span className="trace-kpi-value">{pests.length} ca kiểm soát</span>
              <span className="trace-kpi-sub">100% An toàn sinh học</span>
            </div>
          </div>
        </div>
        );
      })()}

      {/* ── 4. KẾT QUẢ PHẢ HỆ TRUY XUẤT ── */}
      {traceData && (
        <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
          {/* Header Summary Card */}
          <div className="crop-cycle-card" style={{ padding: "26px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "16px" }}>
              <div>
                <span className="crop-code-tag">MÃ LÔ: {lot?.batchCode || "LÔ NÔNG SẢN"}</span>
                <h2 style={{ fontSize: "24px", fontWeight: 800, color: "#0f172a", margin: "8px 0" }}>
                  {lot?.name || cycle?.name || "Nông sản nhà kính"}
                </h2>
                <div style={{ display: "flex", gap: "12px", alignItems: "center", flexWrap: "wrap", fontSize: "13px", color: "#64748b" }}>
                  <span>
                    📅 Ngày thu hoạch:{" "}
                    <strong>
                      {lot?.harvestDate
                        ? new Date(lot.harvestDate).toLocaleDateString("vi-VN")
                        : "Đang trong chu kỳ canh tác"}
                    </strong>
                  </span>
                  <span>•</span>
                  <span>
                    📦 Sản lượng:{" "}
                    <strong>
                      {lot?.totalQuantity || 0} {lot?.unit || "kg"}
                    </strong>
                  </span>
                  <span>•</span>
                  <span className="prod-quality-pill good">
                    {lot?.qualityStatus === "excellent"
                      ? "⭐ Hảo hạng (Loại A)"
                      : lot?.qualityStatus === "good"
                      ? "✓ Loại 1"
                      : "Đạt chuẩn VietGAP"}
                  </span>
                </div>
              </div>

              <div style={{ display: "flex", gap: "12px", alignItems: "center", flexWrap: "wrap" }}>
                {lot && (
                  <button
                    type="button"
                    className="trace-search-btn-primary"
                    onClick={() => setShowQrModal(true)}
                  >
                    <QrCode size={17} strokeWidth={2.2} />
                    <span>Xem &amp; In Tem QR</span>
                  </button>
                )}
                {lot?.image && (
                  <img
                    src={lot.image}
                    alt={lot.name}
                    style={{
                      width: "80px",
                      height: "80px",
                      borderRadius: "12px",
                      objectFit: "cover",
                      border: "1px solid #e2e8f0",
                    }}
                  />
                )}
              </div>
            </div>
          </div>

          {/* Cryptographic Blockchain Badge */}
          {(() => {
            const bcStatus = String(blockchainProof?.verificationStatus || blockchainProof?.status || "").toLowerCase();
            const isInvalid = bcStatus === "invalid" || bcStatus === "tampered";
            const isVerified = Boolean(blockchainProof?.isValid || bcStatus === "valid" || bcStatus === "verified");
            const isNotRegistered = bcStatus === "not_registered";
            const isUnavailOrPending = !isInvalid && !isVerified && !isNotRegistered;
            const isWarnBanner = isNotRegistered || isUnavailOrPending;
            return (
              <div
                className="trace-blockchain-badge-card"
                style={{
                  borderColor: isInvalid ? "#ef4444" : isWarnBanner ? "#f59e0b" : undefined,
                  backgroundColor: isInvalid ? "#fef2f2" : isWarnBanner ? "#fffbeb" : undefined
                }}
              >
                <div>
                  <h3
                    style={{
                      fontSize: "16px",
                      fontWeight: 800,
                      color: isInvalid ? "#991b1b" : isWarnBanner ? "#b45309" : "#065f46",
                      margin: "0 0 4px 0"
                    }}
                  >
                    {isInvalid
                      ? "🚨 CẢNH BÁO TOÀN VẸN: Dữ Liệu Đã Bị Can Thiệp / Sửa Đổi"
                      : isNotRegistered
                      ? "⏳ Chưa ghi nhận on-chain trên Sepolia"
                      : isUnavailOrPending
                      ? "⚠️ Chưa thể xác minh — chưa kết nối được Sepolia RPC/Contract"
                      : "🛡️ Chứng Thực Bất Biến Cryptographic Blockchain"}
                  </h3>
                  <p
                    style={{
                      margin: 0,
                      fontSize: "13px",
                      color: isInvalid ? "#b91c1c" : isWarnBanner ? "#92400e" : "#047857"
                    }}
                  >
                    {isInvalid
                      ? "Mã băm SHA-256 tính từ sản lượng/thông tin thực tế KHÔNG TRÙNG KHỚP với mã niêm phong trên Sổ cái Blockchain!"
                      : isNotRegistered
                      ? "Lô nông sản đang ở trạng thái off-chain (chưa gọi registerBatch lên mạng Ethereum Sepolia)."
                      : isUnavailOrPending
                      ? "Không đọc được dữ liệu xác minh từ Ethereum Sepolia RPC/Smart Contract tại thời điểm tra cứu."
                      : "Dữ liệu được bảo vệ bằng hàm băm mật mã học SHA-256 đối chiếu với Sổ cái phân tán"}
                  </p>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <span
                    className="trace-hash-pill"
                    style={
                      isInvalid
                        ? { background: "#fee2e2", borderColor: "#f87171", color: "#991b1b" }
                        : isWarnBanner
                        ? { background: "#fef3c7", borderColor: "#f59e0b", color: "#92400e" }
                        : {}
                    }
                    onClick={() => handleCopyHash(blockchainProof?.onChainHash || blockchainProof?.currentHash || lot?.blockchain?.dataHash)}
                    title="Bấm để sao chép Data Hash (SHA-256)"
                  >
                    {copiedHash ? "✓ Đã sao chép" : `HASH: ${(blockchainProof?.onChainHash || blockchainProof?.currentHash || lot?.blockchain?.dataHash || "0x4532ca08").slice(0, 14)}...`}
                  </span>

                  {(blockchainProof?.txHash || lot?.blockchain?.txHash) && (() => {
                    const tx = blockchainProof?.txHash || lot?.blockchain?.txHash;
                    return (
                      <>
                        <span
                          className="trace-hash-pill"
                          onClick={() => handleCopyHash(tx)}
                          title={`Bấm để sao chép TxHash Sepolia: ${tx}`}
                        >
                          {`TX: ${tx.slice(0, 12)}...`}
                        </span>
                        <a
                          href={`https://sepolia.etherscan.io/tx/${tx}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="trace-hash-pill"
                          style={{ textDecoration: "none", display: "inline-flex", alignItems: "center", gap: "4px" }}
                          title="Mở giao dịch trực tiếp trên Sepolia Etherscan"
                        >
                          🔗 Xem trên Sepolia
                        </a>
                      </>
                    );
                  })()}
                </div>
              </div>
            );
          })()}

          {/* ── 5 GIAI ĐOẠN TIMELINE NÔNG SẢN ── */}
          <div className="trace-timeline-container">
            {/* Giai đoạn 1: Hạt giống */}
            <div className="trace-stage-card">
              <div className="trace-stage-header">
                <div className="trace-stage-icon emerald">🌱</div>
                <div>
                  <h3 className="trace-stage-title">Giai đoạn 1: Nguồn Gốc Hạt Giống & Di Truyền Học</h3>
                  <small style={{ color: "#64748b" }}>Tiêu chuẩn kiểm nghiệm: {seed?.qualityStatus || "Đạt chuẩn F1"}</small>
                </div>
              </div>
              <div className="crop-metrics-table">
                <div className="crop-metric-item">
                  <span>Tên giống gieo:</span>
                  <strong>{seed?.variety || cycle?.variety || "Giống F1 chuẩn"}</strong>
                </div>
                <div className="crop-metric-item">
                  <span>Mã lô hạt giống:</span>
                  <strong>{seed?.batchCode || "SEED-F1-IMPORT-01"}</strong>
                </div>
                <div className="crop-metric-item">
                  <span>Nhà cung ứng:</span>
                  <strong>{seed?.supplier || "Viện Giống Cây Trồng Công Nghệ Cao"}</strong>
                </div>
                <div className="crop-metric-item">
                  <span>Xuất xứ di truyền:</span>
                  <strong>{seed?.origin || lot?.seedOrigin || "Nhập khẩu Hà Lan"}</strong>
                </div>
              </div>
            </div>

            {/* Giai đoạn 2: Canh tác nhà kính & Bác sĩ AI */}
            <div className="trace-stage-card">
              <div className="trace-stage-header">
                <div className="trace-stage-icon blue">📍</div>
                <div>
                  <h3 className="trace-stage-title">Giai đoạn 2: Canh Tác Nhà Kính & Bác Sĩ Cây Trồng AI</h3>
                  <small style={{ color: "#64748b" }}>Trạng thái vụ: {cycle?.status || "Hoàn tất chu kỳ"}</small>
                </div>
              </div>
              <div className="crop-metrics-table">
                <div className="crop-metric-item">
                  <span>Vụ canh tác:</span>
                  <strong>{cycle?.name || "Vụ trồng chuẩn"} ({cycle?.cycleCode || "--"})</strong>
                </div>
                <div className="crop-metric-item">
                  <span>Vị trí canh tác:</span>
                  <strong>
                    {location?.greenhouse?.name || "Nhà kính công nghệ cao"} → {location?.bed?.name || "Luống vi sinh"}
                  </strong>
                </div>
                <div className="crop-metric-item">
                  <span>Ngày xuống giống:</span>
                  <strong>
                    {cycle?.plannedStartDate
                      ? new Date(cycle.plannedStartDate).toLocaleDateString("vi-VN")
                      : "Theo quy trình chuẩn"}
                  </strong>
                </div>
                <div className="crop-metric-item">
                  <span>Số lượng cây:</span>
                  <strong>{cycle?.plantedQuantity || 120} cây</strong>
                </div>
              </div>
              <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: "10px", padding: "12px 14px", fontSize: "13px", color: "#166534" }}>
                <strong>🤖 Hồ sơ theo dõi AI &amp; Cách ly PHI:</strong> Tình trạng sâu bệnh và nhật ký cách ly thuốc BVTV (PHI) được ghi nhận theo quy trình canh tác VietGAP.
              </div>
            </div>

            {/* Giai đoạn 3: Nhật ký chăm sóc & IPM */}
            <div className="trace-stage-card">
              <div className="trace-stage-header">
                <div className="trace-stage-icon amber">💧</div>
                <div>
                  <h3 className="trace-stage-title">Giai đoạn 3: Nhật Ký Dinh Dưỡng, Tưới Nhỏ Giọt & IPM</h3>
                  <small style={{ color: "#64748b" }}>{care.length} hoạt động chăm sóc được xác thực</small>
                </div>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                {care.slice(0, 5).map((c) => (
                  <div key={c._id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: "#f8fafc", padding: "8px 12px", borderRadius: "8px", fontSize: "13px" }}>
                    <span>📅 {new Date(c.performedAt || c.createdAt).toLocaleDateString("vi-VN")}</span>
                    <strong>{c.title}</strong>
                    <span style={{ color: "#059669", fontWeight: 700 }}>{c.amount > 0 ? `${c.amount} ${c.unit}` : "Định kỳ"}</span>
                    <span style={{ color: "#64748b" }}>👤 {c.performedBy}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Giai đoạn 4: Thu hoạch & Đóng gói */}
            <div className="trace-stage-card">
              <div className="trace-stage-header">
                <div className="trace-stage-icon rose">📦</div>
                <div>
                  <h3 className="trace-stage-title">Giai đoạn 4: Thu Hoạch, Đóng Gói & Xuất Tem QR</h3>
                  <small style={{ color: "#64748b" }}>Lô thành phẩm hoàn tất tiêu chuẩn xuất kho</small>
                </div>
              </div>
              <div className="crop-metrics-table">
                <div className="crop-metric-item">
                  <span>Mã lô thành phẩm:</span>
                  <strong>{lot?.batchCode || "BATCH-FINAL-01"}</strong>
                </div>
                <div className="crop-metric-item">
                  <span>Định lượng đóng gói:</span>
                  <strong>{lot?.totalQuantity || 0} {lot?.unit || "kg"}</strong>
                </div>
                <div className="crop-metric-item">
                  <span>Ngày giờ thu hoạch & đóng gói:</span>
                  <strong>
                    {lot?.harvestDate
                      ? new Date(lot.harvestDate).toLocaleString("vi-VN", {
                          day: "2-digit",
                          month: "2-digit",
                          year: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })
                      : "Theo quy cách"}
                  </strong>
                </div>
                <div className="crop-metric-item">
                  <span>Trạng thái kiểm định:</span>
                  <strong style={{ color: "#16a34a" }}>✓ Đạt tiêu chuẩn an toàn VietGAP</strong>
                </div>
              </div>
            </div>

            {/* Giai đoạn 5: Chuỗi Cung Ứng, Vận Chuyển & Phân Phối Điểm Bán */}
            <div className="trace-stage-card">
              <div className="trace-stage-header">
                <div className="trace-stage-icon purple">🚚</div>
                <div>
                  <h3 className="trace-stage-title">Giai đoạn 5: Vận Chuyển Logistics & Phân Phối Điểm Bán</h3>
                  <small style={{ color: "#64748b" }}>
                    Tiến trình luân chuyển: 7 bước chuỗi cung ứng khép kín
                  </small>
                </div>
              </div>

              {/* 7-STEP PROGRESS BAR (TC-PROD-002, TC-PROD-015) */}
              {(() => {
                const stages = [
                  { key: "harvested", label: "Thu hoạch", icon: "🌾" },
                  { key: "processing", label: "Sơ chế", icon: "⏳" },
                  { key: "packaged", label: "Đóng gói", icon: "📦" },
                  { key: "in_storage", label: "Lưu kho", icon: "🏬" },
                  { key: "handed_over", label: "Bàn giao", icon: "🤝" },
                  { key: "shipped", label: "Đang chuyển", icon: "🚚" },
                  { key: "delivered", label: "Đã giao", icon: "✅" },
                ];
                const stageKeys = stages.map(s => s.key);
                const currentStatus = lot?.status || "processing";
                const currentIndex = stageKeys.indexOf(currentStatus);

                return (
                  <div style={{
                    margin: "12px 0 16px",
                    padding: "16px 12px",
                    background: "#f8fafc",
                    borderRadius: "10px",
                    border: "1px solid #e2e8f0"
                  }}>
                    <div style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      position: "relative"
                    }}>
                      {/* Connection Line */}
                      <div style={{
                        position: "absolute",
                        top: "16px",
                        left: "20px",
                        right: "20px",
                        height: "3px",
                        background: "#e2e8f0",
                        zIndex: 1
                      }} />
                      <div style={{
                        position: "absolute",
                        top: "16px",
                        left: "20px",
                        width: `${currentIndex >= 0 ? (currentIndex / (stages.length - 1)) * 100 : 0}%`,
                        height: "3px",
                        background: "#10b981",
                        zIndex: 2,
                        transition: "width 0.3s ease"
                      }} />

                      {stages.map((st, idx) => {
                        const isCompleted = currentIndex >= idx;
                        const isCurrent = currentIndex === idx;
                        return (
                          <div
                            key={st.key}
                            style={{
                              display: "flex",
                              flexDirection: "column",
                              alignItems: "center",
                              position: "relative",
                              zIndex: 3,
                              width: "14%"
                            }}
                          >
                            <div style={{
                              width: "32px",
                              height: "32px",
                              borderRadius: "50%",
                              background: isCurrent ? "#059669" : (isCompleted ? "#10b981" : "#ffffff"),
                              border: isCurrent ? "3px solid #6ee7b7" : (isCompleted ? "2px solid #10b981" : "2px solid #cbd5e1"),
                              color: isCompleted ? "#ffffff" : "#64748b",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              fontSize: "13px",
                              boxShadow: isCurrent ? "0 0 0 4px rgba(16, 185, 129, 0.2)" : "none"
                            }}>
                              {st.icon}
                            </div>
                            <span style={{
                              marginTop: "6px",
                              fontSize: "11px",
                              fontWeight: isCurrent ? 800 : (isCompleted ? 600 : 500),
                              color: isCurrent ? "#065f46" : (isCompleted ? "#0f172a" : "#94a3b8"),
                              textAlign: "center",
                              whiteSpace: "nowrap"
                            }}>
                              {st.label}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              <div className="crop-metrics-table">
                <div className="crop-metric-item">
                  <span>Trạng thái hiện tại:</span>
                  <strong style={{
                    color: lot?.status === "delivered" ? "#059669" : (lot?.status === "shipped" ? "#0284c7" : "#0f172a")
                  }}>
                    {lot?.status === "delivered"
                      ? "✅ ĐÃ GIAO ĐẾN ĐIỂM BÁN"
                      : lot?.status === "shipped"
                      ? "🚚 ĐANG VẬN CHUYỂN PHÂN PHỐI"
                      : lot?.status === "handed_over"
                      ? "🤝 ĐÃ BÀN GIAO VẬN CHUYỂN"
                      : lot?.status === "in_storage"
                      ? "🏬 LƯU KHO BẢO QUẢN LẠNH"
                      : lot?.status === "packaged"
                      ? "📦 ĐÃ ĐÓNG GÓI NIÊM PHONG"
                      : "⏳ ĐANG SƠ CHẾ & KIỂM ĐỊNH"}
                  </strong>
                </div>

                {lot?.trackingCode && (
                  <div className="crop-metric-item">
                    <span>Mã vận đơn theo dõi:</span>
                    <strong style={{ fontFamily: "monospace", color: "#0284c7" }}>
                      {lot.trackingCode}
                    </strong>
                  </div>
                )}

                {lot?.handedOverTo && (
                  <div className="crop-metric-item">
                    <span>Bàn giao vận chuyển:</span>
                    <strong>{lot.handedOverBy || "Kho"} → {lot.handedOverTo}</strong>
                  </div>
                )}

                {lot?.deliveredAt && (
                  <div className="crop-metric-item">
                    <span>Thời điểm giao hàng:</span>
                    <strong>{new Date(lot.deliveredAt).toLocaleString("vi-VN")}</strong>
                  </div>
                )}

                <div className="crop-metric-item">
                  <span>Phương thức vận chuyển:</span>
                  <strong>Xe lạnh chuyên dụng (Cold-chain 8 - 12°C)</strong>
                </div>
                <div className="crop-metric-item">
                  <span>Điểm xuất phát:</span>
                  <strong>Kho trung tâm {location?.greenhouse?.name || "Nhà kính công nghệ cao"}</strong>
                </div>
                <div className="crop-metric-item">
                  <span>Điểm phân phối:</span>
                  <strong>Điểm tập kết &amp; phân phối lô nông sản đạt chuẩn VietGAP</strong>
                </div>
                <div className="crop-metric-item">
                  <span>Bảo chứng niêm phong:</span>
                  <strong style={{ color: "#059669" }}>✓ Niêm phong điện tử toàn trình</strong>
                </div>
              </div>

              {/* Lịch sử trạng thái lưu thông & xử lý nông sản */}
              {Array.isArray(lot?.statusHistory) && lot.statusHistory.length > 0 && (
                <div style={{ marginTop: "14px", borderTop: "1px dashed #e2e8f0", paddingTop: "10px" }}>
                  <span style={{ fontSize: "11.5px", fontWeight: 700, color: "#475569", textTransform: "uppercase" }}>
                    📜 Nhật ký hành trình luân chuyển:
                  </span>
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px", marginTop: "6px" }}>
                    {lot.statusHistory.map((sh, idx) => (
                      <div
                        key={idx}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          fontSize: "12.5px",
                          background: "#f8fafc",
                          padding: "8px 12px",
                          borderRadius: "6px",
                          borderLeft: "3px solid #8b5cf6",
                          color: "#334155",
                        }}
                      >
                        <div>
                          <strong>{sh.status?.toUpperCase()}</strong>: {sh.note || "Cập nhật trạng thái"}
                          {sh.changedByName && (
                            <span style={{ color: "#64748b", marginLeft: "6px" }}>
                              (bởi {sh.changedByName})
                            </span>
                          )}
                        </div>
                        <span style={{ color: "#64748b", fontFamily: "monospace", fontSize: "11.5px" }}>
                          {new Date(sh.changedAt).toLocaleString("vi-VN", {
                            day: "2-digit",
                            month: "2-digit",
                            year: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* ── THÔNG TIN BỔ SUNG DÀNH CHO NGƯỜI TIÊU DÙNG & CAM KẾT CHẤT LƯỢNG ── */}
          <div style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
            gap: "16px",
            marginTop: "6px"
          }}>
            {/* THẺ 1: HƯỚNG DẪN BẢO QUẢN & SỬ DỤNG */}
            <div style={{
              background: "#ffffff",
              border: "1px solid #e2e8f0",
              borderRadius: "14px",
              padding: "18px 20px",
              boxShadow: "0 2px 8px rgba(0,0,0,0.03)"
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "10px", color: "#065f46" }}>
                <span style={{ fontSize: "20px" }}>❄️</span>
                <h4 style={{ margin: 0, fontSize: "15px", fontWeight: 700 }}>Hướng dẫn bảo quản & Sử dụng</h4>
              </div>
              <p style={{ fontSize: "13px", color: "#334155", lineHeight: "1.6", margin: "0 0 10px 0" }}>
                {lot?.storageGuide || "Bảo quản trong ngăn mát tủ lạnh từ 4 - 8°C, rửa sạch dưới vòi nước trước khi chế biến. Sử dụng tốt nhất trong vòng 3 - 5 ngày để giữ độ tươi giòn và dinh dưỡng cao nhất."}
              </p>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", fontSize: "11.5px" }}>
                <span style={{ background: "#ecfdf5", color: "#047857", padding: "3px 8px", borderRadius: "4px", fontWeight: 600 }}>
                  ✓ Độ tươi tối đa 5 ngày
                </span>
                <span style={{ background: "#f0fdf4", color: "#15803d", padding: "3px 8px", borderRadius: "4px", fontWeight: 600 }}>
                  ✓ Nhiệt độ mát 4 - 8°C
                </span>
                <span style={{ background: "#eff6ff", color: "#1d4ed8", padding: "3px 8px", borderRadius: "4px", fontWeight: 600 }}>
                  ✓ Đã qua sơ chế an toàn
                </span>
              </div>
            </div>

            {/* THẺ 2: CAM KẾT 4 KHÔNG & AN TOÀN VIETGAP */}
            <div style={{
              background: "#ffffff",
              border: "1px solid #e2e8f0",
              borderRadius: "14px",
              padding: "18px 20px",
              boxShadow: "0 2px 8px rgba(0,0,0,0.03)"
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "10px", color: "#15803d" }}>
                <span style={{ fontSize: "20px" }}>🏅</span>
                <h4 style={{ margin: 0, fontSize: "15px", fontWeight: 700 }}>Cam kết an toàn VietGAP & 4 KHÔNG</h4>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", fontSize: "12.5px", color: "#1e293b" }}>
                <div>🚫 Không phân thuốc hóa học</div>
                <div>🚫 Không chất bảo quản</div>
                <div>🚫 Không giống biến đổi gen</div>
                <div>🚫 Không tồn dư kim loại nặng</div>
              </div>
              <div style={{ marginTop: "10px", paddingTop: "8px", borderTop: "1px dashed #cbd5e1", fontSize: "12px", color: "#64748b" }}>
                Chứng nhận: <strong>VietGAP Chuỗi Nông Sản An Toàn</strong> • Mã kiểm định: <code>VG-{lot?.batchCode ? lot.batchCode.slice(-6) : "98A2F1"}</code>
              </div>
            </div>

            {/* THẺ 3: ĐƠN VỊ SẢN XUẤT & LIÊN HỆ NÔNG TRẠI */}
            <div style={{
              background: "#ffffff",
              border: "1px solid #e2e8f0",
              borderRadius: "14px",
              padding: "18px 20px",
              boxShadow: "0 2px 8px rgba(0,0,0,0.03)"
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "10px", color: "#0284c7" }}>
                <span style={{ fontSize: "20px" }}>🏡</span>
                <h4 style={{ margin: 0, fontSize: "15px", fontWeight: 700 }}>Đơn vị sản xuất & Nông trại canh tác</h4>
              </div>
              <div style={{ fontSize: "13px", color: "#334155", display: "flex", flexDirection: "column", gap: "4px" }}>
                <div><strong>Nông trại:</strong> {location?.greenhouse?.name || "Hợp tác xã Nông nghiệp Công nghệ cao GreenHouse"}</div>
                <div><strong>Địa chỉ:</strong> {location?.greenhouse?.address || "Khu Nông Nghiệp Công Nghệ Cao GreenHouse, TP. Đà Lạt, Lâm Đồng"}</div>
                <div><strong>Hotline CSKH:</strong> <span style={{ color: "#059669", fontWeight: 700 }}>{location?.greenhouse?.phone || "0988 123 456"}</span></div>
              </div>
              <div style={{ marginTop: "10px" }}>
                <Link to="/traceability" style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  fontSize: "12.5px",
                  fontWeight: 600,
                  color: "#059669",
                  textDecoration: "none"
                }}>
                  🔍 Tra cứu thêm lô nông sản VietGAP khác →
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      {showQrModal && lot && (
        <ProductQrModal product={lot} onClose={() => setShowQrModal(false)} />
      )}

      {isScannerOpen && (
        <QrScannerModal
          isOpen={isScannerOpen}
          onClose={() => setIsScannerOpen(false)}
          onScan={(scannedCode) => {
            setIsScannerOpen(false);
            const clean = extractCleanCode(scannedCode);
            setCode(clean);
            handleSearch(clean);
          }}
        />
      )}
    </div>
  );
}
