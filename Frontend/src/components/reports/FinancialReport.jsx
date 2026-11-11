import React from "react";

const formatVND = (val) => {
  return (Number(val) || 0).toLocaleString("vi-VN") + " VNĐ";
};

export default function FinancialReport({ financeReport = {} }) {
  const {
    totalRevenue = 0,
    totalExpenses = 0,
    totalGrossProfit = 0,
    overallMarginRate = 0,
    byGreenhouse = [],
  } = financeReport;

  // Lấy vai trò người dùng hiện tại từ localStorage
  const userRole = (() => {
    try {
      const u = JSON.parse(localStorage.getItem("user") || "{}");
      return u.role || "admin";
    } catch (e) {
      return "admin";
    }
  })();

  const isManagement = ["admin", "manager"].includes(userRole.toLowerCase());

  if (!byGreenhouse || byGreenhouse.length === 0) {
    return (
      <section className="report-section-card">
        <div className="section-card-header">
          <div className="header-title-box">
            <span className="section-badge">TC-REP-010</span>
            <h2>📈 Báo cáo Doanh thu &amp; Hiệu quả tài chính</h2>
            <p className="section-desc">
              Phân tích doanh thu nông sản, chi phí vận hành và tỷ suất lợi nhuận gộp theo từng nhà kính
            </p>
          </div>
        </div>
        <div className="empty-report-state">
          <div className="empty-icon">📊</div>
          <h3>Không có dữ liệu phát sinh trong khoảng thời gian đã chọn</h3>
          <p>Chưa có giao dịch hoặc sản lượng ghi nhận trong khoảng thời gian này.</p>
        </div>
      </section>
    );
  }

  return (
    <section className="report-section-card" id="financial-report-card">
      <div className="section-card-header">
        <div className="header-title-box">
          <span className="section-badge">TC-REP-010</span>
          <h2>📈 Báo cáo Doanh thu &amp; Lợi nhuận</h2>
          <p className="section-desc">
            Báo cáo tài chính phân bổ theo nhà kính: Doanh thu bán hàng, Chi phí vật tư, Lợi nhuận gộp &amp; Tỷ suất sinh lời
          </p>
        </div>
        <div className="section-header-meta">
          <span className="category-pill" style={{ background: "#f0fdf4", color: "#16a34a", border: "1px solid #bbf7d0", fontWeight: "600" }}>
            🔒 {isManagement ? "Quyền Quản Trị / Quản Lý: Đã xác thực" : "Chế độ xem Báo cáo công khai"}
          </span>
        </div>
      </div>

      {/* 4 THẺ KPI TÀI CHÍNH BẮT BUỘC THEO TC-REP-010 */}
      <div className="finance-kpi-grid">
        <div className="finance-kpi-card kpi-revenue">
          <div className="kpi-card-header">
            <span className="kpi-icon">💰</span>
            <span className="kpi-tag">Tổng doanh thu</span>
          </div>
          <strong className="kpi-main-number">{formatVND(totalRevenue)}</strong>
          <span className="kpi-foot-note">Nông sản xuất kho &amp; đã bàn giao</span>
        </div>

        <div className="finance-kpi-card kpi-expenses">
          <div className="kpi-card-header">
            <span className="kpi-icon">🧾</span>
            <span className="kpi-tag">Tổng chi phí</span>
          </div>
          <strong className="kpi-main-number">{formatVND(totalExpenses)}</strong>
          <span className="kpi-foot-note">Vật tư, giống, điện nước &amp; vận hành</span>
        </div>

        <div className="finance-kpi-card kpi-profit">
          <div className="kpi-card-header">
            <span className="kpi-icon">💹</span>
            <span className="kpi-tag">Lợi nhuận gộp</span>
          </div>
          <strong
            className="kpi-main-number"
            style={{ color: totalGrossProfit >= 0 ? "#16a34a" : "#dc2626" }}
          >
            {formatVND(totalGrossProfit)}
          </strong>
          <span className="kpi-foot-note">Doanh thu trừ Chi phí thực tế</span>
        </div>

        <div className="finance-kpi-card kpi-margin">
          <div className="kpi-card-header">
            <span className="kpi-icon">📊</span>
            <span className="kpi-tag">Tỷ suất LN gộp</span>
          </div>
          <strong
            className="kpi-main-number"
            style={{ color: overallMarginRate >= 20 ? "#0284c7" : "#d97706" }}
          >
            {overallMarginRate}%
          </strong>
          <span className="kpi-foot-note">Gross Profit Margin toàn trang trại</span>
        </div>
      </div>

      {/* BẢNG TÀI CHÍNH CHI TIẾT THEO TỪNG NHÀ KÍNH */}
      <div className="report-sub-card table-sub-card" style={{ marginTop: "1.5rem" }}>
        <div className="sub-card-header">
          <h3>Bảng hiệu quả tài chính theo từng cơ sở nhà kính</h3>
          <span className="sub-card-tag">Công thức tự động = Doanh thu - Chi phí</span>
        </div>

        <div className="report-table-responsive">
          <table className="report-data-table">
            <thead>
              <tr>
                <th>Cơ sở nhà kính</th>
                <th style={{ textAlign: "right" }}>Diện tích (m²)</th>
                <th style={{ textAlign: "right" }}>Doanh thu (VNĐ)</th>
                <th style={{ textAlign: "right" }}>Chi phí (VNĐ)</th>
                <th style={{ textAlign: "right" }}>Lợi nhuận gộp (VNĐ)</th>
                <th style={{ textAlign: "right" }}>Tỷ suất LN (%)</th>
                <th>Đánh giá hiệu quả</th>
              </tr>
            </thead>
            <tbody>
              {byGreenhouse.map((gh) => {
                const isProfitable = gh.grossProfit >= 0;
                let ratingLabel = "Hiệu quả cao";
                let ratingColor = "#16a34a";
                if (!isProfitable) {
                  ratingLabel = "Cần tối ưu chi phí";
                  ratingColor = "#dc2626";
                } else if (gh.grossMarginRate < 25) {
                  ratingLabel = "Mức trung bình";
                  ratingColor = "#d97706";
                }

                return (
                  <tr key={gh.id}>
                    <td>
                      <strong>🏡 {gh.name}</strong>
                      <div style={{ fontSize: "11px", color: "#64748b" }}>
                        {gh.cropCyclesCount} vụ canh tác • {Number(gh.harvestYieldKg).toLocaleString("vi-VN")} kg thu hoạch
                      </div>
                    </td>
                    <td style={{ textAlign: "right", color: "#475569" }}>
                      {Number(gh.area).toLocaleString("vi-VN")} m²
                    </td>
                    <td style={{ textAlign: "right", fontWeight: "700", color: "#0f172a" }}>
                      {formatVND(gh.revenue)}
                    </td>
                    <td style={{ textAlign: "right", color: "#64748b" }}>
                      {formatVND(gh.expenses)}
                    </td>
                    <td
                      style={{
                        textAlign: "right",
                        fontWeight: "800",
                        color: isProfitable ? "#16a34a" : "#dc2626",
                      }}
                    >
                      {formatVND(gh.grossProfit)}
                    </td>
                    <td
                      style={{
                        textAlign: "right",
                        fontWeight: "700",
                        color: isProfitable ? "#0284c7" : "#dc2626",
                      }}
                    >
                      {gh.grossMarginRate}%
                    </td>
                    <td>
                      <span
                        className="status-badge"
                        style={{
                          backgroundColor: `${ratingColor}15`,
                          color: ratingColor,
                          borderColor: ratingColor,
                        }}
                      >
                        {ratingLabel}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="table-total-row">
                <td>
                  <strong>TỔNG CỘNG TOÀN FARM (SUM)</strong>
                </td>
                <td style={{ textAlign: "right", fontWeight: "700" }}>
                  {byGreenhouse.reduce((s, g) => s + (g.area || 0), 0).toLocaleString("vi-VN")} m²
                </td>
                <td style={{ textAlign: "right", fontWeight: "800", color: "#0f172a" }}>
                  {formatVND(totalRevenue)}
                </td>
                <td style={{ textAlign: "right", fontWeight: "800", color: "#64748b" }}>
                  {formatVND(totalExpenses)}
                </td>
                <td
                  style={{
                    textAlign: "right",
                    fontWeight: "800",
                    color: totalGrossProfit >= 0 ? "#16a34a" : "#dc2626",
                  }}
                >
                  {formatVND(totalGrossProfit)}
                </td>
                <td style={{ textAlign: "right", fontWeight: "800", color: "#0284c7" }}>
                  {overallMarginRate}%
                </td>
                <td>
                  <span className="status-badge badge-completed">Tổng hợp thành công</span>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </section>
  );
}

