import React, { useState, useEffect } from "react";
import { SvgBarChart } from "./SvgCharts";
import Pagination, { paginateItems } from "../common/Pagination";

const HARVEST_TABLE_PAGE_SIZE = 10;

export default function ProductReport({
  productReport = {},
}) {
  const {
    totalHarvestedKg = 0,
    inStockKg = 0,
    exportedKg = 0,
    rejectedKg = 0,
    totalProductBatches = 0,
    harvestByCrop = [],
  } = productReport;

  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    setCurrentPage(1);
  }, [harvestByCrop.length]);

  return (
    <section className="report-section-card">
      <div className="section-card-header">
        <div className="header-title-box">
          <span className="section-badge">Module 07</span>
          <h2>📦 Báo cáo kho thành phẩm & Thu hoạch</h2>
          <p className="section-desc">
            Sản lượng rau củ quả đã thu hoạch, luân chuyển xuất kho và phân bổ theo từng loại cây
          </p>
        </div>
      </div>

      {/* CÁC THẺ KPI SẢN PHẨM */}
      <div className="product-report-kpi-grid">
        <div className="prod-kpi-pill">
          <span className="prod-kpi-icon">🌾</span>
          <div>
            <span className="prod-kpi-label">Tổng đã thu hoạch</span>
            <strong className="prod-kpi-val">{Number(totalHarvestedKg).toLocaleString("vi-VN")} kg</strong>
          </div>
        </div>

        <div className="prod-kpi-pill">
          <span className="prod-kpi-icon">🏬</span>
          <div>
            <span className="prod-kpi-label">Đang trong kho lạnh</span>
            <strong className="prod-kpi-val text-primary">{Number(inStockKg).toLocaleString("vi-VN")} kg</strong>
          </div>
        </div>

        <div className="prod-kpi-pill">
          <span className="prod-kpi-icon">🚚</span>
          <div>
            <span className="prod-kpi-label">Đã xuất bán / giao</span>
            <strong className="prod-kpi-val text-emerald">{Number(exportedKg).toLocaleString("vi-VN")} kg</strong>
          </div>
        </div>

        <div className="prod-kpi-pill">
          <span className="prod-kpi-icon">🗑️</span>
          <div>
            <span className="prod-kpi-label">Bị loại / Hao hụt</span>
            <strong className="prod-kpi-val text-danger">{Number(rejectedKg).toLocaleString("vi-VN")} kg</strong>
          </div>
        </div>

        <div className="prod-kpi-pill">
          <span className="prod-kpi-icon">🏷️</span>
          <div>
            <span className="prod-kpi-label">Tổng số lô sản phẩm</span>
            <strong className="prod-kpi-val">{totalProductBatches} lô</strong>
          </div>
        </div>
      </div>

      {/* BIỂU ĐỒ & BẢNG SẢN LƯỢNG THU HOẠCH THEO LOẠI CÂY */}
      <div className="product-harvest-row">
        <div className="report-sub-card">
          <div className="sub-card-header">
            <h3>Sản lượng thu hoạch theo loại cây (kg)</h3>
            <span className="sub-card-tag">Biểu đồ</span>
          </div>
          <SvgBarChart data={harvestByCrop} valueUnit="kg" height={240} visibleBars={8} />
        </div>

        <div className="report-sub-card">
          <div className="sub-card-header">
            <h3>Bảng chi tiết sản lượng từng loại cây</h3>
            <span className="sub-card-tag">Bảng số liệu</span>
          </div>
          <div className="report-table-responsive">
            <table className="report-data-table">
              <thead>
                <tr>
                  <th>Cây trồng</th>
                  <th style={{ textAlign: "right" }}>Sản lượng (kg)</th>
                  <th style={{ textAlign: "right" }}>Tỷ trọng (%)</th>
                </tr>
              </thead>
              <tbody>
                {harvestByCrop.length === 0 ? (
                  <tr className="empty-table-row">
                    <td colSpan={3}>Chưa có dữ liệu sản lượng thu hoạch</td>
                  </tr>
                ) : (
                  paginateItems(harvestByCrop, currentPage, HARVEST_TABLE_PAGE_SIZE).map((item, idx) => {
                    const pct = totalHarvestedKg > 0 ? Math.round((item.yieldKg / totalHarvestedKg) * 1000) / 10 : 0;
                    return (
                      <tr key={idx}>
                        <td className="font-semibold">
                          <span className="crop-color-indicator" style={{ backgroundColor: item.color }} />
                          {item.crop}
                        </td>
                        <td style={{ textAlign: "right", fontWeight: "700" }}>
                          {Number(item.yieldKg).toLocaleString("vi-VN")} kg
                        </td>
                        <td style={{ textAlign: "right", color: "#64748b" }}>
                          {pct}%
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <Pagination
            currentPage={currentPage}
            totalItems={harvestByCrop.length}
            pageSize={HARVEST_TABLE_PAGE_SIZE}
            onPageChange={setCurrentPage}
            itemLabel="loại cây"
          />
        </div>
      </div>
    </section>
  );
}
