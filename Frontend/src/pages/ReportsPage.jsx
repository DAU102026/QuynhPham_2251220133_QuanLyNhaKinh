import React, { useState, useEffect, useCallback, useMemo } from "react";
import reportService, { getPresetDates } from "../services/reportService";
import useRealtime from "../hooks/useRealtime";

import ReportFilters from "../components/reports/ReportFilters";
import ReportKpiCards from "../components/reports/ReportKpiCards";
import CropCycleReport from "../components/reports/CropCycleReport";
import ProductionReport from "../components/reports/ProductionReport";
import CropCompositionReport from "../components/reports/CropCompositionReport";
import EnvironmentReport from "../components/reports/EnvironmentReport";
import AlertReport from "../components/reports/AlertReport";
import SeedInventoryReport from "../components/reports/SeedInventoryReport";
import ProductReport from "../components/reports/ProductReport";
import TraceabilityReport from "../components/reports/TraceabilityReport";
import CropEfficiencyTable from "../components/reports/CropEfficiencyTable";
import MaterialCostReport from "../components/reports/MaterialCostReport";
import IpmPestReport from "../components/reports/IpmPestReport";
import FinancialReport from "../components/reports/FinancialReport";
import GreenhouseCompareReport from "../components/reports/GreenhouseCompareReport";
import LaborProductivityReport from "../components/reports/LaborProductivityReport";
import ExportActions from "../components/reports/ExportActions";
import ErrorBoundary from "../components/common/ErrorBoundary";

import "../components/reports/ReportsPage.css";

