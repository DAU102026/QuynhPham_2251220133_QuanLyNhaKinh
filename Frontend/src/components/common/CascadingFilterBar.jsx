import React from "react";
import { RotateCcw } from "lucide-react";
import "./CascadingFilterBar.css";

export default function CascadingFilterBar({
  filters = {},
  options = {},
  cascadeState = {},
  showGreenhouse = true,
  showCage = false,
  showBed = false,
  showCropCycle = false,
  showCrop = false,
  extraFilters = null,
  className = "",
}) {
  const {
    greenhouseId = "all",
    cageId = "all",
    bedId = "all",
    cropCycleId = "all",
    cropName = "all",
  } = filters;

  const {
    greenhouses = [],
    cages = [],
    beds = [],
    cropCycles = [],
    crops = [],
  } = options;

  const {
    availableCages = cages,
    availableBeds = beds,
    availableCropCycles = cropCycles,
    availableCrops = crops,
    handleGreenhouseChange = () => {},
    handleCageChange = () => {},
    handleBedChange = () => {},
    handleCropCycleChange = () => {},
    handleCropChange = () => {},
    resetAllFilters = () => {},
    activeBreadcrumbs = [],
  } = cascadeState;

  // Lọc chỉ giữ lại breadcrumbs thuộc các cấp đang được hiển thị
  const visibleBreadcrumbs = activeBreadcrumbs.filter((b) => {
    if (b.key === "greenhouseId") return showGreenhouse;
    if (b.key === "cageId") return showCage;
    if (b.key === "bedId") return showBed;
    if (b.key === "cropCycleId") return showCropCycle;
    if (b.key === "cropName" || b.key === "cropId") return showCrop;
    return true;
  });

  return (
    <div className={`cascading-filter-container ${className}`.trim()}>
      <div className="cascading-filter-row">
        {/* 1. LỌC THEO NHÀ KÍNH */}
        {showGreenhouse && (
          <div className="cascading-filter-item">
            <label htmlFor="cascade-gh">🏛️ Nhà Kính</label>
            <select
              id="cascade-gh"
              className="cascading-filter-select"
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
        )}

        {/* 2. LỌC THEO LỒNG MÀNG / PHÂN KHU */}
        {showCage && (
          <div className="cascading-filter-item">
            <label htmlFor="cascade-cage">📦 Lồng Kính / Khu</label>
            <select
              id="cascade-cage"
              className="cascading-filter-select"
              value={cageId}
              onChange={(e) => handleCageChange(e.target.value)}
            >
              <option value="all">
                {greenhouseId !== "all"
                  ? `Tất cả lồng thuộc nhà kính (${availableCages.length})`
                  : `Tất cả lồng kính (${cages.length})`}
              </option>
              {availableCages.map((c) => (
                <option key={c._id || c.id} value={c._id || c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* 3. LỌC THEO LUỐNG TRỒNG */}
        {showBed && (
          <div className="cascading-filter-item">
            <label htmlFor="cascade-bed">🌱 Luống Đất</label>
            <select
              id="cascade-bed"
              className="cascading-filter-select"
              value={bedId}
              onChange={(e) => handleBedChange(e.target.value)}
            >
              <option value="all">
                {cageId !== "all" || greenhouseId !== "all"
                  ? `Tất cả luống đã lọc (${availableBeds.length})`
                  : `Tất cả luống (${beds.length})`}
              </option>
              {availableBeds.map((b) => (
                <option key={b._id || b.id} value={b._id || b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* 4. LỌC THEO VỤ TRỒNG */}
        {showCropCycle && (
          <div className="cascading-filter-item">
            <label htmlFor="cascade-cycle">📅 Vụ Mùa</label>
            <select
              id="cascade-cycle"
              className="cascading-filter-select"
              value={cropCycleId}
              onChange={(e) => handleCropCycleChange(e.target.value)}
            >
              <option value="all">
                {greenhouseId !== "all" || bedId !== "all"
                  ? `Tất cả vụ mùa đã lọc (${availableCropCycles.length})`
                  : `Tất cả vụ mùa (${cropCycles.length})`}
              </option>
              {availableCropCycles.map((c) => (
                <option key={c._id || c.id} value={c._id || c.id}>
                  {c.name || c.cycleCode}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* 5. LỌC THEO CÂY TRỒNG */}
        {showCrop && (
          <div className="cascading-filter-item">
            <label htmlFor="cascade-crop">🍅 Cây Trồng</label>
            <select
              id="cascade-crop"
              className="cascading-filter-select"
              value={cropName}
              onChange={(e) => handleCropChange(e.target.value)}
            >
              <option value="all">
                {cropCycleId !== "all" || greenhouseId !== "all"
                  ? `Tất cả cây đã lọc (${availableCrops.length})`
                  : `Tất cả loại cây (${crops.length})`}
              </option>
              {availableCrops.map((c) => (
                <option key={c._id || c.id || c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* CÁC BỘ LỌC PHỤ TRỢ (TRẠNG THÁI, TÌM KIẾM, ...) */}
        {extraFilters}
      </div>

      {/* THANH BREADCRUMB TIẾN TRÌNH LỌC */}
      {visibleBreadcrumbs.length > 0 && (
        <div className="cascading-filter-breadcrumbs">
          <span className="breadcrumb-root-label">🔍 Bộ lọc đang chọn:</span>
          {visibleBreadcrumbs.map((crumb, idx) => (
            <React.Fragment key={crumb.key}>
              <span className="breadcrumb-chip">
                {crumb.label}
                <button
                  type="button"
                  className="breadcrumb-chip-remove"
                  onClick={crumb.onRemove}
                  title="Bỏ lọc mục này"
                  aria-label="Xóa bộ lọc"
                >
                  &times;
                </button>
              </span>
              {idx < visibleBreadcrumbs.length - 1 && (
                <span className="breadcrumb-separator">&gt;</span>
              )}
            </React.Fragment>
          ))}

          <button
            type="button"
            className="btn-reset-cascade btn-reset-filter"
            onClick={resetAllFilters}
            title="Đặt lại toàn bộ các bộ lọc về mặc định"
          >
            <RotateCcw size={14} aria-hidden="true" />
            <span>Đặt lại bộ lọc</span>
          </button>
        </div>
      )}
    </div>
  );
}
