import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import api from "../api/client";
import useRealtime from "../hooks/useRealtime";
import QrScannerModal from "../components/common/QrScannerModal";
import "./HomePage.css";

// Định dạng ngày hiện tại tiếng Việt
const todayLabel = new Intl.DateTimeFormat("vi-VN", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
}).format(new Date());

// Nhãn và tiến độ 6 giai đoạn sinh trưởng
const STAGE_LABELS = {
  gieo_uom: "Gieo / Ươm",
  cay_con: "Cây con",
  phat_trien: "Phát triển thân lá",
  ra_hoa: "Ra hoa",
  dau_qua: "Đậu quả",
  thu_hoach: "Thu hoạch",
};

const STAGE_PROGRESS = {
  gieo_uom: 16,
  cay_con: 33,
  phat_trien: 50,
  ra_hoa: 68,
  dau_qua: 84,
  thu_hoach: 100,
};

// Loại công việc chăm sóc
const TASK_TYPE_MAP = {
  tuoi_nuoc: { label: "Tưới nước", icon: "💧" },
  bon_phan: { label: "Bón phân", icon: "🧪" },
  phun_thuoc: { label: "Phòng sâu bệnh", icon: "🛡️" },
  tia_canh: { label: "Tỉa cành", icon: "✂️" },
  lam_gian: { label: "Làm giàn", icon: "🎋" },
  ve_sinh: { label: "Vệ sinh", icon: "🧹" },
  kiem_tra: { label: "Khám bệnh AI", icon: "🩺" },
  khac: { label: "Chăm sóc", icon: "🌱" },
};

