import React, { useState } from "react";
import { RotateCcw } from "lucide-react";

export default function AlertReport({
  alertStats = {},
  alertsList = [],
}) {
  const [levelFilter, setLevelFilter] = useState("all");

  const {
    total = 0,
    temperature = 0,
    humidity = 0,
    light = 0,
    other = 0,
    bySeverity = { critical: 0, warning: 0, normal: 0 },
  } = alertStats;

  const filteredAlerts = alertsList.filter((a) => {
    if (levelFilter === "all") return true;
    return a.level === levelFilter;
  });

  return (
    <section className="report-section-card">
      <div className="section-card-header">
        <div className="header-title-box">
          <span className="section-badge badge-warning">Module 05</span>
          <h2>⚠️ Báo cáo cảnh báo môi trường</h2>
          <p className="section-desc">
            Tổng hợp các ngưỡng vượt mức an toàn của cảm biến vi khí hậu và thiết bị nhà kính
          </p>
        </div>
      </div>

      {/* THỐNG KÊ SỐ LƯỢNG CẢNH BÁO */}
      <div className="alert-stats-summary-grid">
        <div className="alert-count-pill pill-total">
          <span className="count-label">Tổng cảnh báo</span>
          <strong className="count-number">{total}</strong>
        </div>
        <div className="alert-count-pill pill-temp">
          <span className="count-label">🌡️ Nhiệt độ</span>
          <strong className="count-number">{temperature}</strong>
        </div>
        <div className="alert-count-pill pill-humid">
          <span className="count-label">💧 Độ ẩm</span>
          <strong className="count-number">{humidity}</strong>
        </div>
        <div className="alert-count-pill pill-light">
          <span className="count-label">☀️ Ánh sáng</span>
          <strong className="count-number">{light}</strong>
        </div>
        <div className="alert-count-pill pill-other">
          <span className="count-label">⚙️ Khác</span>
          <strong className="count-number">{other}</strong>
        </div>
      </div>

      {/* PHÂN LOẠI MỨC ĐỘ NGUY HIỂM: ĐỎ, VÀNG, XANH */}
      <div className="severity-segmented-bar">
        <button
          type="button"
          className={`severity-chip chip-critical ${levelFilter === "critical" ? "active" : ""}`}
          onClick={() => setLevelFilter(levelFilter === "critical" ? "all" : "critical")}
        >
          <span className="severity-dot dot-critical" />
          🔴 Nghiêm trọng: <strong>{bySeverity.critical}</strong>
        </button>

        <button
          type="button"
          className={`severity-chip chip-warning ${levelFilter === "warning" ? "active" : ""}`}
          onClick={() => setLevelFilter(levelFilter === "warning" ? "all" : "warning")}
        >
          <span className="severity-dot dot-warning" />
          🟡 Cảnh báo: <strong>{bySeverity.warning}</strong>
        </button>

        <button
          type="button"
          className={`severity-chip chip-normal ${levelFilter === "normal" ? "active" : ""}`}
          onClick={() => setLevelFilter(levelFilter === "normal" ? "all" : "normal")}
        >
          <span className="severity-dot dot-normal" />
          🟢 Bình thường: <strong>{bySeverity.normal}</strong>
        </button>

        {levelFilter !== "all" && (
          <button
            type="button"
            className="btn-clear-filter btn-reset-filter"
            onClick={() => setLevelFilter("all")}
            title="Đặt lại bộ lọc mức độ cảnh báo"
          >
            <RotateCcw size={14} aria-hidden="true" />
            <span>Đặt lại bộ lọc</span>
          </button>
        )}
      </div>

      {/* BẢNG CHI TIẾT CÁC CẢNH BÁO */}
      <div className="report-table-responsive">
        <table className="report-data-table">
          <thead>
            <tr>
              <th>Thời gian</th>
              <th>Nhà kính</th>
              <th>Luống</th>
              <th>Loại cảnh báo</th>
              <th>Giá trị đo</th>
              <th>Ngưỡng an toàn</th>
              <th>Mức độ</th>
            </tr>
          </thead>
          <tbody>
            {filteredAlerts.length === 0 ? (
              <tr>
                <td colSpan="7" className="empty-table-row">
                  Không có cảnh báo nào trong danh sách
                </td>
              </tr>
            ) : (
              filteredAlerts.map((alt) => (
                <tr key={alt.id}>
                  <td className="text-muted">{alt.timestamp}</td>
                  <td>{alt.greenhouseName}</td>
                  <td>{alt.bedName}</td>
                  <td className="font-semibold">{alt.alertType}</td>
                  <td>
                    <span className="current-val-highlight">{alt.currentValue}</span>
                  </td>
                  <td className="text-muted">{alt.threshold}</td>
                  <td>
                    <span className={`alert-level-badge level-${alt.level}`}>
                      {alt.level === "critical" ? "🔴 Nghiêm trọng" : alt.level === "warning" ? "🟡 Cảnh báo" : "🟢 Bình thường"}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
