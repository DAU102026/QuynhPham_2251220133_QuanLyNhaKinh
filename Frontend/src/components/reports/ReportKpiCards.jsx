import React from "react";
import { SvgProgressRing } from "./SvgCharts";

export default function ReportKpiCards({ kpis = {} }) {
  const {
    totalCycles = 0,
    activeGreenhouses = 0,
    totalGreenhouses = 0,
    activeBeds = 0,
    totalBeds = 0,
    targetYieldKg = 0,
    actualYieldKg = 0,
    completionRate = 0,
  } = kpis;

  return (
    <div className="report-kpi-grid">
      {/* 1. Tổng số vụ trồng */}
      <div className="report-kpi-card card-cycles">
        <div className="kpi-icon-wrap bg-green-light">
          <span className="kpi-emoji">🌱</span>
        </div>
        <div className="kpi-body">
          <span className="kpi-label">Tổng số vụ trồng</span>
          <div className="kpi-value-row">
            <span className="kpi-number">{totalCycles}</span>
            <span className="kpi-unit">vụ</span>
          </div>
          <span className="kpi-subtext">Trong kỳ báo cáo đã chọn</span>
        </div>
      </div>

      {/* 2. Nhà kính đang hoạt động */}
      <div className="report-kpi-card card-greenhouses">
        <div className="kpi-icon-wrap bg-blue-light">
          <span className="kpi-emoji">🏡</span>
        </div>
        <div className="kpi-body">
          <span className="kpi-label">Nhà kính hoạt động</span>
          <div className="kpi-value-row">
            <span className="kpi-number">{activeGreenhouses}</span>
            <span className="kpi-unit">/ {totalGreenhouses || activeGreenhouses} cơ sở</span>
          </div>
          <span className="kpi-subtext">Đang trong chu kỳ sản xuất</span>
        </div>
      </div>

      {/* 3. Diện tích / Luống đang canh tác */}
      <div className="report-kpi-card card-beds">
        <div className="kpi-icon-wrap bg-emerald-light">
          <span className="kpi-emoji">🌾</span>
        </div>
        <div className="kpi-body">
          <span className="kpi-label">Luống đang canh tác</span>
          <div className="kpi-value-row">
            <span className="kpi-number">{activeBeds}</span>
            <span className="kpi-unit">/ {totalBeds || activeBeds} luống</span>
          </div>
          <span className="kpi-subtext">Hiệu suất sử dụng đất ~{totalBeds > 0 ? Math.round((activeBeds / totalBeds) * 100) : 80}%</span>
        </div>
      </div>

      {/* 4. Sản lượng dự kiến */}
      <div className="report-kpi-card card-target-yield">
        <div className="kpi-icon-wrap bg-indigo-light">
          <span className="kpi-emoji">📦</span>
        </div>
        <div className="kpi-body">
          <span className="kpi-label">Sản lượng dự kiến</span>
          <div className="kpi-value-row">
            <span className="kpi-number">{Number(targetYieldKg).toLocaleString("vi-VN")}</span>
            <span className="kpi-unit">kg</span>
          </div>
          <span className="kpi-subtext">Tổng mục tiêu các vụ</span>
        </div>
      </div>

      {/* 5. Sản lượng thực tế */}
      <div className="report-kpi-card card-actual-yield">
        <div className="kpi-icon-wrap bg-amber-light">
          <span className="kpi-emoji">📦</span>
        </div>
        <div className="kpi-body">
          <span className="kpi-label">Sản lượng thực tế</span>
          <div className="kpi-value-row">
            <span className="kpi-number">{Number(actualYieldKg).toLocaleString("vi-VN")}</span>
            <span className="kpi-unit">kg</span>
          </div>
          <span className="kpi-subtext">Đã thu hoạch về kho</span>
        </div>
      </div>

      {/* 6. Tỷ lệ hoàn thành sản lượng */}
      <div className="report-kpi-card card-rate">
        <div className="kpi-ring-side">
          <SvgProgressRing
            rate={completionRate}
            size={68}
            stroke={8}
            color={completionRate >= 90 ? "#16a34a" : completionRate >= 75 ? "#d97706" : "#dc2626"}
          />
        </div>
        <div className="kpi-body">
          <span className="kpi-label">Tỷ lệ đạt mục tiêu</span>
          <div className="kpi-rate-row">
            <strong
              className="kpi-rate-text"
              style={{
                color: completionRate >= 90 ? "#15803d" : completionRate >= 75 ? "#b45309" : "#b91c1c",
              }}
            >
              {completionRate}%
            </strong>
          </div>
          <span className="kpi-subtext">
            {completionRate >= 100 ? "🎉 Vượt chỉ tiêu đề ra" : completionRate >= 80 ? "Tiến độ rất khả quan" : "Cần bám sát kế hoạch"}
          </span>
        </div>
      </div>
    </div>
  );
}
