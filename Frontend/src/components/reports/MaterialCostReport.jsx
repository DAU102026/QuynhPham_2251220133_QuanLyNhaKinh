import React from "react";
import { SvgDonutChart } from "./SvgCharts";

const formatVND = (val) => {
  return (Number(val) || 0).toLocaleString("vi-VN") + " VNĐ";
};

export default function MaterialCostReport({ materialCostsReport = {} }) {
  const { totalCost = 0, breakdown = [], chartData = [] } = materialCostsReport;

  if (!breakdown || breakdown.length === 0 || totalCost === 0) {
    return (
      <section className="report-section-card">
        <div className="section-card-header">
          <div className="header-title-box">
            <span className="section-badge">TC-REP-006</span>
            <h2>💰 Báo cáo chi phí vật tư canh tác</h2>
            <p className="section-desc">
              Thống kê chi phí phân bón, hạt giống, thuốc BVTV sinh học và điện nước tưới tiêu
            </p>
          </div>
        </div>
        <div className="empty-report-state">
          <div className="empty-icon">📦</div>
          <h3>Không có dữ liệu phát sinh trong khoảng thời gian đã chọn</h3>
          <p>Vui lòng chọn khoảng thời gian khác hoặc kiểm tra lại bộ lọc cơ sở nhà kính.</p>
        </div>
      </section>
    );
  }

  return (
    <section className="report-section-card" id="material-cost-report-card">
      <div className="section-card-header">
        <div className="header-title-box">
          <span className="section-badge">TC-REP-006</span>
          <h2>💰 Báo cáo chi phí vật tư canh tác</h2>
          <p className="section-desc">
            Phân tích cơ cấu và định mức sử dụng vật tư (Phân bón, Hạt giống, Thuốc BVTV, Điện/Nước)
          </p>
        </div>
        <div className="section-header-meta">
          <span className="meta-badge-total">
            Tổng chi phí: <strong>{formatVND(totalCost)}</strong>
          </span>
        </div>
      </div>

      <div className="material-report-grid">
        {/* CỘT TRÁI: BIỂU ĐỒ DONUT CƠ CẤU CHI PHÍ VẬT TƯ */}
        <div className="report-sub-card chart-sub-card">
          <div className="sub-card-header">
            <h3>Cơ cấu chi phí vật tư</h3>
            <span className="sub-card-tag">Tỷ lệ %</span>
          </div>
          <SvgDonutChart
            data={chartData}
            totalLabel="Tổng VNĐ"
            size={220}
          />
        </div>

        {/* CỘT PHẢI: BẢNG KÊ CHI TIẾT VẬT TƯ SỬ DỤNG */}
        <div className="report-sub-card table-sub-card">
          <div className="sub-card-header">
            <h3>Bảng danh mục vật tư sử dụng</h3>
            <span className="sub-card-tag">100% Số liệu thực tế</span>
          </div>

          <div className="report-table-responsive">
            <table className="report-data-table">
              <thead>
                <tr>
                  <th>Hạng mục vật tư</th>
                  <th>Phân loại</th>
                  <th style={{ textAlign: "right" }}>Số lượng</th>
                  <th>Đơn vị</th>
                  <th style={{ textAlign: "right" }}>Đơn giá</th>
                  <th style={{ textAlign: "right" }}>Thành tiền (VNĐ)</th>
                  <th style={{ textAlign: "right" }}>Tỷ lệ (%)</th>
                </tr>
              </thead>
              <tbody>
                {breakdown.map((item) => (
                  <tr key={item.key}>
                    <td>
                      <div className="item-with-color-dot">
                        <span
                          className="color-dot"
                          style={{ backgroundColor: item.color || "#10b981" }}
                        ></span>
                        <strong className="item-name">{item.name}</strong>
                      </div>
                    </td>
                    <td>
                      <span className="category-pill">{item.category}</span>
                    </td>
                    <td style={{ textAlign: "right", fontWeight: "600" }}>
                      {Number(item.quantity).toLocaleString("vi-VN")}
                    </td>
                    <td>{item.unit}</td>
                    <td style={{ textAlign: "right", color: "#64748b" }}>
                      {formatVND(item.unitPrice)}
                    </td>
                    <td style={{ textAlign: "right", fontWeight: "700", color: "#0f172a" }}>
                      {formatVND(item.totalCost)}
                    </td>
                    <td style={{ textAlign: "right", fontWeight: "700", color: "#16a34a" }}>
                      {item.percentage}%
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="table-total-row">
                  <td colSpan={5}>
                    <strong>TỔNG CỘNG CHI PHÍ VẬT TƯ (SUM)</strong>
                  </td>
                  <td style={{ textAlign: "right", fontWeight: "800", color: "#15803d" }}>
                    {formatVND(totalCost)}
                  </td>
                  <td style={{ textAlign: "right", fontWeight: "800", color: "#15803d" }}>
                    100.0%
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}

