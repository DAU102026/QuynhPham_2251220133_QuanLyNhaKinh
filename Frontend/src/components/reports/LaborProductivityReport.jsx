import React, { useState } from "react";
import { removeVietnameseTones } from "../../services/reportService";

export default function LaborProductivityReport({ laborProductivityReport = {} }) {
  const {
    totalStaff = 0,
    totalTasksAssigned = 0,
    totalOnTimeTasks = 0,
    avgTeamOnTimeRate = 0,
    staffList = [],
  } = laborProductivityReport;

  const [searchTerm, setSearchTerm] = useState("");
  const normalizedSearch = removeVietnameseTones(searchTerm);

  const filteredStaff = staffList.filter((s) => {
    return (
      !normalizedSearch ||
      removeVietnameseTones(s.name).includes(normalizedSearch) ||
      removeVietnameseTones(s.email).includes(normalizedSearch) ||
      removeVietnameseTones(s.role).includes(normalizedSearch)
    );
  });

  if (!staffList || staffList.length === 0) {
    return (
      <section className="report-section-card">
        <div className="section-card-header">
          <div className="header-title-box">
            <span className="section-badge">TC-REP-017</span>
            <h2>👷 Báo cáo Năng suất lao động</h2>
            <p className="section-desc">
              Đánh giá tiến độ hoàn thành nhiệm vụ chăm sóc và tỷ lệ đúng hạn của nhân viên kỹ thuật
            </p>
          </div>
        </div>
        <div className="empty-report-state">
          <div className="empty-icon">👷</div>
          <h3>Không có dữ liệu phát sinh trong khoảng thời gian đã chọn</h3>
          <p>Không có công việc chăm sóc nào được phân công trong khoảng thời gian này.</p>
        </div>
      </section>
    );
  }

  return (
    <section className="report-section-card" id="labor-productivity-report-card">
      <div className="section-card-header">
        <div className="header-title-box">
          <span className="section-badge">TC-REP-017</span>
          <h2>👷 Báo cáo Năng suất lao động &amp; Tiến độ Kỹ thuật viên</h2>
          <p className="section-desc">
            Theo dõi khối lượng công việc, tỷ lệ hoàn thành đúng hạn và hiệu suất thực thi của từng nhân viên
          </p>
        </div>
      </div>

      {/* KPI TỔNG THỂ ĐỘI NGŨ */}
      <div className="labor-kpi-grid">
        <div className="labor-kpi-card">
          <span className="labor-kpi-icon">👥</span>
          <div className="labor-kpi-content">
            <span className="labor-kpi-label">Tổng nhân viên</span>
            <strong className="labor-kpi-value">{totalStaff}</strong>
            <span className="labor-kpi-hint">Kỹ thuật viên &amp; Giám sát</span>
          </div>
        </div>

        <div className="labor-kpi-card">
          <span className="labor-kpi-icon">📋</span>
          <div className="labor-kpi-content">
            <span className="labor-kpi-label">Tổng việc được giao</span>
            <strong className="labor-kpi-value" style={{ color: "#0284c7" }}>
              {totalTasksAssigned}
            </strong>
            <span className="labor-kpi-hint">Nhiệm vụ trong khoảng thời gian</span>
          </div>
        </div>

        <div className="labor-kpi-card">
          <span className="labor-kpi-icon">✅</span>
          <div className="labor-kpi-content">
            <span className="labor-kpi-label">Hoàn thành đúng hạn</span>
            <strong className="labor-kpi-value" style={{ color: "#16a34a" }}>
              {totalOnTimeTasks}
            </strong>
            <span className="labor-kpi-hint">Không bị trễ hoặc hoãn lịch</span>
          </div>
        </div>

        <div className="labor-kpi-card">
          <span className="labor-kpi-icon">🎯</span>
          <div className="labor-kpi-content">
            <span className="labor-kpi-label">Tỷ lệ đúng hạn toàn đội</span>
            <strong
              className="labor-kpi-value"
              style={{ color: avgTeamOnTimeRate >= 80 ? "#16a34a" : "#d97706" }}
            >
              {avgTeamOnTimeRate}%
            </strong>
            <span className="labor-kpi-hint">Chuẩn KPI vận hành nông trại</span>
          </div>
        </div>
      </div>

      {/* BẢNG CHI TIẾT NĂNG SUẤT TỪNG NHÂN VIÊN */}
      <div className="report-sub-card table-sub-card" style={{ marginTop: "1.5rem" }}>
        <div className="table-toolbar">
          <div className="table-search-box">
            <span className="search-icon">🔎</span>
            <input
              type="text"
              placeholder="Tìm theo tên nhân viên, email, vai trò..."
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
        </div>

        <div className="report-table-responsive">
          <table className="report-data-table">
            <thead>
              <tr>
                <th>Họ tên nhân viên</th>
                <th>Vai trò</th>
                <th style={{ textAlign: "right" }}>Tổng việc</th>
                <th style={{ textAlign: "right" }}>Đúng hạn</th>
                <th style={{ textAlign: "right" }}>Hoàn thành trễ</th>
                <th style={{ textAlign: "right" }}>Chưa hoàn thành</th>
                <th style={{ textAlign: "right" }}>Tỷ lệ đúng hạn (%)</th>
                <th>Xếp loại thi đua</th>
              </tr>
            </thead>
            <tbody>
              {filteredStaff.map((staff) => {
                const rate = staff.onTimeRate;
                let tierClass = "badge-completed";
                let tierText = "Xuất sắc";
                if (rate < 60) {
                  tierClass = "badge-delayed";
                  tierText = "Cần nhắc nhở";
                } else if (rate < 80) {
                  tierClass = "badge-active";
                  tierText = "Đạt yêu cầu";
                }

                return (
                  <tr key={staff.id}>
                    <td>
                      <strong>👤 {staff.name}</strong>
                      {staff.email && (
                        <div style={{ fontSize: "11px", color: "#64748b" }}>
                          {staff.email}
                        </div>
                      )}
                    </td>
                    <td>
                      <span className="category-pill">{staff.role}</span>
                    </td>
                    <td style={{ textAlign: "right", fontWeight: "700" }}>
                      {staff.totalAssigned}
                    </td>
                    <td style={{ textAlign: "right", fontWeight: "700", color: "#16a34a" }}>
                      {staff.onTime}
                    </td>
                    <td style={{ textAlign: "right", color: staff.late > 0 ? "#dc2626" : "#64748b" }}>
                      {staff.late}
                    </td>
                    <td style={{ textAlign: "right", color: staff.pending > 0 ? "#d97706" : "#64748b" }}>
                      {staff.pending}
                    </td>
                    <td style={{ textAlign: "right", fontWeight: "800", color: rate >= 80 ? "#16a34a" : "#d97706" }}>
                      {staff.onTimeRate}%
                    </td>
                    <td>
                      <span className={`status-badge ${tierClass}`}>
                        {tierText}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="table-total-row">
                <td colSpan={2}>
                  <strong>TỔNG CỘNG TOÀN ĐỘI (SUM)</strong>
                </td>
                <td style={{ textAlign: "right", fontWeight: "800", color: "#0284c7" }}>
                  {totalTasksAssigned}
                </td>
                <td style={{ textAlign: "right", fontWeight: "800", color: "#16a34a" }}>
                  {totalOnTimeTasks}
                </td>
                <td style={{ textAlign: "right", fontWeight: "800", color: "#dc2626" }}>
                  {staffList.reduce((s, staff) => s + staff.late, 0)}
                </td>
                <td style={{ textAlign: "right", fontWeight: "800", color: "#d97706" }}>
                  {staffList.reduce((s, staff) => s + staff.pending, 0)}
                </td>
                <td style={{ textAlign: "right", fontWeight: "800", color: "#16a34a" }}>
                  {avgTeamOnTimeRate}%
                </td>
                <td>
                  <span className="status-badge badge-completed">Đạt chỉ tiêu</span>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </section>
  );
}