export default function ReportsPage() {
  const defaultDates = getPresetDates("30days");
  const [filters, setFilters] = useState({
    timeRange: "30days",
    greenhouseId: "all",
    cropCycleId: "all",
    cropName: "all",
    customStartDate: defaultDates.startDate,
    customEndDate: defaultDates.endDate,
  });

  const [activeTab, setActiveTab] = useState("overview");

  const [filterOptions, setFilterOptions] = useState({
    greenhouses: [],
    cropCycles: [],
    crops: [],
    cages: [],
    beds: [],
  });

  const [reportData, setReportData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // TC-REP-012: Kiểm tra tính hợp lệ của khoảng ngày
  const isDateInvalid = useMemo(() => {
    if (filters.customStartDate && filters.customEndDate) {
      return filters.customStartDate > filters.customEndDate;
    }
    return false;
  }, [filters.customStartDate, filters.customEndDate]);

  // 1. Tải danh sách options bộ lọc
  const initFilters = async () => {
    try {
      const opts = await reportService.getFilterOptions();
      setFilterOptions(opts);
    } catch (e) {
      console.error("Lỗi nạp options bộ lọc:", e);
    }
  };

  // 2. Tải toàn bộ dữ liệu báo cáo
  const fetchReport = useCallback(
    async (currentFilters = filters, isInitial = false) => {
      // TC-REP-012: Không cho phép tải nếu ngày bắt đầu > ngày kết thúc
      if (
        currentFilters.customStartDate &&
        currentFilters.customEndDate &&
        currentFilters.customStartDate > currentFilters.customEndDate
      ) {
        return;
      }

      if (isInitial) setLoading(true);
      setError(null);
      try {
        const data = await reportService.getReportData(currentFilters);
        setReportData(data);
      } catch (err) {
        console.error("Lỗi khi tải dữ liệu báo cáo:", err);
        setError("Không thể tải toàn bộ dữ liệu báo cáo. Đã tự động kích hoạt chế độ dự phòng.");
      } finally {
        if (isInitial) setLoading(false);
      }
    },
    [filters]
  );

  useEffect(() => {
    initFilters();
    fetchReport(undefined, true);
  }, []);

  // Lắng nghe sự kiện realtime qua Socket.io
  useRealtime(() => {
    fetchReport(filters, false);
  }, ["crop_cycle", "care_task", "pest", "product"]);

  const handleFilterChange = (newFilters) => {
    setFilters(newFilters);
    if (!newFilters.customStartDate || !newFilters.customEndDate || newFilters.customStartDate <= newFilters.customEndDate) {
      fetchReport(newFilters, true);
    }
  };

  const handleRefresh = () => {
    if (!isDateInvalid) {
      fetchReport(filters);
    }
  };

  // TC-REP-013: Kiểm tra báo cáo hoàn toàn trống dữ liệu trong khoảng thời gian đã chọn
  const isCompletelyEmpty = useMemo(() => {
    if (!reportData) return false;
    const hasCycles = (reportData.cropCyclesList || []).length > 0;
    const hasEff = (reportData.cropEfficiencyTable || []).length > 0;
    const hasProducts = (reportData.productReport?.harvestByCrop || []).length > 0 || (reportData.productReport?.totalHarvestedKg || 0) > 0;
    const hasPests = (reportData.ipmReport?.casesList || []).length > 0;
    const hasMat = (reportData.materialCostsReport?.breakdown || []).length > 0 && (reportData.materialCostsReport?.totalCost || 0) > 0;
    return !hasCycles && !hasEff && !hasProducts && !hasPests && !hasMat;
  }, [reportData]);

  return (
    <div className="reports-page-container">
      {/* ── 1. HEADER BANNER ── */}
      <header className="reports-header-banner">
        <div>
          <p className="banner-eyebrow">GHGreenhouseFarm Workspace • Quản Trị &amp; Vận Hành</p>
          <h1 className="banner-title">Báo cáo &amp; Thống kê</h1>
          <p className="banner-desc">
            Tổng hợp tình hình sản xuất, môi trường, cây trồng, sản lượng và hiệu quả vận hành nhà kính.
          </p>
        </div>
      </header>

      {/* ── 2. NÚT XUẤT BÁO CÁO NHANH TRÊN ĐẦU TRANG ── */}
      {reportData && (
        <ExportActions reportData={reportData} onRefresh={handleRefresh} />
      )}

      {/* ── 3. BỘ LỌC ĐA TIÊU CHÍ (FILTERS) ── */}
      <ErrorBoundary title="Lỗi trong thanh điều khiển bộ lọc">
        <ReportFilters
          filters={filters}
          onChange={handleFilterChange}
          options={filterOptions}
          onRefresh={handleRefresh}
          loading={loading || isDateInvalid}
        />
      </ErrorBoundary>

      {/* TC-REP-012: CẢNH BÁO KHOẢNG NGÀY KHÔNG HỢP LỆ VÀ VÔ HIỆU HÓA */}
      {isDateInvalid && (
        <div
          className="date-invalid-warning-banner"
          style={{
            padding: "14px 20px",
            background: "#fff1f2",
            border: "1px solid #fecdd3",
            borderRadius: "12px",
            color: "#be123c",
            display: "flex",
            alignItems: "center",
            gap: "10px",
            fontSize: "14px",
            fontWeight: "600",
            boxShadow: "0 2px 6px rgba(225, 29, 72, 0.05)",
          }}
        >
          <span style={{ fontSize: "20px" }}>⚠️</span>
          <span>
            Ngày bắt đầu không được lớn hơn ngày kết thúc. Vui lòng chọn lại khoảng thời gian hợp lệ.
          </span>
        </div>
      )}

      {/* ── TRẠNG THÁI LOADING / ERROR ── */}
      {loading && !reportData && (
        <div
          className="loading-state"
          style={{
            minHeight: "300px",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <div className="spinner"></div>
          <p style={{ marginTop: "1rem", color: "#64748b", fontWeight: "600" }}>
            Đang tổng hợp số liệu từ các phân hệ nhà kính...
          </p>
        </div>
      )}

      {error && (
        <div
          style={{
            padding: "12px 18px",
            background: "#fef2f2",
            border: "1px solid #fecaca",
            borderRadius: "10px",
            color: "#b91c1c",
            fontSize: "13px",
          }}
        >
          ⚠️ {error}
        </div>
      )}

      {/* ── THANH CHUYỂN TAB CÁC PHÂN HỆ BÁO CÁO ── */}
      {reportData && !isDateInvalid && (
        <nav className="reports-tab-nav" aria-label="Báo cáo chuyên đề">
          <button
            type="button"
            className={`reports-tab-btn ${activeTab === "overview" ? "active" : ""}`}
            onClick={() => setActiveTab("overview")}
          >
            <span>📊</span>
            <span>Tổng quan mùa vụ</span>
            <span className="tab-badge">{reportData.kpis?.totalCycles || 0} vụ</span>
          </button>

          <button
            type="button"
            className={`reports-tab-btn ${activeTab === "materials" ? "active" : ""}`}
            onClick={() => setActiveTab("materials")}
          >
            <span>💰</span>
            <span>Chi phí vật tư</span>
            <span className="tab-badge">TC-REP-006</span>
          </button>

          <button
            type="button"
            className={`reports-tab-btn ${activeTab === "ipm" ? "active" : ""}`}
            onClick={() => setActiveTab("ipm")}
          >
            <span>🐛</span>
            <span>Dịch hại &amp; IPM</span>
            <span className="tab-badge">{reportData.ipmReport?.totalCases || 0} ca</span>
          </button>

          <button
            type="button"
            className={`reports-tab-btn ${activeTab === "finance" ? "active" : ""}`}
            onClick={() => setActiveTab("finance")}
          >
            <span>📈</span>
            <span>Doanh thu &amp; Lợi nhuận</span>
            <span className="tab-badge">TC-REP-010</span>
          </button>

          <button
            type="button"
            className={`reports-tab-btn ${activeTab === "compare" ? "active" : ""}`}
            onClick={() => setActiveTab("compare")}
          >
            <span>⚖️</span>
            <span>So sánh nhà kính</span>
            <span className="tab-badge">TC-REP-011</span>
          </button>

          <button
            type="button"
            className={`reports-tab-btn ${activeTab === "productivity" ? "active" : ""}`}
            onClick={() => setActiveTab("productivity")}
          >
            <span>👷</span>
            <span>Năng suất lao động</span>
            <span className="tab-badge">{reportData.laborProductivityReport?.totalStaff || 0} NS</span>
          </button>
        </nav>
      )}

      {/* TC-REP-013: EMPTY STATE NẾU KHÔNG CÓ DỮ LIỆU PHÁT SINH TRONG KỲ */}
      {reportData && !isDateInvalid && isCompletelyEmpty && (
        <div className="empty-report-state" style={{ minHeight: "260px" }}>
          <div className="empty-icon">📂</div>
          <h3>Không có dữ liệu phát sinh trong khoảng thời gian đã chọn</h3>
          <p>Không có dữ liệu phát sinh trong khoảng thời gian đã chọn. Vui lòng chọn khoảng thời gian khác.</p>
        </div>
      )}

      {/* ── 4. NỘI DUNG BÁO CÁO (BAO GỒM VÙNG XUẤT PDF & IN ẤN) ── */}
      {reportData && !isDateInvalid && !isCompletelyEmpty && (
        <div id="report-printable-area">
          <ErrorBoundary title="Lỗi hiển thị nội dung chi tiết báo cáo">
            {/* TAB 1: TỔNG QUAN */}
            {activeTab === "overview" && (
              <>
                <ReportKpiCards kpis={reportData.kpis || {}} />

                <CropCycleReport
                  statusDistribution={reportData.cropCycleStatusDistribution || []}
                  cyclesList={reportData.cropCyclesList || []}
                />

                <ProductionReport
                  productionTrends={reportData.productionTrends || { byMonth: [], byWeek: [], byDay: [] }}
                  kpis={reportData.kpis || {}}
                />

                <CropCompositionReport
                  cropComposition={reportData.cropComposition || []}
                  seedStats={reportData.seedStats || {}}
                />

                <EnvironmentReport
                  environmentMetrics={reportData.environmentMetrics || {}}
                  environmentTimeline={reportData.environmentTimeline || []}
                  greenhouses={filterOptions.greenhouses || []}
                  cages={filterOptions.cages || []}
                  beds={filterOptions.beds || []}
                />

                <AlertReport
                  alertStats={reportData.alertStats || {}}
                  alertsList={reportData.alertsList || []}
                />

                <SeedInventoryReport
                  seedInventory={reportData.seedInventory || {}}
                />

                <ProductReport
                  productReport={reportData.productReport || {}}
                />

                <TraceabilityReport
                  traceabilityReport={reportData.traceabilityReport || {}}
                />

                <CropEfficiencyTable
                  efficiencyList={reportData.cropEfficiencyTable || []}
                />
              </>
            )}

            {/* TAB 2: CHI PHÍ VẬT TƯ (TC-REP-006) */}
            {activeTab === "materials" && (
              <MaterialCostReport
                materialCostsReport={reportData.materialCostsReport || {}}
              />
            )}

            {/* TAB 3: DỊCH HẠI IPM (TC-REP-009) */}
            {activeTab === "ipm" && (
              <IpmPestReport
                ipmReport={reportData.ipmReport || {}}
              />
            )}

            {/* TAB 4: DOANH THU & LỢI NHUẬN (TC-REP-010) */}
            {activeTab === "finance" && (
              <FinancialReport
                financeReport={reportData.financeReport || {}}
              />
            )}

            {/* TAB 5: SO SÁNH NHÀ KÍNH (TC-REP-011) */}
            {activeTab === "compare" && (
              <GreenhouseCompareReport
                greenhouseCompareList={reportData.greenhouseCompareList || []}
              />
            )}

            {/* TAB 6: NĂNG SUẤT LAO ĐỘNG (TC-REP-017) */}
            {activeTab === "productivity" && (
              <LaborProductivityReport
                laborProductivityReport={reportData.laborProductivityReport || {}}
              />
            )}
          </ErrorBoundary>
        </div>
      )}
    </div>
  );
}
