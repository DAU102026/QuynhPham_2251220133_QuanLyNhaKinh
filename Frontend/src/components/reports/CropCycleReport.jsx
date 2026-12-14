import React, { useState, useEffect } from "react";
import { SvgDonutChart } from "./SvgCharts";
import CropCycleDetailModal from "./CropCycleDetailModal";
import Pagination, { paginateItems } from "../common/Pagination";
import { removeVietnameseTones } from "../../services/reportService";

const CYCLES_PAGE_SIZE = 10;

export default function CropCycleReport({
  statusDistribution = [],
  cyclesList = [],
}) {
  const [selectedCycle, setSelectedCycle] = useState(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    setCurrentPage(1);
  }, [cyclesList.length]);

  const normalizedSearch = removeVietnameseTones(searchTerm);

  const filteredList = cyclesList.filter((c) => {
    const normName = removeVietnameseTones(c.name);
    const normCrop = removeVietnameseTones(c.crop);
    const normGh = removeVietnameseTones(c.greenhouseName);

    const matchSearch =
      !normalizedSearch ||
      normName.includes(normalizedSearch) ||
      normCrop.includes(normalizedSearch) ||
      normGh.includes(normalizedSearch) ||
      (c.cycleCode && removeVietnameseTones(c.cycleCode).includes(normalizedSearch));

    const matchStatus = statusFilter === "all" || c.status === statusFilter;
    return matchSearch && matchStatus;
  });

  return (
    <section className="report-section-card">
      <div className="section-card-header">
        <div className="header-title-box">
          <span className="section-badge">Module 01</span>
          <h2>🌱 Báo cáo tình hình vụ trồng</h2>
          <p className="section-desc">
            Thống kê tiến độ chu kỳ mùa vụ, trạng thái các giai đoạn gieo trồng và thu hoạch
          </p>
        </div>
      </div>

      <div className="crop-cycle-report-grid">
        {/* CỘT TRÁI: BIỂU ĐỒ DONUT TRẠNG THÁI */}
        <div className="report-sub-card chart-sub-card">
          <div className="sub-card-header">
            <h3>Cơ cấu trạng thái vụ trồng</h3>
            <span className="sub-card-tag">Tỷ lệ %</span>
          </div>
          <SvgDonutChart
            data={statusDistribution}
            totalLabel="Tổng số vụ"
            size={200}
          />
        </div>

        {/* CỘT PHẢI: BẢNG DANH SÁCH VỤ TRỒNG */}
        <div className="report-sub-card table-sub-card">
          <div className="table-toolbar">
            <div className="search-box">
              <span className="search-icon">🔍</span>
              <input
                type="text"
                className="table-search-input"
                placeholder="Tìm tên vụ, cây trồng, nhà kính..."
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setCurrentPage(1);
                }}
              />
            </div>
            <select
              className="table-filter-select"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setCurrentPage(1);
              }}
            >
              <option value="all">Tất cả trạng thái</option>
              <option value="ACTIVE">Đang trồng</option>
              <option value="HARVESTING">Đang thu hoạch</option>
              <option value="PLANNED">Dự kiến</option>
              <option value="COMPLETED">Hoàn thành</option>
              <option value="CANCELLED">Đã hủy</option>
            </select>
          </div>

          <div className="report-table-responsive">
            <table className="report-data-table">
              <thead>
                <tr>
                  <th>Vụ trồng</th>
                  <th>Cây trồng</th>
                  <th>Nhà kính</th>
                  <th>Luống</th>
                  <th>Ngày bắt đầu</th>
                  <th>Thu hoạch dự kiến</th>
                  <th>Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {filteredList.length === 0 ? (
                  <tr>
                    <td colSpan="7" className="empty-table-row">
                      Không tìm thấy vụ trồng phù hợp với bộ lọc
                    </td>
                  </tr>
                ) : (
                  paginateItems(filteredList, currentPage, CYCLES_PAGE_SIZE).map((cycle) => (
                    <tr
                      key={cycle.id}
                      className="clickable-row"
                      onClick={() => setSelectedCycle(cycle)}
                      title="Bấm để xem chi tiết vụ trồng này"
                    >
                      <td className="font-semibold text-primary">
                        {cycle.name}
                        <span className="row-click-hint"> ↗</span>
                      </td>
                      <td>{cycle.crop}</td>
                      <td>{cycle.greenhouseName}</td>
                      <td>{cycle.bedName}</td>
                      <td>{cycle.startDate}</td>
                      <td>{cycle.expectedHarvestDate}</td>
                      <td>
                        <span className={`status-badge status-${cycle.status?.toLowerCase()}`}>
                          {cycle.statusLabel}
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
            totalItems={filteredList.length}
            pageSize={CYCLES_PAGE_SIZE}
            onPageChange={setCurrentPage}
            itemLabel="vụ trồng"
          />
          <div className="table-footer-note">
            <span>💡 Mẹo: Bấm vào bất kỳ dòng nào trong bảng để xem bảng thông số chi tiết của vụ trồng.</span>
          </div>
        </div>
      </div>

      {/* MODAL CHI TIẾT KHI CLICK VÀO VỤ TRỒNG */}
      {selectedCycle && (
        <CropCycleDetailModal
          cycle={selectedCycle}
          onClose={() => setSelectedCycle(null)}
        />
      )}
    </section>
  );
}
