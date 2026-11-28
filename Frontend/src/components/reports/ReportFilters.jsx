import React, { useMemo } from "react";
import { RotateCcw } from "lucide-react";
import { getPresetDates } from "../../services/reportService";
import CompactDateRangePicker from "./CompactDateRangePicker";

/**
 * Helper trích xuất String ID an toàn từ Object hoặc String ID
 */
const getRefId = (ref) => {
  if (!ref) return "";
  if (typeof ref === "object") return String(ref._id || ref.id || "");
  return String(ref);
};

export default function ReportFilters({
  filters,
  onChange,
  options = {},
  onRefresh,
  loading = false,
}) {
  const { timeRange, greenhouseId, cropCycleId, cropName, customStartDate, customEndDate } = filters;
  const { greenhouses = [], cropCycles = [], crops = [], beds = [] } = options;

  /**
   * Helper lấy tên cây trồng từ ref hoặc id
   */
  const getCropName = (cropRef) => {
    if (!cropRef) return "";
    if (typeof cropRef === "object" && cropRef.name) return cropRef.name;
    const str = String(cropRef);
    const found = crops.find((c) => String(c._id || c.id) === str);
    return found ? found.name : str;
  };

  /**
   * 1. DANH SÁCH VỤ TRỒNG LỌC THEO NHÀ KÍNH ĐANG CHỌN (CASCADING LEVEL 1)
   */
  const availableCropCycles = useMemo(() => {
    if (!greenhouseId || greenhouseId === "all") {
      return cropCycles;
    }
    return cropCycles.filter((c) => getRefId(c.greenhouse) === String(greenhouseId));
  }, [cropCycles, greenhouseId]);

  /**
   * 2. DANH SÁCH CÂY TRỒNG LỌC THEO VỤ TRỒNG & NHÀ KÍNH (CASCADING LEVEL 2)
   */
  const availableCrops = useMemo(() => {
    // Trường hợp 1: Đã chọn 1 Vụ trồng cụ thể -> Chỉ hiển thị đúng loại cây của vụ mùa đó
    if (cropCycleId && cropCycleId !== "all") {
      const selectedCycle = cropCycles.find((c) => String(c._id || c.id) === String(cropCycleId));
      if (selectedCycle) {
        const cName = getCropName(selectedCycle.crop);
        if (cName) {
          const matched = crops.find((cr) => cr.name?.toLowerCase() === cName.toLowerCase());
          return matched ? [matched] : [{ _id: cName, name: cName }];
        }
      }
    }

    // Trường hợp 2: Đã chọn Nhà kính -> Lọc các cây trồng có trong các vụ mùa hoặc luống đất của nhà kính đó
    if (greenhouseId && greenhouseId !== "all") {
      const validNames = new Set();

      // Từ các vụ trồng trong nhà kính
      availableCropCycles.forEach((c) => {
        const name = getCropName(c.crop);
        if (name) validNames.add(name.toLowerCase());
      });

      // Từ các luống thuộc nhà kính
      beds
        .filter((b) => getRefId(b.greenhouse) === String(greenhouseId))
        .forEach((b) => {
          if (Array.isArray(b.crops)) {
            b.crops.forEach((cr) => {
              const name = typeof cr === "object" ? cr.name : cr;
              if (name) validNames.add(String(name).toLowerCase());
            });
          }
        });

      if (validNames.size > 0) {
        const matched = crops.filter((cr) => validNames.has(cr.name?.toLowerCase()));
        return matched.length > 0 ? matched : crops;
      }
    }

    // Trường hợp 3: Mặc định hiển thị toàn bộ cây trồng trong hệ thống
    return crops;
  }, [crops, cropCycles, availableCropCycles, greenhouseId, cropCycleId, beds]);

  // ── XỬ LÝ SỰ KIỆN CHỌN NHÀ KÍNH ──
  const handleGreenhouseChange = (newGhId) => {
    const nextFilters = {
      ...filters,
      greenhouseId: newGhId,
    };

    if (newGhId !== "all") {
      // Lọc các vụ trồng hợp lệ trong nhà kính mới
      const validCycles = cropCycles.filter((c) => getRefId(c.greenhouse) === String(newGhId));
      const hasCurrentCycle = validCycles.some((c) => String(c._id || c.id) === String(filters.cropCycleId));
      if (!hasCurrentCycle) {
        nextFilters.cropCycleId = "all";
      }

      // Kiểm tra cây trồng hiện tại có còn tồn tại trong nhà kính mới không
      const validCropNames = new Set();
      validCycles.forEach((c) => {
        const name = getCropName(c.crop);
        if (name) validCropNames.add(name.toLowerCase());
      });
      beds
        .filter((b) => getRefId(b.greenhouse) === String(newGhId))
        .forEach((b) => {
          if (Array.isArray(b.crops)) {
            b.crops.forEach((cr) => {
              const name = typeof cr === "object" ? cr.name : cr;
              if (name) validCropNames.add(String(name).toLowerCase());
            });
          }
        });

      if (filters.cropName !== "all" && validCropNames.size > 0 && !validCropNames.has(filters.cropName.toLowerCase())) {
        nextFilters.cropName = "all";
      }
    }

    onChange(nextFilters);
  };

  // ── XỬ LÝ SỰ KIỆN CHỌN VỤ TRỒNG ──
  const handleCropCycleChange = (newCycleId) => {
    const nextFilters = {
      ...filters,
      cropCycleId: newCycleId,
    };

    if (newCycleId !== "all") {
      const selectedCycle = cropCycles.find((c) => String(c._id || c.id) === String(newCycleId));
      if (selectedCycle) {
        // Tự động gán đúng nhà kính của vụ trồng này nếu chưa chọn
        const cycleGhId = getRefId(selectedCycle.greenhouse);
        if (cycleGhId && filters.greenhouseId === "all") {
          nextFilters.greenhouseId = cycleGhId;
        }

        // Tự động sổ và gán đúng loại cây trồng của vụ mùa này
        const cycleCropName = getCropName(selectedCycle.crop);
        if (cycleCropName) {
          nextFilters.cropName = cycleCropName;
        }
      }
    } else {
      // Khi trả về "Tất cả vụ trồng", reset lựa chọn cây nếu nó đang gắn với vụ
      if (filters.cropCycleId !== "all") {
        nextFilters.cropName = "all";
      }
    }

    onChange(nextFilters);
  };

  // ── XỬ LÝ SỰ KIỆN CHỌN CÂY TRỒNG ──
  const handleCropChange = (newCropName) => {
    const nextFilters = {
      ...filters,
      cropName: newCropName,
    };

    // Nếu chọn cây trồng khác cây trồng của vụ hiện tại, reset vụ về "all"
    if (newCropName !== "all" && filters.cropCycleId !== "all") {
      const currentCycle = cropCycles.find((c) => String(c._id || c.id) === String(filters.cropCycleId));
      if (currentCycle && getCropName(currentCycle.crop).toLowerCase() !== newCropName.toLowerCase()) {
        nextFilters.cropCycleId = "all";
      }
    }

    onChange(nextFilters);
  };

  // ── XỬ LÝ SỰ KIỆN CHỌN KHOẢNG THỜI GIAN TỪ COMPACT DATE PICKER ──
  const handleDateRangeChange = ({ timeRange: newRange, startDate, endDate }) => {
    onChange({
      ...filters,
      timeRange: newRange,
      customStartDate: startDate,
      customEndDate: endDate,
    });
  };

  // ── ĐẶT LẠI TOÀN BỘ BỘ LỌC ──
  const handleResetFilters = () => {
    const { startDate, endDate } = getPresetDates("30days");
    onChange({
      timeRange: "30days",
      greenhouseId: "all",
      cropCycleId: "all",
      cropName: "all",
      customStartDate: startDate,
      customEndDate: endDate,
    });
  };

  // Lấy tên nhãn hiển thị cho Breadcrumb
  const currentGhName = greenhouses.find((g) => (g._id || g.id) === greenhouseId)?.name;
  const currentCycleName = cropCycles.find((c) => (c._id || c.id) === cropCycleId)?.name;

  return (
    <div className="report-filter-card">
      <div className="report-filter-row">
        {/* 1. Bộ chọn lịch đơn tinh gọn (Clean Single Date Range Picker) */}
        <CompactDateRangePicker
          startDate={customStartDate}
          endDate={customEndDate}
          timeRange={timeRange}
          onChange={handleDateRangeChange}
        />

        {/* 2. Nhà kính */}
        <div className="filter-group">
          <label className="filter-label">
            <span className="filter-icon">🏡</span> Cơ sở nhà kính
          </label>
          <select
            className="filter-select"
            value={greenhouseId}
            onChange={(e) => handleGreenhouseChange(e.target.value)}
          >
            <option value="all">Tất cả nhà kính ({greenhouses.length})</option>
            {greenhouses.map((gh) => (
              <option key={gh._id || gh.id} value={gh._id || gh.id}>
                {gh.name}
              </option>
            ))}
          </select>
        </div>

        {/* 3. Vụ trồng (Cascading theo Nhà kính) */}
        <div className="filter-group">
          <label className="filter-label">
            <span className="filter-icon">🌱</span> Vụ trồng {greenhouseId !== "all" && <span style={{ color: "#16a34a", fontSize: "11px", fontWeight: "600" }}>(Theo nhà kính)</span>}
          </label>
          <select
            className="filter-select"
            value={cropCycleId}
            onChange={(e) => handleCropCycleChange(e.target.value)}
          >
            <option value="all">
              {greenhouseId !== "all"
                ? `Tất cả vụ trong nhà kính (${availableCropCycles.length})`
                : `Tất cả vụ trồng (${cropCycles.length})`}
            </option>
            {availableCropCycles.map((c) => (
              <option key={c._id || c.id} value={c._id || c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        {/* 4. Loại cây trồng (Cascading theo Vụ trồng và Nhà kính) */}
        <div className="filter-group">
          <label className="filter-label">
            <span className="filter-icon">🌾</span> Loại cây trồng {cropCycleId !== "all" ? <span style={{ color: "#16a34a", fontSize: "11px", fontWeight: "600" }}>(Khóa theo vụ)</span> : greenhouseId !== "all" ? <span style={{ color: "#0284c7", fontSize: "11px", fontWeight: "600" }}>(Theo nhà kính)</span> : null}
          </label>
          <select
            className="filter-select"
            value={cropName}
            onChange={(e) => handleCropChange(e.target.value)}
          >
            <option value="all">Tất cả cây trồng ({availableCrops.length})</option>
            {availableCrops.map((cr) => (
              <option key={cr._id || cr.id || cr.name} value={cr.name}>
                {cr.name}
              </option>
            ))}
          </select>
        </div>

        {/* Nút Làm mới báo cáo */}
        <div className="filter-action">
          <button
            type="button"
            className="btn-refresh-report"
            onClick={onRefresh}
            disabled={loading}
            title="Tải lại số liệu báo cáo mới nhất"
          >
            <span className={`refresh-icon ${loading ? "spinning" : ""}`}>🔄</span>
            <span>{loading ? "Đang đồng bộ..." : "Làm mới báo cáo"}</span>
          </button>
        </div>
      </div>

      {/* ── BREADCRUMB / CHUỖI LỌC ĐANG ÁP DỤNG ── */}
      {Boolean(greenhouseId !== "all" || cropCycleId !== "all" || cropName !== "all" || customStartDate || customEndDate) && (
        <div className="filter-cascade-bar">
          <div className="filter-cascade-left">
            <span className="cascade-lead-text">🎯 Chuỗi lọc liên kết:</span>
            {Boolean(customStartDate || customEndDate) && (
              <span className="cascade-chip chip-date">
                🗓️ {customStartDate && customEndDate && customStartDate === customEndDate ? `Ngày ${customStartDate}` : `${customStartDate ? `Từ ${customStartDate}` : ""} ${customEndDate ? `→ Đến ${customEndDate}` : ""}`}
                <button
                  type="button"
                  className="cascade-chip-remove"
                  onClick={() => handleDateRangeChange({ timeRange: "all", startDate: "", endDate: "" })}
                  title="Xóa lọc theo ngày (Xem toàn bộ thời gian)"
                >
                  ✕
                </button>
              </span>
            )}
            {greenhouseId !== "all" && (
              <span className="cascade-chip chip-gh">
                🏡 {currentGhName || "Nhà kính"}
                <button
                  type="button"
                  className="cascade-chip-remove"
                  onClick={() => handleGreenhouseChange("all")}
                  title="Hủy lọc nhà kính"
                >
                  ✕
                </button>
              </span>
            )}
            {cropCycleId !== "all" && (
              <>
                <span className="cascade-arrow">➔</span>
                <span className="cascade-chip chip-cycle">
                  🌱 {currentCycleName || "Vụ mùa"}
                  <button
                    type="button"
                    className="cascade-chip-remove"
                    onClick={() => handleCropCycleChange("all")}
                    title="Hủy lọc vụ mùa"
                  >
                    ✕
                  </button>
                </span>
              </>
            )}
            {cropName !== "all" && (
              <>
                <span className="cascade-arrow">➔</span>
                <span className="cascade-chip chip-crop">
                  🌾 {cropName}
                  <button
                    type="button"
                    className="cascade-chip-remove"
                    onClick={() => handleCropChange("all")}
                    title="Hủy lọc cây trồng"
                  >
                    ✕
                  </button>
                </span>
              </>
            )}
          </div>

          <button
            type="button"
            className="btn-reset-filter-link btn-reset-filter"
            onClick={handleResetFilters}
            title="Đặt lại toàn bộ các bộ lọc, trở về trạng thái toàn trang trại"
          >
            <RotateCcw size={14} aria-hidden="true" />
            <span>Đặt lại bộ lọc</span>
          </button>
        </div>
      )}
    </div>
  );
}
