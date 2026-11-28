import React, { useState, useEffect, useRef } from "react";
import reportService from "../../services/reportService";

export default function ExportActions({ reportData, onRefresh }) {
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportType, setExportType] = useState("");
  const [toast, setToast] = useState(null); // { type: "success" | "error", message: string }
  const dropdownRef = useRef(null);

  // Đóng dropdown khi click ra ngoài
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setIsDropdownOpen(false);
      }
    };
    if (isDropdownOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isDropdownOpen]);

  // Hỗ trợ phím tắt in trực tiếp Ctrl + P (TC-REP-016)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "p") {
        // Cho phép trình duyệt mở hộp thoại in tự nhiên
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const showToast = (message, type = "success") => {
    setToast({ message, type });
    setTimeout(() => {
      setToast(null);
    }, 4500);
  };

  // 1. XUẤT EXCEL (.xlsx) - TC-REP-014
  const handleExportExcel = async () => {
    if (exporting) return;
    setIsDropdownOpen(false);
    setExporting(true);
    setExportType("excel");
    try {
      if (!reportData) throw new Error("Chưa có dữ liệu báo cáo.");
      const result = await reportService.exportToExcel(reportData);
      showToast(`✅ Đã xuất file Excel thành công: ${result.fileName}`, "success");
    } catch (err) {
      console.error(err);
      showToast("❌ Không thể xuất file Excel. Vui lòng thử lại sau.", "error");
    } finally {
      setExporting(false);
      setExportType("");
    }
  };

  // 2. XUẤT PDF (.pdf) - TC-REP-015
  const handleExportPdf = async () => {
    if (exporting) return;
    setIsDropdownOpen(false);
    setExporting(true);
    setExportType("pdf");
    try {
      const result = await reportService.exportToPdf("report-printable-area");
      showToast(`✅ Đã tải file PDF thành công: ${result.fileName}`, "success");
    } catch (err) {
      console.error(err);
      showToast("❌ Không thể tạo tệp PDF. Vui lòng kiểm tra lại trình duyệt.", "error");
    } finally {
      setExporting(false);
      setExportType("");
    }
  };

  // 3. XUẤT ẢNH BIỂU ĐỒ (.png) - TC-REP-003
  const handleExportPng = async () => {
    if (exporting) return;
    setIsDropdownOpen(false);
    setExporting(true);
    setExportType("png");
    try {
      const result = await reportService.exportChartToPng("report-printable-area");
      showToast(`✅ Đã xuất ảnh biểu đồ thành công: ${result.fileName}`, "success");
    } catch (err) {
      console.error(err);
      showToast("❌ Không thể chụp ảnh biểu đồ. Vui lòng thử lại.", "error");
    } finally {
      setExporting(false);
      setExportType("");
    }
  };

  // 4. IN TRỰC TIẾP (WINDOW.PRINT) - TC-REP-016
  const handleDirectPrint = () => {
    window.print();
  };

  return (
    <div className="export-actions-bar">
      <div className="export-hint">
        <span className="export-hint-icon">📋</span>
        <span>Xuất dữ liệu quản trị phục vụ lưu trữ, kiểm toán &amp; báo cáo:</span>
      </div>

      <div className="export-btn-group">
        {/* NÚT DROPDOWN XUẤT BÁO CÁO (TC-REP-003) */}
        <div className="export-dropdown-wrapper" ref={dropdownRef}>
          <button
            type="button"
            className="btn-export-action btn-export-main"
            onClick={() => setIsDropdownOpen((prev) => !prev)}
            disabled={exporting}
            aria-haspopup="true"
            aria-expanded={isDropdownOpen}
            title="Mở danh sách tùy chọn định dạng xuất báo cáo"
          >
            {exporting ? (
              <>
                <span className="export-spinner-icon">⏳</span>
                <span>
                  {exportType === "excel" ? "Đang tạo Excel..." : exportType === "pdf" ? "Đang tạo PDF..." : "Đang chụp ảnh..."}
                </span>
              </>
            ) : (
              <>
                <span className="btn-icon">📥</span>
                <span>Xuất báo cáo</span>
                <span className="dropdown-chevron-icon">{isDropdownOpen ? "▲" : "▼"}</span>
              </>
            )}
          </button>

          {isDropdownOpen && !exporting && (
            <div className="export-dropdown-menu" role="menu">
              <button
                type="button"
                className="dropdown-menu-item"
                onClick={handleExportExcel}
                role="menuitem"
              >
                <span className="item-icon">📊</span>
                <div className="item-content">
                  <span className="item-title">Xuất file Excel (.xlsx)</span>
                  <span className="item-desc">Đầy đủ số liệu, biểu mẫu chuẩn có công thức SUM</span>
                </div>
              </button>

              <button
                type="button"
                className="dropdown-menu-item"
                onClick={handleExportPdf}
                role="menuitem"
              >
                <span className="item-icon">📄</span>
                <div className="item-content">
                  <span className="item-title">Xuất file PDF (.pdf)</span>
                  <span className="item-desc">Định dạng A4 dọc, nhúng ảnh biểu đồ, không mở Print</span>
                </div>
              </button>

              <button
                type="button"
                className="dropdown-menu-item"
                onClick={handleExportPng}
                role="menuitem"
              >
                <span className="item-icon">🖼️</span>
                <div className="item-content">
                  <span className="item-title">Xuất ảnh biểu đồ (.png)</span>
                  <span className="item-desc">Chụp ảnh sắc nét các khối biểu đồ thống kê</span>
                </div>
              </button>
            </div>
          )}
        </div>

        {/* NÚT IN BÁO CÁO RIÊNG (TC-REP-016) */}
        <button
          type="button"
          className="btn-export-action btn-export-print"
          onClick={handleDirectPrint}
          title="In trang báo cáo trực tiếp hoặc phím tắt Ctrl + P"
        >
          <span className="btn-icon">🖨️</span>
          <span>In báo cáo</span>
        </button>
      </div>

      {toast && (
        <div className={`export-status-toast ${toast.type}`}>
          {toast.message}
        </div>
      )}
    </div>
  );
}
