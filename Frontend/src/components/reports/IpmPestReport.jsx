import React, { useState } from "react";
import { SvgDonutChart } from "./SvgCharts";
import { removeVietnameseTones } from "../../services/reportService";

const formatVND = (val) => {
  return (Number(val) || 0).toLocaleString("vi-VN") + " VNĐ";
};

export default function IpmPestReport({ ipmReport = {} }) {
  const {
    totalCases = 0,
    resolvedCases = 0,
    successRate = 0,
    avgDurationDays = 0,
    totalCost = 0,
    costPerM2 = 0,
    totalAreaM2 = 0,
    severityDistribution = { low: 0, medium: 0, high: 0 },
    chartData = [],
    casesList = [],
  } = ipmReport;

  const [searchTerm, setSearchTerm] = useState("");
  const [severityFilter, setSeverityFilter] = useState("all");

  const normalizedSearch = removeVietnameseTones(searchTerm);

  const filteredCases = casesList.filter((c) => {
    const matchSearch =
      !normalizedSearch ||
      removeVietnameseTones(c.pestType).includes(normalizedSearch) ||
      removeVietnameseTones(c.greenhouseName).includes(normalizedSearch) ||
      removeVietnameseTones(c.measure).includes(normalizedSearch);

    const matchSeverity = severityFilter === "all" || c.severity === severityFilter;
    return matchSearch && matchSeverity;
  });

  return (
    <section className="report-section-card" id="ipm-pest-report-card">
      <div className="section-card-header">
        <div className="header-title-box">
          <span className="section-badge">TC-REP-009</span>
          <h2>🐛 Báo cáo dịch hại &amp; Quản lý IPM</h2>
          <p className="section-desc">
            Theo dõi tổng số ca dịch hại, tỷ lệ xử lý dứt điểm, thời gian can thiệp và chi phí phòng trừ trên mỗi m²
          </p>
        </div>
      </div>

      {/* 6 THẺ KPI DỊCH HẠI IPM BẮT BUỘC THEO TC-REP-009 */}
      <div className="ipm-kpi-grid">
        <div className="ipm-kpi-card">
          <span className="ipm-kpi-icon">🔍</span>
          <div className="ipm-kpi-content">
            <span className="ipm-kpi-label">Tổng ca dịch hại</span>
            <strong className="ipm-kpi-value">{totalCases}</strong>
            <span className="ipm-kpi-hint">Ghi nhận trong kỳ</span>
          </div>
        </div>

        <div className="ipm-kpi-card">
          <span className="ipm-kpi-icon">🛡️</span>
          <div className="ipm-kpi-content">
            <span className="ipm-kpi-label">Đã xử lý dứt điểm</span>
            <strong className="ipm-kpi-value" style={{ color: "#16a34a" }}>
              {resolvedCases}
            </strong>
            <span className="ipm-kpi-hint">Ca xử lý thành công</span>
          </div>
        </div>

        <div className="ipm-kpi-card">
          <span className="ipm-kpi-icon">📈</span>
          <div className="ipm-kpi-content">
            <span className="ipm-kpi-label">Tỷ lệ thành công</span>
            <strong className="ipm-kpi-value" style={{ color: "#0284c7" }}>
              {successRate}%
            </strong>
            <span className="ipm-kpi-hint">Chuẩn VietGAP an toàn</span>
          </div>
        </div>

        <div className="ipm-kpi-card">
          <span className="ipm-kpi-icon">⏱️</span>
          <div className="ipm-kpi-content">
            <span className="ipm-kpi-label">Thời gian xử lý TB</span>
            <strong className="ipm-kpi-value" style={{ color: "#d97706" }}>
              {avgDurationDays} <small style={{ fontSize: "14px" }}>ngày</small>
            </strong>
            <span className="ipm-kpi-hint">Từ phát hiện đến dứt điểm</span>
          </div>
        </div>

        <div className="ipm-kpi-card">
          <span className="ipm-kpi-icon">💸</span>
          <div className="ipm-kpi-content">
            <span className="ipm-kpi-label">Tổng chi phí phòng trừ</span>
            <strong className="ipm-kpi-value" style={{ color: "#dc2626" }}>
              {formatVND(totalCost)}
            </strong>
            <span className="ipm-kpi-hint">Chế phẩm sinh học &amp; công</span>
          </div>
        </div>

        <div className="ipm-kpi-card">
          <span className="ipm-kpi-icon">📐</span>
          <div className="ipm-kpi-content">
            <span className="ipm-kpi-label">Chi phí trung bình / m²</span>
            <strong className="ipm-kpi-value" style={{ color: "#7c3aed" }}>
              {formatVND(costPerM2)} <small style={{ fontSize: "13px" }}>/m²</small>
            </strong>
            <span className="ipm-kpi-hint">Diện tích: {totalAreaM2.toLocaleString("vi-VN")} m²</span>
          </div>
        </div>
      </div>

      <div className="ipm-content-grid">
        {/* BIỂU ĐỒ MỨC ĐỘ DỊCH HẠI */}
        <div className="report-sub-card chart-sub-card">
          <div className="sub-card-header">
            <h3>Phân bổ mức độ nghiêm trọng</h3>
            <span className="sub-card-tag">Tần suất xuất hiện</span>
          </div>
          <SvgDonutChart
            data={chartData}
            totalLabel="Tổng ca"
            size={220}
          />
        </div>

        {/* BẢNG THEO DÕI CÁC CA DỊCH HẠI IPM */}
        <div className="report-sub-card table-sub-card">
          <div className="table-toolbar">
            <div className="table-search-box">
              <span className="search-icon">🔎</span>
              <input
                type="text"
                placeholder="Tìm sâu bệnh, nhà kính, chế phẩm..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="table-search-input"
              />
              {searchTerm && (
                <button
                  type="button"
                  className="search-clear-btn"
                  onClick={() => setSearchTerm("")}
                >
                  ✕
                </button>
              )}
            </div>

            <div className="table-filter-chips">
              <button
                type="button"
                className={`filter-chip ${severityFilter === "all" ? "active" : ""}`}
                onClick={() => setSeverityFilter("all")}
              >
                Tất cả ({casesList.length})
              </button>
              <button
                type="button"
                className={`filter-chip ${severityFilter === "low" ? "active" : ""}`}
                onClick={() => setSeverityFilter("low")}
              >
                Nhẹ ({severityDistribution.low || 0})
              </button>
              <button
                type="button"
                className={`filter-chip ${severityFilter === "medium" ? "active" : ""}`}
                onClick={() => setSeverityFilter("medium")}
              >
                Trung bình ({severityDistribution.medium || 0})
              </button>
              <button
                type="button"
                className={`filter-chip ${severityFilter === "high" ? "active" : ""}`}
                onClick={() => setSeverityFilter("high")}
              >
                Nguy cấp ({severityDistribution.high || 0})
              </button>
            </div>
          </div>

          {filteredCases.length === 0 ? (
            <div className="empty-report-state" style={{ minHeight: "220px" }}>
              <div className="empty-icon">🛡️</div>
              <h3>Không có dữ liệu phát sinh trong khoảng thời gian đã chọn</h3>
              <p>Trang trại không ghi nhận ca sâu bệnh nguy hại nào trong phạm vi tra cứu này.</p>
            </div>
          ) : (
            <div className="report-table-responsive">
              <table className="report-data-table">
                <thead>
                  <tr>
                    <th>Loại sâu bệnh</th>
                    <th>Vị trí (Nhà kính / Luống)</th>
                    <th>Mức độ</th>
                    <th>Ngày phát hiện</th>
                    <th>Biện pháp xử lý</th>
                    <th>Phương pháp</th>
                    <th>Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCases.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <strong>{item.pestType}</strong>
                      </td>
                      <td>
                        <div style={{ fontSize: "12px", color: "#334155" }}>
                          🏡 {item.greenhouseName}
                        </div>
                        <div style={{ fontSize: "11px", color: "#64748b" }}>
                          {item.cageName} • {item.bedName}
                        </div>
                      </td>
                      <td>
                        <span
                          className="status-badge"
                          style={{
                            backgroundColor: `${item.severityColor}15`,
                            color: item.severityColor,
                            borderColor: item.severityColor,
                          }}
                        >
                          {item.severityLabel}
                        </span>
                      </td>
                      <td style={{ color: "#475569", fontSize: "12px" }}>
                        {item.detectedDate}
                      </td>
                      <td style={{ fontSize: "12px", color: "#0f172a" }}>
                        {item.measure}
                      </td>
                      <td>
                        <span className="category-pill">{item.method}</span>
                      </td>
                      <td>
                        <span
                          className={`status-badge ${
                            item.status === "resolved" ? "badge-completed" : "badge-in-progress"
                          }`}
                        >
                          {item.statusLabel}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

