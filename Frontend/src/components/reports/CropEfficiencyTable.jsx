import React, { useState, useEffect } from "react";
import Pagination, { paginateItems } from "../common/Pagination";

const EFFICIENCY_PAGE_SIZE = 10;

export default function CropEfficiencyTable({
  efficiencyList = [],
}) {
  const [filterTier, setFilterTier] = useState("all");
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    setCurrentPage(1);
  }, [efficiencyList.length]);

  const filtered = efficiencyList.filter((item) => {
    if (filterTier === "all") return true;
    return item.efficiencyTier === filterTier;
  });

  return (
    <section className="report-section-card">
      <div className="section-card-header">
        <div className="header-title-box">
          <span className="section-badge">Module 09</span>
          <h2>📈 Bảng tổng hợp hiệu quả & Đạt chỉ tiêu vụ trồng</h2>
          <p className="section-desc">
            Đánh giá tỷ lệ hoàn thành kế hoạch sản lượng, phân loại các vụ vượt chỉ tiêu và các vụ cần can thiệp kỹ thuật
          </p>
        </div>

        {/* BỘ LỌC PHÂN HẠNG */}
        <div className="tier-filter-buttons">
          <button
            type="button"
            className={`btn-tier ${filterTier === "all" ? "active" : ""}`}
            onClick={() => {
              setFilterTier("all");
              setCurrentPage(1);
            }}
          >
            Tất cả vụ ({efficiencyList.length})
          </button>
          <button
            type="button"
            className={`btn-tier tier-exceeded ${filterTier === "exceeded" ? "active" : ""}`}
            onClick={() => {
              setFilterTier("exceeded");
              setCurrentPage(1);
            }}
          >
            Đạt / Vượt (≥100%)
          </button>
          <button
            type="button"
            className={`btn-tier tier-near ${filterTier === "near_target" ? "active" : ""}`}
            onClick={() => {
              setFilterTier("near_target");
              setCurrentPage(1);
            }}
          >
            Gần đạt (80–99%)
          </button>
          <button
            type="button"
            className={`btn-tier tier-warn ${filterTier === "needs_monitoring" ? "active" : ""}`}
            onClick={() => {
              setFilterTier("needs_monitoring");
              setCurrentPage(1);
            }}
          >
            Cần theo dõi (&lt;80%)
          </button>
        </div>
      </div>

      <div className="report-table-responsive">
        <table className="report-data-table">
          <thead>
            <tr>
              <th>Vụ trồng</th>
              <th>Cây trồng</th>
              <th style={{ textAlign: "right" }}>Mục tiêu (kg)</th>
              <th style={{ textAlign: "right" }}>Thực tế (kg)</th>
              <th style={{ textAlign: "center" }}>Tỷ lệ đạt (%)</th>
              <th>Đánh giá hiệu quả</th>
              <th>Trạng thái vụ</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan="7" className="empty-table-row">
                  Không tìm thấy vụ trồng trong phân hạng này
                </td>
              </tr>
            ) : (
              paginateItems(filtered, currentPage, EFFICIENCY_PAGE_SIZE).map((item) => (
                <tr key={item.id}>
                  <td className="font-semibold">{item.cycleName}</td>
                  <td>{item.crop}</td>
                  <td style={{ textAlign: "right", color: "#64748b" }}>
                    {item.targetYieldKg?.toLocaleString("vi-VN")}
                  </td>
                  <td style={{ textAlign: "right", fontWeight: "700" }}>
                    {item.actualYieldKg?.toLocaleString("vi-VN")}
                  </td>
                  <td style={{ textAlign: "center" }}>
                    <div className="rate-cell-flex">
                      <div className="mini-progress-bar">
                        <div
                          className="mini-bar-fill"
                          style={{
                            width: `${Math.min(item.achievementRate, 100)}%`,
                            backgroundColor: item.tierColor,
                          }}
                        />
                      </div>
                      <span className="rate-number" style={{ color: item.tierColor, fontWeight: "700" }}>
                        {item.achievementRate}%
                      </span>
                    </div>
                  </td>
                  <td>
                    <span
                      className="efficiency-tier-tag"
                      style={{
                        backgroundColor: `${item.tierColor}18`,
                        color: item.tierColor,
                        borderColor: `${item.tierColor}44`,
                      }}
                    >
                      {item.tierLabel}
                    </span>
                  </td>
                  <td>
                    <span className={`status-badge status-${item.status?.toLowerCase()}`}>
                      {item.statusLabel}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <Pagination
        currentPage={currentPage}
        totalItems={filtered.length}
        pageSize={EFFICIENCY_PAGE_SIZE}
        onPageChange={setCurrentPage}
        itemLabel="vụ trồng"
      />
    </section>
  );
}
