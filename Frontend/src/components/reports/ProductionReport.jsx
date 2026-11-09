import React, { useState } from "react";
import { SvgGroupedBarChart } from "./SvgCharts";

export default function ProductionReport({
  productionTrends = {},
  kpis = {},
}) {
  const [viewMode, setViewMode] = useState("byMonth"); // 'byDay' | 'byWeek' | 'byMonth'

  const currentData = productionTrends[viewMode] || productionTrends.byMonth || [];

  const totalTargetInPeriod = currentData.reduce((sum, d) => sum + (d.target || 0), 0);
  const totalActualInPeriod = currentData.reduce((sum, d) => sum + (d.actual || 0), 0);
  const achievementRate = totalTargetInPeriod > 0
    ? Math.round((totalActualInPeriod / totalTargetInPeriod) * 1000) / 10
    : 0;

  return (
    <section className="report-section-card">
      <div className="section-card-header">
        <div className="header-title-box">
          <span className="section-badge">Module 02</span>
          <h2>📦 Báo cáo sản lượng</h2>
          <p className="section-desc">
            Theo dõi sản lượng mục tiêu so với sản lượng thu hoạch thực tế qua các mốc thời gian
          </p>
        </div>

        {/* Nút chuyển đổi Ngày / Tuần / Tháng */}
        <div className="view-mode-tabs">
          <button
            type="button"
            className={`tab-btn ${viewMode === "byDay" ? "active" : ""}`}
            onClick={() => setViewMode("byDay")}
          >
            Theo Ngày
          </button>
          <button
            type="button"
            className={`tab-btn ${viewMode === "byWeek" ? "active" : ""}`}
            onClick={() => setViewMode("byWeek")}
          >
            Theo Tuần
          </button>
          <button
            type="button"
            className={`tab-btn ${viewMode === "byMonth" ? "active" : ""}`}
            onClick={() => setViewMode("byMonth")}
          >
            Theo Tháng
          </button>
        </div>
      </div>

      {/* HIGHLIGHT BANNER: TỶ LỆ ĐẠT MỤC TIÊU */}
      <div className="production-achievement-banner">
        <div className="achievement-stat">
          <span className="banner-label">Tổng thực tế / Mục tiêu trong kỳ:</span>
          <strong className="banner-numbers">
            {totalActualInPeriod.toLocaleString("vi-VN")} / {totalTargetInPeriod.toLocaleString("vi-VN")} kg
          </strong>
        </div>
        <div className="achievement-badge-box">
          <span className="rate-arrow">➜</span>
          <span
            className="achievement-percent"
            style={{
              backgroundColor: achievementRate >= 95 ? "#dcfce7" : achievementRate >= 80 ? "#fef3c7" : "#fee2e2",
              color: achievementRate >= 95 ? "#15803d" : achievementRate >= 80 ? "#b45309" : "#b91c1c",
            }}
          >
            Tỷ lệ đạt: {achievementRate}%
          </span>
        </div>
      </div>

      {/* BIỂU ĐỒ CỘT ĐÔI SO SÁNH */}
      <div className="production-chart-box">
        <SvgGroupedBarChart data={currentData} height={280} unit="kg" />
      </div>
    </section>
  );
}
