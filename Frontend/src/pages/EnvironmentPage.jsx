import { useEffect, useState, useRef, useMemo } from "react";
import api from "../api/client";
import useRealtime from "../hooks/useRealtime";
import usePermission from "../hooks/usePermission";
import BedQuickSearch from "./BedQuickSearch";
import useCascadingFilter from "../hooks/useCascadingFilter";
import CascadingFilterBar from "../components/common/CascadingFilterBar";
import LoadingButton from "../components/common/LoadingButton";
import "./EnvironmentPage.css";

const getArrayData = (response) =>
  Array.isArray(response?.data?.data) ? response.data.data : [];

export default function EnvironmentPage() {
  const { isStaffOrHigher } = usePermission();

  const [latestSensor, setLatestSensor] = useState(null);
  const [latestBedReading, setLatestBedReading] = useState(null);

  const [sensorHistory, setSensorHistory] = useState([]);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [alerts, setAlerts] = useState([]);
  const [alertPage, setAlertPage] = useState(1);
  const [alertTotal, setAlertTotal] = useState(0);
  const [alertMetric, setAlertMetric] = useState("");
  const [greenhouses, setGreenhouses] = useState([]);
  const [cages, setCages] = useState([]);
  const [beds, setBeds] = useState([]);
  const [selectedGreenhouse, setSelectedGreenhouse] = useState("");
  const [selectedCage, setSelectedCage] = useState("");
  const [selectedBed, setSelectedBed] = useState("");

  // Cascading Filter Hierarchy State
  const [cascadeFilters, setCascadeFilters] = useState({
    greenhouseId: "all",
    cageId: "all",
    bedId: "all",
  });
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState("success");
  const [saving, setSaving] = useState(false);
  const [showManualForm, setShowManualForm] = useState(false);
  const [highlightPulse, setHighlightPulse] = useState(false);
  const dialsRef = useRef(null);

  const [form, setForm] = useState({
    greenhouse: "",
    cage: "",
    bed: "",
    temperature: "",
    humidity: "",
    soilMoisture: "",
    light: "",
  });

  const showToast = (msg, type = "success") => {
    setMessage(msg);
    setMessageType(type);
  };

  const loadGreenhouses = async () => {
    try {
      const response = await api.get("/greenhouse");
      setGreenhouses(getArrayData(response));
    } catch (err) {
      console.error("Lỗi khi tải danh sách nhà kính:", err);
    }
  };

  const loadBeds = async () => {
    try {
      const response = await api.get("/bed?limit=100");
      setBeds(getArrayData(response));
    } catch (err) {
      if (err.response?.status !== 404) {
        console.error("Lỗi khi tải danh sách luống:", err);
      }
      setBeds([]);
    }
  };

  const loadCages = async () => {
    try {
      const response = await api.get("/greenhousecage?limit=100");
      setCages(getArrayData(response));
    } catch (err) {
      if (err.response?.status !== 404) {
        console.error("Lỗi khi tải danh sách lồng kính:", err);
      }
      setCages([]);
    }
  };

  // Khởi tạo bộ lọc từ URL Search Params nếu có
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ghParam = params.get("greenhouse") || params.get("greenhouseId") || "";
    const cageParam = params.get("cage") || params.get("cageId") || "";
    const bedParam = params.get("bed") || params.get("bedId") || "";

    if (ghParam) setSelectedGreenhouse(ghParam);
    if (cageParam) setSelectedCage(cageParam);
    if (bedParam) setSelectedBed(bedParam);

    if (ghParam || cageParam || bedParam) {
      setCascadeFilters({
        greenhouseId: ghParam || "all",
        cageId: cageParam || "all",
        bedId: bedParam || "all",
      });
    }
  }, []);

  const syncUrlParams = (ghId, cId, bId) => {
    const url = new URL(window.location);
    if (ghId) url.searchParams.set("greenhouse", ghId);
    else url.searchParams.delete("greenhouse");

    if (cId) url.searchParams.set("cage", cId);
    else url.searchParams.delete("cage");

    if (bId) url.searchParams.set("bed", bId);
    else url.searchParams.delete("bed");

    window.history.replaceState({}, "", url.toString());
  };

  const loadSensorData = async (requestedPage = historyPage, isSilent = false) => {
    try {
      const filterParams = new URLSearchParams();
      if (selectedGreenhouse) filterParams.append("greenhouse", selectedGreenhouse);
      if (selectedCage) filterParams.append("cage", selectedCage);
      if (selectedBed) filterParams.append("bed", selectedBed);

      const historyParams = new URLSearchParams(filterParams);
      historyParams.append("page", requestedPage);
      historyParams.append("limit", "5");

      const alertParams = new URLSearchParams(filterParams);
      alertParams.append("page", alertPage);
      alertParams.append("limit", "5");
      if (alertMetric) alertParams.append("metric", alertMetric);

      const [summaryRes, historyRes, alertsRes] = await Promise.all([
        api.get(`/sensor/summary?${filterParams.toString()}`, { silent: isSilent }).catch(() => ({ data: null })),
        api.get(`/sensor?${historyParams.toString()}`, { silent: isSilent }).catch(() => ({ data: null })),
        api.get(`/alert?${alertParams.toString()}`, { silent: isSilent }).catch(() => ({ data: null })),
      ]);

      setLatestSensor(summaryRes.data?.data || null);
      setSensorHistory(getArrayData(historyRes));
      setHistoryTotal(historyRes.data?.totalCount || 0);
      setAlerts(getArrayData(alertsRes));
      setAlertTotal(alertsRes.data?.totalCount || 0);

      if (selectedBed) {
        const bedReadingRes = await api
          .get(`/sensor/latest-bed?bed=${selectedBed}`, { silent: isSilent })
          .catch(() => ({ data: null }));
        setLatestBedReading(bedReadingRes.data?.data || null);
      } else {
        setLatestBedReading(null);
      }
    } catch (err) {
      console.error("Lỗi khi tải dữ liệu cảm biến:", err);
    }
  };

  useEffect(() => {
    loadGreenhouses();
    loadCages();
    loadBeds();
  }, []);

  useEffect(() => {
    loadSensorData();
  }, [selectedGreenhouse, selectedCage, selectedBed, historyPage, alertPage, alertMetric]);

  useRealtime(() => loadSensorData(historyPage, true), ["sensor", "alert"]);

  useEffect(() => {
    if (message) {
      const timer = setTimeout(() => setMessage(""), 5000);
      return () => clearTimeout(timer);
    }
  }, [message]);

  const visibleCages = useMemo(() => {
    if (!selectedGreenhouse) return [];
    return cages.filter(
      (c) => (c.greenhouse?._id || c.greenhouse) === selectedGreenhouse
    );
  }, [cages, selectedGreenhouse]);

  const visibleBeds = useMemo(() => {
    if (!selectedCage) return [];
    return beds.filter((b) => (b.cage?._id || b.cage) === selectedCage);
  }, [beds, selectedCage]);

  const formCages = useMemo(() => {
    if (!form.greenhouse) return [];
    return cages.filter(
      (c) => String(c.greenhouse?._id || c.greenhouse) === String(form.greenhouse)
    );
  }, [cages, form.greenhouse]);

  const formBeds = useMemo(() => {
    if (!form.greenhouse) return [];
    return beds.filter((b) => {
      const ghMatch = String(b.cage?.greenhouse?._id || b.cage?.greenhouse || b.greenhouse) === String(form.greenhouse);
      if (form.cage) {
        const cageMatch = String(b.cage?._id || b.cage) === String(form.cage);
        return ghMatch && cageMatch;
      }
      return ghMatch;
    });
  }, [beds, form.greenhouse, form.cage]);

  const averageScope = useMemo(() => {
    if (selectedBed) return "luống đã chọn";
    if (selectedCage) return "lồng kính đã chọn";
    if (selectedGreenhouse) return "nhà kính đã chọn";
    return "toàn bộ trang trại";
  }, [selectedBed, selectedCage, selectedGreenhouse]);

  const handleCascadeChange = (next) => {
    setCascadeFilters(next);
    const gh = next.greenhouseId === "all" ? "" : next.greenhouseId;
    const c = next.cageId === "all" ? "" : next.cageId;
    const b = next.bedId === "all" ? "" : next.bedId;
    setSelectedGreenhouse(gh);
    setSelectedCage(c);
    setSelectedBed(b);
    setHistoryPage(1);
    setAlertPage(1);
    setLatestSensor(null);
    setLatestBedReading(null);
    syncUrlParams(gh, c, b);
  };

  const cascadeState = useCascadingFilter({
    greenhouses,
    cages,
    beds,
    cropCycles: [],
    crops: [],
    filters: cascadeFilters,
    onChange: handleCascadeChange,
  });

  const handleSelectQuickLocation = ({ greenhouseId, cageId, bedId }) => {
    const gh = greenhouseId || "";
    const c = cageId || "";
    const b = bedId || "";
    setSelectedGreenhouse(gh);
    setSelectedCage(c);
    setSelectedBed(b);
    setCascadeFilters({
      greenhouseId: gh || "all",
      cageId: c || "all",
      bedId: b || "all",
    });
    setHistoryPage(1);
    setAlertPage(1);
    setLatestSensor(null);
    setLatestBedReading(null);
    syncUrlParams(gh, c, b);

    setHighlightPulse(true);
    setTimeout(() => {
      dialsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 50);
    setTimeout(() => {
      setHighlightPulse(false);
    }, 2000);
  };

  const handleResetFilters = () => {
    cascadeState.resetAllFilters();
  };

  const handleFormChange = (event) => {
    const { name, value } = event.target;
    setForm((current) => {
      const next = { ...current, [name]: value };
      if (name === "greenhouse") {
        next.cage = "";
        next.bed = "";
      } else if (name === "cage") {
        next.bed = "";
      }
      return next;
    });
  };

  const handleSubmitReading = async (event) => {
    event.preventDefault();
    if (!isStaffOrHigher) {
      showToast("Bạn cần quyền Kỹ thuật viên trở lên để ghi nhận số đo.", "error");
      return;
    }
    if (!form.greenhouse) {
      showToast("Vui lòng chọn Nhà kính cần ghi nhận số đo.", "error");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        greenhouse: form.greenhouse,
        temperature: Number(form.temperature),
        humidity: Number(form.humidity),
        soilMoisture: Number(form.soilMoisture),
      };
      if (form.cage) payload.cage = form.cage;
      if (form.bed) payload.bed = form.bed;
      if (form.light) payload.light = Number(form.light);

      const response = await api.post("/sensor", payload);
      const savedReading = response.data?.data || null;
      setLatestBedReading(savedReading);
      if (savedReading) {
        setSensorHistory((current) => [savedReading, ...current].slice(0, 5));
        setHistoryTotal((current) => current + 1);
      }
      showToast("Đã ghi nhận số đo vi khí hậu thành công! Hệ thống đã tự động kiểm tra ngưỡng an toàn VietGAP.", "success");
      setForm({
        greenhouse: selectedGreenhouse || "",
        cage: selectedCage || "",
        bed: selectedBed || "",
        temperature: "",
        humidity: "",
        soilMoisture: "",
        light: "",
      });
      setShowManualForm(false);
      await loadSensorData(1);
    } catch (err) {
      showToast(err.response?.data?.message || "Lỗi khi ghi nhận số đo môi trường.", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleResolveAlert = async (alertId) => {
    if (!isStaffOrHigher) {
      showToast("Bạn cần quyền Kỹ thuật viên trở lên để giải quyết cảnh báo.", "error");
      return;
    }
    try {
      await api.put(`/alert/${alertId}/resolve`, {
        resolvedBy: "Kỹ thuật viên",
      });
      showToast("Đã giải quyết cảnh báo thành công.", "success");
      await loadSensorData();
    } catch (err) {
      showToast("Lỗi khi xử lý cảnh báo.", "error");
    }
  };

  const getTempStatus = (temp) => {
    if (temp === null || temp === undefined) return { text: "Chưa có số đo", cls: "good" };
    if (temp > 35) return { text: "Quá nóng! (>35°C)", cls: "danger" };
    if (temp < 15) return { text: "Quá lạnh (<15°C)", cls: "warning" };
    return { text: "Lý tưởng (18 - 32°C)", cls: "good" };
  };

  const getHumidityStatus = (hum) => {
    if (hum === null || hum === undefined) return { text: "Chưa có số đo", cls: "good" };
    if (hum > 90) return { text: "Quá ẩm (>90%)", cls: "danger" };
    if (hum < 40) return { text: "Quá khô (<40%)", cls: "warning" };
    return { text: "Tối ưu (60 - 80%)", cls: "good" };
  };

  const getSoilStatus = (soil) => {
    if (soil === null || soil === undefined) return { text: "Chưa có số đo", cls: "good" };
    if (soil < 30) return { text: "Khô cằn! Cần tưới ngay", cls: "danger" };
    if (soil < 45) return { text: "Đang cạn nước", cls: "warning" };
    return { text: "Độ ẩm rễ tốt (55 - 75%)", cls: "good" };
  };

  const activeAlerts = alerts.filter((a) => a.status === "active");
  const criticalAlerts = activeAlerts.filter(
    (a) => a.severity === "danger" || a.severity === "critical" || a.severity === "high"
  );

  return (
    <div className="env-page-container">
      {/* ── 1. HEADER BANNER ── */}
      <div className="env-header-banner">
        <div className="env-banner-left">
          <div className="env-eyebrow">
            <span className="pulse-dot" />
            GIÁM SÁT MÔI TRƯỜNG & VI KHÍ HẬU IOT
          </div>
          <h1 className="env-banner-title">Môi trường nhà kính & Cảnh báo vi khí hậu</h1>
          <p className="env-banner-desc">
            Thu thập dữ liệu cảm biến đa điểm thời gian thực (Nhiệt độ, Độ ẩm không khí, Độ ẩm giá thể rễ, Cường độ sáng), tự động kích hoạt phác đồ bảo vệ mùa vụ khi chỉ số vượt ngưỡng an toàn.
          </p>
        </div>
        <div className="env-banner-actions">
          <button className="env-btn-ghost" onClick={() => loadSensorData()} title="Làm mới dữ liệu">
            🔄 Làm mới
          </button>
          <button
            className="env-btn-primary"
            onClick={() => {
              if (!isStaffOrHigher) {
                showToast("Bạn cần quyền Kỹ thuật viên trở lên.", "info");
                return;
              }
              if (!showManualForm) {
                setForm({
                  greenhouse: selectedGreenhouse || (greenhouses[0]?._id || ""),
                  cage: selectedCage || "",
                  bed: selectedBed || "",
                  temperature: "",
                  humidity: "",
                  soilMoisture: "",
                  light: "",
                });
              }
              setShowManualForm(!showManualForm);
            }}
          >
            {showManualForm ? "✕ Đóng form" : "+ Ghi số đo thủ công"}
          </button>
        </div>
      </div>

      {/* Toast Alert */}
      {message && (
        <div className={`toast-message ${messageType === "error" ? "toast-error" : ""}`}>
          {messageType === "error" ? "⚠️ " : "✅ "}
          {message}
        </div>
      )}

      {/* ── 2. EXECUTIVE KPI CARDS ── */}
      <div className="env-kpi-grid">
        <div className="env-kpi-card">
          <div className="env-kpi-icon rose">🌡️</div>
          <div className="env-kpi-body">
            <span className="env-kpi-label">Nhiệt độ hiện tại</span>
            <span className="env-kpi-value">
              {latestSensor?.temperature != null ? `${latestSensor.temperature}°C` : "--"}
            </span>
            <span className="env-kpi-sub">{getTempStatus(latestSensor?.temperature).text}</span>
          </div>
        </div>

        <div className="env-kpi-card">
          <div className="env-kpi-icon blue">💧</div>
          <div className="env-kpi-body">
            <span className="env-kpi-label">Độ ẩm không khí</span>
            <span className="env-kpi-value">
              {latestSensor?.humidity != null ? `${latestSensor.humidity}%` : "--"}
            </span>
            <span className="env-kpi-sub">{getHumidityStatus(latestSensor?.humidity).text}</span>
          </div>
        </div>

        <div className="env-kpi-card">
          <div className="env-kpi-icon emerald">🌱</div>
          <div className="env-kpi-body">
            <span className="env-kpi-label">Độ ẩm giá thể rễ</span>
            <span className="env-kpi-value">
              {latestSensor?.soilMoisture != null ? `${latestSensor.soilMoisture}%` : "--"}
            </span>
            <span className="env-kpi-sub">{getSoilStatus(latestSensor?.soilMoisture).text}</span>
          </div>
        </div>

        <div className="env-kpi-card">
          <div className="env-kpi-icon amber">🚨</div>
          <div className="env-kpi-body">
            <span className="env-kpi-label">Cảnh báo vi khí hậu</span>
            <span className="env-kpi-value">{activeAlerts.length}</span>
            <span className="env-kpi-sub">
              {criticalAlerts.length > 0
                ? `🚨 ${criticalAlerts.length} vượt ngưỡng nguy cấp!`
                : "Không có sự cố vi khí hậu"}
            </span>
          </div>
        </div>
      </div>

      {/* ── 3. BỘ LỌC PHÂN CẤP KHÔNG GIAN VI KHÍ HẬU (CASCADING FILTER) ── */}
      <CascadingFilterBar
        filters={cascadeFilters}
        options={{
          greenhouses,
          cages,
          beds,
        }}
        cascadeState={cascadeState}
        showGreenhouse={true}
        showCage={true}
        showBed={true}
        showCropCycle={false}
        showCrop={false}
        extraFilters={
          <div style={{ flex: "2 1 300px" }}>
            <label htmlFor="env-quick-search-box">⚡ Định vị luống nhanh</label>
            <BedQuickSearch
              greenhouses={greenhouses}
              cages={cages}
              beds={beds}
              alerts={alerts}
              onSelectLocation={handleSelectQuickLocation}
              selectedBedId={selectedBed}
            />
          </div>
        }
      />

      {/* Scope Indicator Banner */}
      <div
        style={{
          margin: "-0.5rem 0 1.25rem 0",
          padding: "0.6rem 1.15rem",
          background: "#f0fdf4",
          border: "1px solid #bbf7d0",
          borderRadius: "10px",
          fontSize: "0.88rem",
          color: "#166534",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "0.5rem",
        }}
      >
        <span>
          📡 Phạm vi số đo vi khí hậu đang hiển thị: <strong>{averageScope}</strong>
          {selectedBed && latestBedReading && !latestSensor?.isFallback ? " (Đã kết nối cảm biến chuyên sâu luống đất)" : ""}
          {latestSensor?.isFallback ? " (Đang kế thừa vi khí hậu nhà kính bao quanh)" : ""}
        </span>
        <span style={{ fontSize: "0.8rem", color: "#15803d" }}>
          ● Tự động cập nhật thời gian thực qua IoT WebSockets
        </span>
      </div>

      {/* ── 4. SENSOR METRIC DIAL CARDS ── */}
      <div className={`env-dials-grid ${highlightPulse ? "highlight-pulse" : ""}`} ref={dialsRef}>
        {/* Nhiệt độ */}
        <div className="env-dial-card">
          <div className="env-dial-header">
            <span className="env-dial-name">Nhiệt độ không khí</span>
            <span className="env-dial-icon">🌡️</span>
          </div>
          <div className="env-dial-reading">
            <span className="env-dial-number">{latestSensor?.temperature ?? "--"}</span>
            <span className="env-dial-unit">°C</span>
          </div>
          <span className={`env-dial-status-pill ${getTempStatus(latestSensor?.temperature).cls}`}>
            {getTempStatus(latestSensor?.temperature).text}
          </span>
        </div>

        {/* Độ ẩm không khí */}
        <div className="env-dial-card">
          <div className="env-dial-header">
            <span className="env-dial-name">Độ ẩm không khí</span>
            <span className="env-dial-icon">💧</span>
          </div>
          <div className="env-dial-reading">
            <span className="env-dial-number">{latestSensor?.humidity ?? "--"}</span>
            <span className="env-dial-unit">%</span>
          </div>
          <span className={`env-dial-status-pill ${getHumidityStatus(latestSensor?.humidity).cls}`}>
            {getHumidityStatus(latestSensor?.humidity).text}
          </span>
        </div>

        {/* Độ ẩm đất */}
        <div className="env-dial-card">
          <div className="env-dial-header">
            <span className="env-dial-name">Độ ẩm giá thể rễ</span>
            <span className="env-dial-icon">🌱</span>
          </div>
          <div className="env-dial-reading">
            <span className="env-dial-number">{latestSensor?.soilMoisture ?? "--"}</span>
            <span className="env-dial-unit">%</span>
          </div>
          <span className={`env-dial-status-pill ${getSoilStatus(latestSensor?.soilMoisture).cls}`}>
            {getSoilStatus(latestSensor?.soilMoisture).text}
          </span>
        </div>

        {/* Ánh sáng & Dưỡng chất */}
        <div className="env-dial-card">
          <div className="env-dial-header">
            <span className="env-dial-name">Cường độ ánh sáng</span>
            <span className="env-dial-icon">☀️</span>
          </div>
          <div className="env-dial-reading">
            <span className="env-dial-number">
              {latestSensor ? Number(latestSensor.light).toLocaleString() : "--"}
            </span>
            <span className="env-dial-unit">lux</span>
          </div>
          <div style={{ display: "flex", gap: "8px", fontSize: "11.5px", color: "#64748b" }}>
            <span>EC: <strong>{latestSensor?.ec ?? "--"}</strong></span>
            <span>pH: <strong>{latestSensor?.ph ?? "--"}</strong></span>
            <span>CO₂: <strong>{latestSensor?.co2 ?? "--"}</strong></span>
          </div>
        </div>
      </div>

      {/* ── 5. FORM GHI NHẬN SỐ ĐO THỦ CÔNG ── */}
      {showManualForm && (
        <form className="agri-form-card" onSubmit={handleSubmitReading}>
          <div className="agri-form-header">
            <div className="agri-header-info">
              <div className="agri-header-icon">📝</div>
              <div className="agri-header-text">
                <h2>Ghi Nhận Số Đo Môi Trường & Vi Khí Hậu Thủ Công</h2>
                <p>Nhập số liệu đo đạc thực địa bằng máy đo cầm tay theo từng Nhà kính, Lồng kính hoặc Luống cụ thể</p>
              </div>
            </div>
            <button
              type="button"
              className="btn-close-circle"
              onClick={() => setShowManualForm(false)}
            >
              ✕
            </button>
          </div>

          <div className="agri-form-body">
            {/* Section 1: Vị trí không gian vi khí hậu */}
            <div className="agri-section-card">
              <div className="section-card-title">
                <div className="section-title-left">
                  <span>📍</span> 1. Vị trí đo đạc thực địa
                </div>
              </div>
              <div className="agri-grid-3">
                <div className="agri-field">
                  <label className="agri-label">
                    Nhà kính <span className="agri-required">*</span>
                  </label>
                  <select
                    className="agri-select"
                    name="greenhouse"
                    value={form.greenhouse}
                    onChange={handleFormChange}
                    required
                  >
                    <option value="">-- Chọn nhà kính --</option>
                    {greenhouses.map((gh) => (
                      <option key={gh._id} value={gh._id}>
                        {gh.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="agri-field">
                  <label className="agri-label">Lồng kính / Khu vực</label>
                  <select
                    className="agri-select"
                    name="cage"
                    value={form.cage}
                    onChange={handleFormChange}
                    disabled={!form.greenhouse}
                  >
                    <option value="">-- Toàn nhà kính (Đo vi khí hậu chung) --</option>
                    {formCages.map((c) => (
                      <option key={c._id} value={c._id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="agri-field">
                  <label className="agri-label">Luống canh tác</label>
                  <select
                    className="agri-select"
                    name="bed"
                    value={form.bed}
                    onChange={handleFormChange}
                    disabled={!form.greenhouse}
                  >
                    <option value="">-- Toàn khu vực / Không phân luống --</option>
                    {formBeds.map((b) => (
                      <option key={b._id} value={b._id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Section 2: Chỉ số vi khí hậu & Giá thể rễ */}
            <div className="agri-section-card">
              <div className="section-card-title">
                <div className="section-title-left">
                  <span>🌡️</span> 2. Chỉ số vi khí hậu & Giá thể rễ
                </div>
              </div>
              <div className="agri-grid-3">
                <div className="agri-field">
                  <label className="agri-label">Nhiệt độ không khí (°C) <span className="agri-required">*</span></label>
                  <input
                    className="agri-input"
                    name="temperature"
                    type="number"
                    step="0.1"
                    placeholder="VD: 28.5"
                    value={form.temperature}
                    onChange={handleFormChange}
                    required
                  />
                </div>

                <div className="agri-field">
                  <label className="agri-label">Độ ẩm không khí (%) <span className="agri-required">*</span></label>
                  <input
                    className="agri-input"
                    name="humidity"
                    type="number"
                    step="0.1"
                    placeholder="VD: 72"
                    value={form.humidity}
                    onChange={handleFormChange}
                    required
                  />
                </div>

                <div className="agri-field">
                  <label className="agri-label">Độ ẩm giá thể / rễ (%) <span className="agri-required">*</span></label>
                  <input
                    className="agri-input"
                    name="soilMoisture"
                    type="number"
                    step="0.1"
                    placeholder="VD: 65"
                    value={form.soilMoisture}
                    onChange={handleFormChange}
                    required
                  />
                </div>

                <div className="agri-field">
                  <label className="agri-label">Cường độ sáng (lux)</label>
                  <input
                    className="agri-input"
                    name="light"
                    type="number"
                    step="1"
                    placeholder="VD: 18000"
                    value={form.light}
                    onChange={handleFormChange}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="agri-form-footer">
            <button type="button" className="btn-ghost" onClick={() => setShowManualForm(false)}>
              Hủy bỏ
            </button>
            <LoadingButton
              type="submit"
              variant="primary"
              loading={saving}
              loadingText="Đang lưu số đo..."
              icon="✓"
            >
              Lưu số đo thực địa
            </LoadingButton>
          </div>
        </form>
      )}

      {/* ── 6. ALERTS & SENSOR HISTORY ── */}
      <div className="env-grid-2-col">
        {/* Active Alerts */}
        <div className="env-panel-card">
          <div className="env-panel-header">
            <h3 className="env-panel-title">
              <span>🚨</span> Cảnh báo vi khí hậu ({activeAlerts.length})
            </h3>
            <span className={`crop-status-pill ${activeAlerts.length ? "CANCELLED" : "ACTIVE"}`}>
              {activeAlerts.length ? `${activeAlerts.length} cần xử lý` : "An toàn"}
            </span>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            {activeAlerts.map((alert) => (
              <div
                key={alert._id}
                className={`env-alert-item ${
                  alert.severity === "danger" || alert.severity === "high" ? "critical" : ""
                }`}
              >
                <div className="env-alert-info">
                  <span className="env-alert-title">{alert.title}</span>
                  <span className="env-alert-desc">{alert.message}</span>
                  <span className="env-alert-time">
                    ⏱️ {new Date(alert.createdAt).toLocaleString("vi-VN")}
                  </span>
                </div>
                <button
                  type="button"
                  className="btn-resolve-alert"
                  onClick={() => handleResolveAlert(alert._id)}
                >
                  ✓ Giải quyết
                </button>
              </div>
            ))}

            {activeAlerts.length === 0 && (
              <div className="care-empty-state" style={{ padding: "30px 10px" }}>
                <span>🛡️</span>
                <p style={{ margin: 0, fontSize: "13.5px", color: "#64748b" }}>
                  Tất cả các thông số vi khí hậu đều trong ngưỡng an toàn VietGAP.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Sensor History */}
        <div className="env-panel-card">
          <div className="env-panel-header">
            <h3 className="env-panel-title">
              <span>📜</span> Lịch sử đo gần đây ({historyTotal})
            </h3>
          </div>

          <div className="care-table-responsive">
            <table className="care-table">
              <thead>
                <tr>
                  <th>Thời gian</th>
                  <th>Nhiệt độ</th>
                  <th>Độ ẩm khí</th>
                  <th>Độ ẩm đất</th>
                  <th>Ánh sáng</th>
                </tr>
              </thead>
              <tbody>
                {sensorHistory.map((s) => (
                  <tr key={s._id}>
                    <td>
                      <span style={{ fontSize: "12px", color: "#64748b" }}>
                        {new Date(s.recordedAt).toLocaleTimeString("vi-VN", {
                          hour: "2-digit",
                          minute: "2-digit",
                          day: "2-digit",
                          month: "2-digit",
                        })}
                      </span>
                    </td>
                    <td><strong>{s.temperature}°C</strong></td>
                    <td>{s.humidity}%</td>
                    <td>{s.soilMoisture}%</td>
                    <td>{s.light ? `${Number(s.light).toLocaleString()} lux` : "--"}</td>
                  </tr>
                ))}

                {sensorHistory.length === 0 && (
                  <tr>
                    <td colSpan="5" style={{ textAlign: "center", padding: "24px", color: "#94a3b8" }}>
                      Chưa có lịch sử đo nào.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
