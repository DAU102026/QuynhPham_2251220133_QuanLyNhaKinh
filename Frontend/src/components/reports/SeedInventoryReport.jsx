import React from "react";
import { SvgDonutChart } from "./SvgCharts";

export default function SeedInventoryReport({
  seedInventory = {},
}) {
  const {
    totalBatches = 0,
    byStatus = { available: 0, reserved: 0, exhausted: 0, discontinued: 0 },
    byQuality = { passed: 0, testing: 0, failed: 0 },
  } = seedInventory;

  const statusDonutData = [
    { label: "Còn hàng", count: byStatus.available || 0, color: "#16a34a" },
    { label: "Giữ cho kế hoạch", count: byStatus.reserved || 0, color: "#0284c7" },
    { label: "Đã sử dụng hết", count: byStatus.exhausted || 0, color: "#64748b" },
    { label: "Ngừng sử dụng", count: byStatus.discontinued || 0, color: "#ef4444" },
  ];

  const qualityDonutData = [
    { label: "Đạt chuẩn xuất sắc", count: byQuality.passed || 0, color: "#10b981" },
    { label: "Đang kiểm nghiệm", count: byQuality.testing || 0, color: "#f59e0b" },
    { label: "Không đạt chuẩn", count: byQuality.failed || 0, color: "#f43f5e" },
  ];

  return (
    <section className="report-section-card">
      <div className="section-card-header">
        <div className="header-title-box">
          <span className="section-badge">Module 06</span>
          <h2>🌱 Báo cáo kho hạt giống & Kiểm định chất lượng</h2>
          <p className="section-desc">
            Theo dõi tình trạng sẵn sàng của các lô hạt giống và kết quả kiểm định phẩm cấp trước gieo
          </p>
        </div>
      </div>

      <div className="seed-report-grid">
        {/* BIỂU ĐỒ 1: TRẠNG THÁI KHO GIỐNG */}
        <div className="report-sub-card">
          <div className="sub-card-header">
            <h3>Trạng thái kho giống ({totalBatches} lô)</h3>
            <span className="sub-card-tag">Tồn kho</span>
          </div>
          <SvgDonutChart
            data={statusDonutData}
            totalLabel="Tổng lô giống"
            size={180}
          />
        </div>

        {/* BIỂU ĐỒ 2: TÌNH TRẠNG CHẤT LƯỢNG */}
        <div className="report-sub-card">
          <div className="sub-card-header">
            <h3>Tình trạng chất lượng hạt giống</h3>
            <span className="sub-card-tag">Kiểm định</span>
          </div>
          <SvgDonutChart
            data={qualityDonutData}
            totalLabel="Đã kiểm định"
            size={180}
          />
        </div>
      </div>
    </section>
  );
}