// Trích xuất mã sạch nếu người dùng quét hoặc dán URL
const extractCleanCode = (raw) => {
  if (!raw || typeof raw !== "string") return "";
  let text = raw.trim();
  try {
    if (text.startsWith("http://") || text.startsWith("https://")) {
      const url = new URL(text);
      if (url.searchParams.has("code")) {
        return url.searchParams.get("code").trim();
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
  } catch (e) {
    // ignore
  }
  return text;
};

export default function HomePage() {
  const navigate = useNavigate();

  // Metrics KPI
  const [metrics, setMetrics] = useState({
    greenhouses: 0,
    cages: 0,
    beds: 0,
    activeCycles: 0,
    activeAlerts: 0,
    products: 0,
    recentCareCount: 0,
  });

  const [sensor, setSensor] = useState(null);
  const [alerts, setAlerts] = useState([]);
  const [recentCare, setRecentCare] = useState([]);
  const [activeCropCycles, setActiveCropCycles] = useState([]);
  const [traceSearch, setTraceSearch] = useState("");
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [loading, setLoading] = useState(true);

  const loadDashboardData = async (isInitial = false) => {
    try {
      if (isInitial) setLoading(true);
      const isSilent = !isInitial;
      const [
        ghRes,
        cageRes,
        bedRes,
        cycleRes,
        alertRes,
        prodRes,
        sensorRes,
        careRes,
      ] = await Promise.all([
        api.get("/greenhouse", { silent: isSilent }),
        api.get("/greenhousecage?limit=1", { silent: isSilent }),
        api.get("/bed?limit=1", { silent: isSilent }),
        api.get("/crop-cycle?status=ACTIVE&limit=4", { silent: isSilent }),
        api.get("/alert?status=active&limit=4", { silent: isSilent }),
        api.get("/product?limit=1", { silent: isSilent }),
        api.get("/sensor/latest", { silent: isSilent }),
        api.get("/care-task?limit=6", { silent: isSilent }),
      ]);

      setMetrics({
        greenhouses: ghRes.data?.data?.length ?? 0,
        cages: cageRes.data?.totalCount ?? cageRes.data?.data?.length ?? 0,
        beds: bedRes.data?.totalCount ?? bedRes.data?.data?.length ?? 0,
        activeCycles: cycleRes.data?.totalCount ?? cycleRes.data?.data?.length ?? 0,
        activeAlerts: alertRes.data?.unreadCount ?? alertRes.data?.data?.length ?? 0,
        products: prodRes.data?.totalCount ?? prodRes.data?.data?.length ?? 0,
        recentCareCount: careRes.data?.totalCount ?? careRes.data?.data?.length ?? 0,
      });

      if (sensorRes.data?.data) {
        setSensor(sensorRes.data.data);
      }
      setAlerts((alertRes.data?.data || []).slice(0, 4));
      setActiveCropCycles((cycleRes.data?.data || []).slice(0, 4));
      setRecentCare(careRes.data?.data || []);
    } catch (error) {
      console.error("Lỗi khi tải dữ liệu trang chủ:", error);
    } finally {
      if (isInitial) setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboardData(true);
  }, []);
  useRealtime(() => loadDashboardData(false));

  const handleTraceSubmit = (e) => {
    e?.preventDefault();
    const clean = extractCleanCode(traceSearch);
    if (clean) {
      navigate(`/workspace/traceability?code=${encodeURIComponent(clean)}`);
    }
  };

  const handleScanSuccess = (scannedCode) => {
    setIsScannerOpen(false);
    const clean = extractCleanCode(scannedCode);
    if (clean) {
      setTraceSearch(clean);
      navigate(`/workspace/traceability?code=${encodeURIComponent(clean)}`);
    }
  };

  // Tính toán trạng thái các thông số cảm biến
  const getTempStatus = (temp) => {
    if (temp == null) return { text: "Chưa có đo", cls: "normal" };
    if (temp > 35) return { text: "Nhiệt độ cao", cls: "warning" };
    if (temp < 15) return { text: "Nhiệt độ thấp", cls: "warning" };
    return { text: "Tối ưu", cls: "optimal" };
  };

  const getHumidityStatus = (hum) => {
    if (hum == null) return { text: "Chưa có đo", cls: "normal" };
    if (hum > 88) return { text: "Độ ẩm cao", cls: "warning" };
    if (hum < 50) return { text: "Độ ẩm thấp", cls: "warning" };
    return { text: "Cân bằng", cls: "optimal" };
  };

  const getSoilStatus = (soil) => {
    if (soil == null) return { text: "Chưa có đo", cls: "normal" };
    if (soil < 40) return { text: "Cần tưới nước", cls: "warning" };
    if (soil > 85) return { text: "Dư thừa ẩm", cls: "warning" };
    return { text: "Độ ẩm tốt", cls: "optimal" };
  };

  return (
    <div className="home-dashboard-container">
      {/* ── 1. SIGNATURE HERO BANNER ── */}
      <section className="home-hero-banner">
        <div className="home-banner-left">
          <div className="home-eyebrow">
            <span className="pulse-dot" />
            <span>HỆ THỐNG ĐIỀU HÀNH NÔNG NGHIỆP THÔNG MINH GREENHOUSE V2</span>
          </div>
          <h1 className="home-banner-title">
            Quản trị Vụ mùa, Cảm biến IoT
            <br />
            & Minh bạch Nguồn gốc Nông sản
          </h1>
          <p className="home-banner-desc">
            Chu trình canh tác tự động khép kín: Quản lý lồng luống → Lập kế hoạch vụ trồng →
            Nhật ký chăm sóc & Khám bệnh AI → Giám sát môi trường thời gian thực → Thu hoạch & Truy xuất Blockchain.
          </p>
        </div>

        {/* Hộp tra cứu & Quét QR siêu tốc trên Banner */}
        <div className="home-banner-trace-box">
          <div className="home-trace-title">
            <span>🔍 TRUY XUẤT NGUỒN GỐC NHANH</span>
            <small style={{ color: "#e2e8f0", textTransform: "none" }}>{todayLabel}</small>
          </div>
          <form onSubmit={handleTraceSubmit} className="home-trace-form">
            <input
              className="home-trace-input"
              placeholder="Nhập mã lô hoặc quét QR..."
              value={traceSearch}
              onChange={(e) => setTraceSearch(e.target.value)}
            />
            <button
              type="button"
              className="home-trace-btn-qr"
              onClick={() => setIsScannerOpen(true)}
              title="Mở camera quét mã QR"
            >
              📷
            </button>
            <button type="submit" className="home-trace-btn-submit">
              Tra cứu ↗
            </button>
          </form>
        </div>
      </section>

      {/* ── 2. LƯỚI 5 THẺ KPI TOÀN CẢNH (EXECUTIVE METRIC GRID) ── */}
      <section className="home-kpi-grid">
        <Link to="/greenhouses" className="home-kpi-card" title="Xem cơ sở nhà kính & luống">
          <div className="home-kpi-icon emerald">🏛️</div>
          <div className="home-kpi-body">
            <span className="home-kpi-label">Hạ tầng canh tác</span>
            <span className="home-kpi-value">{metrics.greenhouses}</span>
            <span className="home-kpi-sub">
              {metrics.cages} lồng · {metrics.beds} luống
            </span>
          </div>
        </Link>

        <Link to="/crop-cycles" className="home-kpi-card" title="Xem danh sách vụ trồng">
          <div className="home-kpi-icon blue">🌱</div>
          <div className="home-kpi-body">
            <span className="home-kpi-label">Vụ trồng đang chạy</span>
            <span className="home-kpi-value" style={{ color: "#2563eb" }}>
              {metrics.activeCycles}
            </span>
            <span className="home-kpi-sub">Đang sinh trưởng thực địa</span>
          </div>
        </Link>

        <Link to="/products" className="home-kpi-card" title="Xem kho sản phẩm thành phẩm">
          <div className="home-kpi-icon amber">📦</div>
          <div className="home-kpi-body">
            <span className="home-kpi-label">Kho lô sản phẩm</span>
            <span className="home-kpi-value" style={{ color: "#d97706" }}>
              {metrics.products}
            </span>
            <span className="home-kpi-sub">Đã thu hoạch & đóng tem QR</span>
          </div>
        </Link>

        <Link to="/environment" className="home-kpi-card" title="Xem trung tâm cảnh báo">
          <div className="home-kpi-icon rose">🚨</div>
          <div className="home-kpi-body">
            <span className="home-kpi-label">Cảnh báo sự cố</span>
            <span
              className={`home-kpi-value ${metrics.activeAlerts > 0 ? "alert-danger" : ""}`}
            >
              {metrics.activeAlerts}
            </span>
            <span className="home-kpi-sub">
              {metrics.activeAlerts > 0 ? "Cần xử lý khẩn cấp!" : "Mọi chỉ số an toàn"}
            </span>
          </div>
        </Link>

        <Link to="/care" className="home-kpi-card" title="Xem nhật ký chăm sóc">
          <div className="home-kpi-icon indigo">💧</div>
          <div className="home-kpi-body">
            <span className="home-kpi-label">Nhật ký chăm sóc</span>
            <span className="home-kpi-value" style={{ color: "#4f46e5" }}>
              {metrics.recentCareCount}
            </span>
            <span className="home-kpi-sub">Lượt tưới, phân bón & IPM</span>
          </div>
        </Link>
      </section>

      {/* ── 3. DẢI CẢM BIẾN IOT THỜI GIAN THỰC (LIVE IOT SENSOR DIAL STRIP) ── */}
      <section className="home-sensor-strip-card">
        <div className="home-sensor-header">
          <div className="home-sensor-title-left">
            <span className="home-live-tag">
              <span className="dot" /> DỮ LIỆU IOT TRỰC TUYẾN
            </span>
            <h3>Môi trường vi khí hậu nhà kính</h3>
          </div>
          <Link to="/environment" className="home-sensor-link">
            Mở Trung tâm Giám sát Môi trường & IoT <span>→</span>
          </Link>
        </div>

        <div className="home-sensor-dials-grid">
          {/* Nhiệt độ */}
          <div className="home-sensor-dial">
            <div className="home-dial-top">
              <span className="home-dial-name">🌡️ Nhiệt độ không khí</span>
              <span className={`home-dial-status-pill ${getTempStatus(sensor?.temperature).cls}`}>
                {getTempStatus(sensor?.temperature).text}
              </span>
            </div>
            <div className="home-dial-val-wrap">
              <span className="home-dial-num">
                {sensor?.temperature != null ? sensor.temperature : "--"}
              </span>
              <span className="home-dial-unit">°C</span>
            </div>
            <div className="home-dial-progress-track">
              <div
                className="home-dial-progress-fill"
                style={{
                  width: `${Math.min(100, Math.max(0, ((sensor?.temperature || 20) / 45) * 100))}%`,
                  background: sensor?.temperature > 35 ? "#ef4444" : "#10b981",
                }}
              />
            </div>
            <span className="home-dial-sub">Ngưỡng tiêu chuẩn: 18°C — 32°C</span>
          </div>

          {/* Độ ẩm không khí */}
          <div className="home-sensor-dial">
            <div className="home-dial-top">
              <span className="home-dial-name">💧 Độ ẩm không khí</span>
              <span className={`home-dial-status-pill ${getHumidityStatus(sensor?.humidity).cls}`}>
                {getHumidityStatus(sensor?.humidity).text}
              </span>
            </div>
            <div className="home-dial-val-wrap">
              <span className="home-dial-num">
                {sensor?.humidity != null ? sensor.humidity : "--"}
              </span>
              <span className="home-dial-unit">%</span>
            </div>
            <div className="home-dial-progress-track">
              <div
                className="home-dial-progress-fill"
                style={{
                  width: `${Math.min(100, sensor?.humidity || 50)}%`,
                  background: sensor?.humidity > 88 ? "#ef4444" : "#3b82f6",
                }}
              />
            </div>
            <span className="home-dial-sub">Ngưỡng tiêu chuẩn: 60% — 85%</span>
          </div>

          {/* Độ ẩm đất */}
          <div className="home-sensor-dial">
            <div className="home-dial-top">
              <span className="home-dial-name">🪴 Độ ẩm đất / Giá thể</span>
              <span className={`home-dial-status-pill ${getSoilStatus(sensor?.soilMoisture).cls}`}>
                {getSoilStatus(sensor?.soilMoisture).text}
              </span>
            </div>
            <div className="home-dial-val-wrap">
              <span className="home-dial-num">
                {sensor?.soilMoisture != null ? sensor.soilMoisture : "--"}
              </span>
              <span className="home-dial-unit">%</span>
            </div>
            <div className="home-dial-progress-track">
              <div
                className="home-dial-progress-fill"
                style={{
                  width: `${Math.min(100, sensor?.soilMoisture || 50)}%`,
                  background: sensor?.soilMoisture < 40 ? "#f59e0b" : "#059669",
                }}
              />
            </div>
            <span className="home-dial-sub">Ngưỡng tiêu chuẩn: 50% — 80%</span>
          </div>

          {/* Ánh sáng */}
          <div className="home-sensor-dial">
            <div className="home-dial-top">
              <span className="home-dial-name">☀️ Cường độ ánh sáng</span>
              <span className="home-dial-status-pill normal">Quang hợp</span>
            </div>
            <div className="home-dial-val-wrap">
              <span className="home-dial-num">
                {sensor?.light != null ? Number(sensor.light).toLocaleString() : "--"}
              </span>
              <span className="home-dial-unit">lux</span>
            </div>
            <div className="home-dial-progress-track">
              <div
                className="home-dial-progress-fill"
                style={{
                  width: `${Math.min(100, ((sensor?.light || 5000) / 40000) * 100)}%`,
                  background: "#eab308",
                }}
              />
            </div>
            <span className="home-dial-sub">Bức xạ quang sinh học tối ưu</span>
          </div>
        </div>
      </section>

      {/* ── 4. TRUNG TÂM TÁC NGHIỆP 2 CỘT (OPERATIONS CENTER) ── */}
      <div className="home-ops-columns">
        {/* CỘT TRÁI: VỤ TRỒNG ĐANG CANH TÁC */}
        <div className="home-ops-card">
          <div className="home-ops-card-header">
            <h3 className="home-ops-card-title">
              <span>🌱</span> Vụ trồng đang canh tác thực địa ({activeCropCycles.length})
            </h3>
            <Link to="/crop-cycles" className="home-ops-link">
              Quản lý toàn bộ vụ mùa ↗
            </Link>
          </div>

          <div className="home-cycle-list">
            {activeCropCycles.map((c) => {
              const progressPct = STAGE_PROGRESS[c.stage] || 30;
              const survivalRate =
                c.plantedQuantity > 0
                  ? (((c.plantedQuantity - (c.deadQuantity || 0)) / c.plantedQuantity) * 100).toFixed(1)
                  : 100;

              return (
                <div key={c._id} className="home-cycle-item">
                  <div className="home-ci-top">
                    <div>
                      <span className="home-ci-code">{c.cycleCode}</span>
                      <h4 className="home-ci-name">{c.name}</h4>
                      <div className="home-ci-loc">
                        📍 {c.greenhouse?.name || "Nhà kính"} → {c.bed?.name || "Luống"}
                      </div>
                    </div>
                    <span className="home-ci-stage-badge">
                      🌿 {STAGE_LABELS[c.stage] || c.stage}
                    </span>
                  </div>

                  {/* Thanh tiến trình sinh trưởng */}
                  <div className="home-ci-progress-bar">
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "11px", color: "#64748b" }}>
                      <span>Tiến trình sinh trưởng</span>
                      <strong style={{ color: "#059669" }}>{progressPct}%</strong>
                    </div>
                    <div className="home-ci-progress-track">
                      <div className="home-ci-progress-fill" style={{ width: `${progressPct}%` }} />
                    </div>
                  </div>

                  <div className="home-ci-footer">
                    <span>
                      Giống: <strong>{c.crop?.name || "Cây"} ({c.variety || "F1"})</strong>
                    </span>
                    <span>
                      Sản lượng kỳ vọng: <strong>{c.targetYield || 0} {c.yieldUnit || "kg"}</strong>
                    </span>
                    <span>
                      Tỷ lệ sống:{" "}
                      <strong style={{ color: c.deadQuantity > 0 ? "#dc2626" : "#16a34a" }}>
                        {survivalRate}%
                      </strong>
                    </span>
                  </div>
                </div>
              );
            })}

            {!activeCropCycles.length && !loading && (
              <div className="home-empty-box">
                <p style={{ margin: "0 0 6px 0", fontSize: "15px", fontWeight: 700 }}>Chưa có vụ nào đang canh tác</p>
                <span>Bấm vào "Vụ trồng & Giống" để lập kế hoạch chu kỳ mùa vụ mới.</span>
              </div>
            )}
          </div>
        </div>

        {/* CỘT PHẢI: CẢNH BÁO SỰ CỐ & NHẬT KÝ CHĂM SÓC GẦN ĐÂY */}
        <div className="home-ops-card">
          <div className="home-ops-card-header">
            <h3 className="home-ops-card-title">
              <span>⚠️</span> Cảnh báo sự cố & Hoạt động gần đây
            </h3>
            <Link to="/care" className="home-ops-link">
              Nhật ký chăm sóc ↗
            </Link>
          </div>

          {/* Danh sách cảnh báo khẩn cấp */}
          <div className="home-alerts-feed">
            {alerts.map((a) => (
              <div key={a._id} className={`home-alert-item ${a.severity || "warning"}`}>
                <span className="home-alert-icon">
                  {a.severity === "critical" ? "🚨" : "⚠️"}
                </span>
                <div className="home-alert-body">
                  <h4 className="home-alert-title">{a.title}</h4>
                  <p className="home-alert-desc">{a.message}</p>
                </div>
                <Link to="/environment" className="home-alert-action-btn">
                  Xử lý
                </Link>
              </div>
            ))}
          </div>

          {/* Dòng thời gian chăm sóc mới nhất */}
          <div className="home-care-feed">
            {recentCare.slice(0, 4).map((care) => {
              const taskInfo = TASK_TYPE_MAP[care.taskType] || { label: care.title, icon: "🌱" };
              return (
                <div key={care._id} className="home-care-item">
                  <div className="home-care-left">
                    <span className="home-care-icon">{taskInfo.icon}</span>
                    <div className="home-care-info">
                      <strong>{care.title}</strong>
                      <small>
                        📍 {care.bed?.name || "Luống"} · 👤 {care.performedBy || "KTV"}
                      </small>
                    </div>
                  </div>
                  <div className="home-care-right">
                    <strong>{care.amount > 0 ? `${care.amount} ${care.unit}` : "Định kỳ"}</strong>
                    <small>
                      {care.performedAt
                        ? new Date(care.performedAt).toLocaleTimeString("vi-VN", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })
                        : "Vừa xong"}
                    </small>
                  </div>
                </div>
              );
            })}

            {!alerts.length && !recentCare.length && !loading && (
              <div className="home-empty-box">
                <span>Chưa có cảnh báo hoặc hoạt động chăm sóc mới ghi nhận hôm nay.</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── 5. BẢN ĐỒ QUY TRÌNH NGHIỆP VỤ 6 BƯỚC (WORKFLOW HUB) ── */}
      <section className="home-workflow-section">
        <div className="home-section-title">
          <span className="home-section-eyebrow">QUY TRÌNH VẬN HÀNH KHÉP KÍN</span>
          <h2 className="home-section-heading">6 Mắt xích Nông nghiệp Công nghệ cao</h2>
        </div>

        <div className="home-workflow-grid">
          {/* Bước 1 */}
          <Link to="/greenhouses" className="home-wf-card">
            <div className="home-wf-card-top">
              <span className="home-wf-step">BƯỚC 01</span>
              <span className="home-wf-icon">🏛️</span>
            </div>
            <div className="home-wf-body">
              <h4>Cơ sở Nhà kính & Luống</h4>
              <p>Quy hoạch lồng kính, luống vi sinh thông minh và phân bổ không gian trồng trọt.</p>
            </div>
            <div className="home-wf-footer">
              <span>Quản trị nhà kính</span>
              <span className="home-wf-arrow">→</span>
            </div>
          </Link>

          {/* Bước 2 */}
          <Link to="/crop-cycles" className="home-wf-card">
            <div className="home-wf-card-top">
              <span className="home-wf-step">BƯỚC 02</span>
              <span className="home-wf-icon">🌱</span>
            </div>
            <div className="home-wf-body">
              <h4>Vụ trồng & Quản lý giống</h4>
              <p>Lập kế hoạch chu kỳ canh tác, kiểm định lô hạt giống F1 và giám sát 6 giai đoạn sinh trưởng.</p>
            </div>
            <div className="home-wf-footer">
              <span>Lập kế hoạch vụ</span>
              <span className="home-wf-arrow">→</span>
            </div>
          </Link>

          {/* Bước 3 */}
          <Link to="/care" className="home-wf-card">
            <div className="home-wf-card-top">
              <span className="home-wf-step">BƯỚC 03</span>
              <span className="home-wf-icon">💧</span>
            </div>
            <div className="home-wf-body">
              <h4>Chăm sóc & Bác sĩ AI (IPM)</h4>
              <p>Lịch tưới tự động, điều phối phân bón nhỏ giọt và chẩn đoán sâu bệnh bằng thị giác máy tính AI.</p>
            </div>
            <div className="home-wf-footer">
              <span>Khám bệnh & Chăm sóc</span>
              <span className="home-wf-arrow">→</span>
            </div>
          </Link>

          {/* Bước 4 */}
          <Link to="/environment" className="home-wf-card">
            <div className="home-wf-card-top">
              <span className="home-wf-step">BƯỚC 04</span>
              <span className="home-wf-icon">♨️</span>
            </div>
            <div className="home-wf-body">
              <h4>Môi trường & Cảnh báo IoT</h4>
              <p>Thu thập thông số nhiệt ẩm đất khí, giả lập IoT và trung tâm điều phối sự cố vi khí hậu.</p>
            </div>
            <div className="home-wf-footer">
              <span>Giám sát cảm biến</span>
              <span className="home-wf-arrow">→</span>
            </div>
          </Link>

          {/* Bước 5 */}
          <Link to="/products" className="home-wf-card">
            <div className="home-wf-card-top">
              <span className="home-wf-step">BƯỚC 05</span>
              <span className="home-wf-icon">📦</span>
            </div>
            <div className="home-wf-body">
              <h4>Kho sản phẩm & Blockchain</h4>
              <p>Đóng gói thành phẩm đạt chuẩn VietGAP, sinh mã QR định danh và ghi dấu băm Blockchain.</p>
            </div>
            <div className="home-wf-footer">
              <span>Quản lý kho nông sản</span>
              <span className="home-wf-arrow">→</span>
            </div>
          </Link>

          {/* Bước 6 */}
          <Link to="/workspace/traceability" className="home-wf-card">
            <div className="home-wf-card-top">
              <span className="home-wf-step">BƯỚC 06</span>
              <span className="home-wf-icon">🔍</span>
            </div>
            <div className="home-wf-body">
              <h4>Truy xuất Nguồn gốc Công khai</h4>
              <p>Cung cấp cổng thông tin minh bạch trọn đời cho người tiêu dùng quét mã tra cứu nông sản sạch.</p>
            </div>
            <div className="home-wf-footer">
              <span>Cổng tra cứu QR</span>
              <span className="home-wf-arrow">→</span>
            </div>
          </Link>
        </div>
      </section>

      {/* ── MODAL QUÉT MÃ QR BẰNG CAMERA TRÊN TRANG CHỦ ── */}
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
