import React from "react";
import { SvgBarChart } from "./SvgCharts";

export default function CropCompositionReport({
  cropComposition = [],
  seedStats = {},
}) {
  const {
    totalSeedsUsed = 0,
    seedsInStock = 0,
    activeBatches = 0,
    exhaustedBatches = 0,
  } = seedStats;

  return (
    <section className="report-section-card">
      <div className="section-card-header">
        <div className="header-title-box">
          <span className="section-badge">Module 03</span>
          <h2>🌱 Cơ cấu cây trồng & Thống kê giống</h2>
          <p className="section-desc">
            Phân bố số lượng vụ mùa theo các chủng loại cây trồng và hiện trạng sử dụng hạt giống
          </p>
        </div>
      </div>

      <div className="crop-composition-grid">
        {/* CỘT TRÁI: BIỂU ĐỒ CƠ CẤU CÂY TRỒNG */}
        <div className="report-sub-card">
          <div className="sub-card-header">
            <h3>Số lượng vụ mùa theo loại cây</h3>
            <span className="sub-card-tag">Đơn vị: vụ</span>
          </div>
          <SvgBarChart data={cropComposition} valueUnit="vụ" height={220} visibleBars={10} />
        </div>

        {/* CỘT PHẢI: CHỈ SỐ HẠT GIỐNG ĐÃ SỬ DỤNG VÀ TRONG KHO */}
        <div className="report-sub-card seed-stats-sub-card">
          <div className="sub-card-header">
            <h3>Tổng hợp hạt giống & Cây con</h3>
            <span className="sub-card-tag">Kho lưu trữ</span>
          </div>

          <div className="seed-stat-mini-grid">
            <div className="seed-stat-item">
              <span className="seed-stat-icon">🌱</span>
              <div className="seed-stat-content">
                <span className="stat-label">Tổng cây/hạt đã sử dụng</span>
                <strong className="stat-val">{Number(totalSeedsUsed).toLocaleString("vi-VN")}</strong>
                <small className="stat-unit">hạt / cây con</small>
              </div>
            </div>

            <div className="seed-stat-item">
              <span className="seed-stat-icon">📦</span>
              <div className="seed-stat-content">
                <span className="stat-label">Giống còn trong kho</span>
                <strong className="stat-val">{Number(seedsInStock).toLocaleString("vi-VN")}</strong>
                <small className="stat-unit">hạt / cây giống sẵn sàng</small>
              </div>
            </div>

            <div className="seed-stat-item">
              <span className="seed-stat-icon">🏷️</span>
              <div className="seed-stat-content">
                <span className="stat-label">Lô giống đang sử dụng</span>
                <strong className="stat-val text-emerald">{activeBatches}</strong>
                <small className="stat-unit">lô đang phục vụ các vụ</small>
              </div>
            </div>

            <div className="seed-stat-item">
              <span className="seed-stat-icon">🏁</span>
              <div className="seed-stat-content">
                <span className="stat-label">Lô giống đã dùng hết</span>
                <strong className="stat-val text-muted">{exhaustedBatches}</strong>
                <small className="stat-unit">lô đã hoàn thành chu kỳ</small>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
