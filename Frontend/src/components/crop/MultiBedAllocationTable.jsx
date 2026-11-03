import React, { useState, useMemo } from "react";
import api from "../../api/client";
import "./MultiBedAllocationTable.css";

/**
 * MultiBedAllocationTable Component
 * Quản lý phân bổ số lượng cây trồng cho Vụ mùa trên nhiều luống/lồng kính
 * Tự động tính toán diện tích, mật độ và gợi ý phân bổ thông minh.
 */
export default function MultiBedAllocationTable({
  allocations = [],
  onChangeAllocations,
  greenhouseId,
  cageId,
  cropId,
  targetPlantedQuantity = 0,
  availableBeds = [],
  cages = [],
  showToast,
  busyBedMap = {},
  onPrimaryBedChange,
}) {
  const [loadingSuggest, setLoadingSuggest] = useState(false);
  const [filterCage, setFilterCage] = useState(cageId || "all");
  const [onlyEmpty, setOnlyEmpty] = useState(true);
  const [suggestResult, setSuggestResult] = useState(null);

  // Lọc danh sách lồng thuộc nhà kính đang chọn
  const greenhouseCages = useMemo(() => {
    if (!greenhouseId) return [];
    return cages.filter(
      (c) => (c.greenhouse?._id || c.greenhouse) === greenhouseId
    );
  }, [cages, greenhouseId]);

  const ghCageIds = useMemo(() => {
    return new Set(greenhouseCages.map((c) => String(c._id || c.id)));
  }, [greenhouseCages]);

  // Lọc các luống thuộc nhà kính đang chọn
  const candidateBeds = useMemo(() => {
    return availableBeds.filter((b) => {
      const bCageId = String(b.cage?._id || b.cage || "");
      if (!ghCageIds.has(bCageId)) return false;
      if (filterCage !== "all" && bCageId !== String(filterCage)) return false;
      if (onlyEmpty && b.status !== "empty") return false;
      return true;
    });
  }, [availableBeds, ghCageIds, filterCage, onlyEmpty]);

  // Map allocations theo bedId để truy xuất O(1)
  const allocMap = useMemo(() => {
    const map = new Map();
    allocations.forEach((a) => {
      const id = String(a.bed || a.bedId);
      map.set(id, a);
    });
    return map;
  }, [allocations]);

  // Thống kê phân bổ
  const stats = useMemo(() => {
    let totalQty = 0;
    let totalArea = 0;
    allocations.forEach((a) => {
      totalQty += Number(a.allocatedQuantity) || 0;
      totalArea += Number(a.bedAreaM2 || a.areaUsed || a.bedSize) || 0;
    });
    const target = Number(targetPlantedQuantity) || 0;
    const diff = target - totalQty;
    const avgDensity = totalArea > 0 ? (totalQty / totalArea).toFixed(1) : 0;
    const pct = target > 0 ? Math.min(100, Math.round((totalQty / target) * 100)) : 0;

    let statusType = "exact"; // 'exact' | 'under' | 'over'
    if (diff > 0) statusType = "under";
    else if (diff < 0) statusType = "over";

    return { totalQty, totalArea, target, diff, avgDensity, pct, statusType };
  }, [allocations, targetPlantedQuantity]);

  // Mật độ mặc định nếu chưa gọi API gợi ý
  const currentDensity = suggestResult?.recommendedDensity || 6.0;

  // Tính sức chứa tối đa của 1 luống
  const getBedMaxCapacity = (bed) => {
    const area = Number(bed.size) || (Number(bed.length || 10) * Number(bed.width || 2)) || 20;
    return Math.max(10, Math.round(area * currentDensity));
  };

  // Helper tìm tên lồng kính của luống
  const getBedCageName = (bed) => {
    const cId = bed.cage?._id || bed.cage;
    const found = cages.find((c) => String(c._id || c.id) === String(cId));
    return found?.name || "Lồng kính";
  };

  // 1. GỢI Ý PHÂN BỔ TỰ ĐỘNG
  const handleAutoSuggest = async () => {
    if (!greenhouseId) {
      if (showToast) showToast("Vui lòng chọn Nhà kính trước khi chạy gợi ý.", "error");
      return;
    }
    const qty = Number(targetPlantedQuantity);
    if (!qty || qty <= 0) {
      if (showToast)
        showToast("Vui lòng nhập 'Số lượng cây trồng' lớn hơn 0 ở mục 3 để thuật toán tính toán.", "error");
      return;
    }

    setLoadingSuggest(true);
    try {
      const params = new URLSearchParams({
        quantity: String(qty),
        greenhouse: greenhouseId,
      });
      if (cropId) params.append("crop", cropId);
      if (filterCage !== "all") params.append("cage", filterCage);

      const res = await api.get(`/crop-cycle/suggest-allocation?${params.toString()}`);
      const data = res.data;

      if (!data.suggestedAllocations || data.suggestedAllocations.length === 0) {
        if (showToast)
          showToast("Không tìm thấy luống trống phù hợp trong nhà kính này.", "warning");
        return;
      }

      setSuggestResult(data);

      const newAllocations = data.suggestedAllocations.map((item, idx) => ({
        bed: item.bed,
        bedName: item.bedName,
        cageName: item.cageName,
        bedAreaM2: item.bedSize || 20,
        allocatedQuantity: item.suggestedQuantity,
        density: item.density,
        isPrimary: idx === 0,
        notes: `Tự động phân bổ (${item.suggestedQuantity} cây)`,
        maxCapacity: item.maxCapacity,
      }));

      onChangeAllocations(newAllocations);
      if (newAllocations.length > 0 && onPrimaryBedChange) {
        onPrimaryBedChange(newAllocations[0].bed);
      }

      if (data.isSufficient) {
        if (showToast)
          showToast(
            `⚡ Đã tự động phân bổ đủ ${data.totalAllocated} cây vào ${newAllocations.length} luống theo mật độ ${data.recommendedDensity} cây/m²!`,
            "success"
          );
      } else {
        if (showToast)
          showToast(
            `⚠️ Đã phân bổ tối đa ${data.totalAllocated} cây trên các luống trống. Còn thiếu ${data.unallocatedQuantity} cây do hết diện tích!`,
            "warning"
          );
      }
    } catch (err) {
      if (showToast)
        showToast(
          err?.response?.data?.message || "Không thể gọi thuật toán gợi ý phân bổ.",
          "error"
        );
    } finally {
      setLoadingSuggest(false);
    }
  };

  // 2. TOGGLE CHỌN / BỎ CHỌN LUỐNG
  const handleToggleBed = (bed) => {
    const bId = String(bed._id || bed.id);
    if (allocMap.has(bId)) {
      // Bỏ chọn
      const updated = allocations.filter((a) => String(a.bed || a.bedId) !== bId);
      // Nếu bỏ trúng luống chính, chuyển sang luống đầu tiên còn lại
      if (allocMap.get(bId)?.isPrimary && updated.length > 0) {
        updated[0].isPrimary = true;
        if (onPrimaryBedChange) onPrimaryBedChange(updated[0].bed || updated[0].bedId);
      }
      onChangeAllocations(updated);
    } else {
      // Thêm mới
      const area = Number(bed.size) || 20;
      const maxCap = getBedMaxCapacity(bed);
      const remainingNeed = Math.max(0, Number(targetPlantedQuantity) - stats.totalQty);
      const defaultQty = remainingNeed > 0 ? Math.min(maxCap, remainingNeed) : maxCap;

      const newAlloc = {
        bed: bId,
        bedName: bed.name,
        cageName: getBedCageName(bed),
        bedAreaM2: area,
        allocatedQuantity: defaultQty,
        density: currentDensity,
        isPrimary: allocations.length === 0,
        notes: "",
        maxCapacity: maxCap,
      };

      const updated = [...allocations, newAlloc];
      onChangeAllocations(updated);
      if (newAlloc.isPrimary && onPrimaryBedChange) {
        onPrimaryBedChange(bId);
      }
    }
  };

  // 3. THAY ĐỔI SỐ LƯỢNG PHÂN BỔ TRÊN 1 LUỐNG
  const handleQuantityChange = (bedId, val) => {
    const qty = Math.max(0, Number(val) || 0);
    const updated = allocations.map((a) => {
      if (String(a.bed || a.bedId) === String(bedId)) {
        return { ...a, allocatedQuantity: qty };
      }
      return a;
    });
    onChangeAllocations(updated);
  };

  // 4. ĐẶT LUỐNG CHÍNH (PRIMARY BED)
  const handleSetPrimary = (bedId) => {
    const updated = allocations.map((a) => ({
      ...a,
      isPrimary: String(a.bed || a.bedId) === String(bedId),
    }));
    onChangeAllocations(updated);
    if (onPrimaryBedChange) onPrimaryBedChange(bedId);
  };

  // 5. CHIA ĐỀU SỐ LƯỢNG CHO CÁC LUỐNG ĐÃ CHỌN
  const handleDistributeEqually = () => {
    if (allocations.length === 0) {
      if (showToast) showToast("Vui lòng chọn ít nhất 1 luống để chia đều.", "info");
      return;
    }
    const total = Number(targetPlantedQuantity) || 0;
    if (total <= 0) return;

    const baseQty = Math.floor(total / allocations.length);
    const remainder = total % allocations.length;

    const updated = allocations.map((a, idx) => ({
      ...a,
      allocatedQuantity: baseQty + (idx < remainder ? 1 : 0),
    }));
    onChangeAllocations(updated);
    if (showToast)
      showToast(`Đã chia đều ${total} cây cho ${allocations.length} luống.`, "success");
  };

  // 6. ĐIỀN ĐẦY SỨC CHỨA TỐI ĐA (FILL MAX)
  const handleFillMax = () => {
    if (allocations.length === 0) return;
    const updated = allocations.map((a) => {
      const cap = a.maxCapacity || Math.round((a.bedAreaM2 || 20) * (a.density || 6));
      return { ...a, allocatedQuantity: cap };
    });
    onChangeAllocations(updated);
    if (showToast)
      showToast("Đã điền đầy sức chứa tối đa cho các luống đã chọn.", "success");
  };

  // 7. CHỌN TẤT CẢ LUỐNG TRỐNG TRONG DANH SÁCH LỌC
  const handleSelectAllEmpty = () => {
    const emptyBeds = candidateBeds.filter((b) => b.status === "empty");
    if (emptyBeds.length === 0) {
      if (showToast) showToast("Không có luống trống nào trong bộ lọc hiện tại.", "info");
      return;
    }

    let remainingNeed = Number(targetPlantedQuantity) || 0;
    const newAllocations = emptyBeds.map((bed, idx) => {
      const area = Number(bed.size) || 20;
      const maxCap = getBedMaxCapacity(bed);
      const allocQty = remainingNeed > 0 ? Math.min(maxCap, remainingNeed) : maxCap;
      remainingNeed = Math.max(0, remainingNeed - allocQty);

      return {
        bed: String(bed._id || bed.id),
        bedName: bed.name,
        cageName: getBedCageName(bed),
        bedAreaM2: area,
        allocatedQuantity: allocQty,
        density: currentDensity,
        isPrimary: idx === 0,
        notes: "",
        maxCapacity: maxCap,
      };
    });

    onChangeAllocations(newAllocations);
    if (newAllocations.length > 0 && onPrimaryBedChange) {
      onPrimaryBedChange(newAllocations[0].bed);
    }
  };

  return (
    <div className="multi-bed-allocation-container">
      {/* ── TOOLBAR HÀNH ĐỘNG THÔNG MINH ── */}
      <div className="alloc-actions-toolbar">
        <div className="alloc-toolbar-left">
          <button
            type="button"
            className="alloc-btn-suggest"
            onClick={handleAutoSuggest}
            disabled={loadingSuggest || !greenhouseId}
            title="Hệ thống tự động quét các luống trống và tính toán diện tích cần thiết"
          >
            {loadingSuggest ? (
              <>
                <span className="alloc-spinner" /> Đang tính toán gợi ý...
              </>
            ) : (
              <>⚡ Gợi ý phân bổ tự động theo diện tích</>
            )}
          </button>

          <button
            type="button"
            className="alloc-btn-ghost"
            onClick={handleSelectAllEmpty}
            disabled={candidateBeds.length === 0}
            title="Chọn tất cả luống trống hiển thị bên dưới"
          >
            + Chọn tất cả luống trống
          </button>
        </div>

        <div className="alloc-toolbar-right">
          <button
            type="button"
            className="alloc-btn-tiny"
            onClick={handleDistributeEqually}
            disabled={allocations.length === 0}
            title="Chia đều tổng số cây cho các luống đã chọn"
          >
            ⚖️ Chia đều
          </button>
          <button
            type="button"
            className="alloc-btn-tiny"
            onClick={handleFillMax}
            disabled={allocations.length === 0}
            title="Điền tối đa sức chứa cho từng luống"
          >
            🔄 Điền max sức chứa
          </button>
          <button
            type="button"
            className="alloc-btn-tiny danger"
            onClick={() => onChangeAllocations([])}
            disabled={allocations.length === 0}
            title="Xóa danh sách phân bổ"
          >
            🧹 Đặt lại
          </button>
        </div>
      </div>

      {/* ── BANNER KẾT QUẢ GỢI Ý (NẾU CÓ) ── */}
      {suggestResult && (
        <div className={`alloc-suggest-banner ${suggestResult.isSufficient ? "success" : "warning"}`}>
          <div className="suggest-banner-icon">
            {suggestResult.isSufficient ? "🎯" : "⚠️"}
          </div>
          <div className="suggest-banner-content">
            <strong>
              {suggestResult.isSufficient
                ? "Phương án phân bổ tối ưu VietGAP:"
                : "Cảnh báo diện tích không đủ đáp ứng:"}
            </strong>
            <p>
              Giống: <strong>{suggestResult.cropName}</strong> • Mật độ khuyến nghị:{" "}
              <strong>{suggestResult.recommendedDensity} cây/m²</strong> • Diện tích đất tối thiểu:{" "}
              <strong>{suggestResult.minAreaNeeded} m²</strong> • Luống trống khả dụng:{" "}
              <strong>{suggestResult.availableBedsCount} luống</strong>.
              {!suggestResult.isSufficient && (
                <span className="suggest-missing-alert">
                  {" "}
                  (Còn thiếu <strong>{suggestResult.unallocatedQuantity} cây</strong> chưa có luống
                  trống!)
                </span>
              )}
            </p>
          </div>
        </div>
      )}

      {/* ── TIẾN ĐỘ & BẢNG ĐIỀU KHIỂN PHÂN BỔ ── */}
      <div className="alloc-progress-card">
        <div className="alloc-progress-header">
          <div className="alloc-metric-box">
            <span className="metric-label">Mục tiêu vụ trồng</span>
            <span className="metric-value">{stats.target.toLocaleString()} cây</span>
          </div>

          <div className="alloc-metric-box">
            <span className="metric-label">Đã phân bổ ({allocations.length} luống)</span>
            <span className={`metric-value ${stats.statusType}`}>
              {stats.totalQty.toLocaleString()} cây
            </span>
          </div>

          <div className="alloc-metric-box">
            <span className="metric-label">Tổng diện tích luống</span>
            <span className="metric-value">{stats.totalArea.toFixed(1)} m²</span>
          </div>

          <div className="alloc-metric-box">
            <span className="metric-label">Mật độ trung bình</span>
            <span className="metric-value">{stats.avgDensity} cây/m²</span>
          </div>
        </div>

        {/* Thanh tiến độ trực quan */}
        <div className="alloc-bar-wrapper">
          <div className="alloc-track">
            <div
              className={`alloc-fill ${stats.statusType}`}
              style={{ width: `${Math.min(100, (stats.totalQty / (stats.target || 1)) * 100)}%` }}
            />
          </div>
          <div className="alloc-bar-label">
            {stats.statusType === "exact" && (
              <span className="badge-status-exact">
                ✅ Đã phân bổ chính xác 100% ({stats.totalQty}/{stats.target} cây)
              </span>
            )}
            {stats.statusType === "under" && (
              <span className="badge-status-under">
                ⚠️ Còn thiếu {stats.diff.toLocaleString()} cây chưa phân bổ vào luống
              </span>
            )}
            {stats.statusType === "over" && (
              <span className="badge-status-over">
                🚨 Đang phân bổ vượt quá {Math.abs(stats.diff).toLocaleString()} cây so với quy mô
              </span>
            )}
          </div>
        </div>
      </div>

      {/* ── BỘ LỌC DANH SÁCH LUỐNG ── */}
      <div className="alloc-filter-strip">
        <div className="strip-group">
          <label>Lọc theo Lồng kính:</label>
          <select
            className="strip-select"
            value={filterCage}
            onChange={(e) => setFilterCage(e.target.value)}
          >
            <option value="all">Tất cả lồng trong nhà kính ({candidateBeds.length} luống)</option>
            {greenhouseCages.map((cg) => (
              <option key={cg._id} value={cg._id}>
                {cg.name}
              </option>
            ))}
          </select>
        </div>

        <div className="strip-group">
          <label className="strip-checkbox-label">
            <input
              type="checkbox"
              checked={onlyEmpty}
              onChange={(e) => setOnlyEmpty(e.target.checked)}
            />
            <span>Chỉ hiển thị luống trống (Đất nghỉ / Sẵn sàng)</span>
          </label>
        </div>
      </div>

      {/* ── BẢNG DANH SÁCH LUỐNG & CẤU HÌNH PHÂN BỔ ── */}
      <div className="alloc-table-container">
        <table className="alloc-table">
          <thead>
            <tr>
              <th style={{ width: "45px", textAlign: "center" }}>Chọn</th>
              <th>Luống & Lồng kính</th>
              <th style={{ width: "120px" }}>Diện tích</th>
              <th style={{ width: "120px" }}>Sức chứa max</th>
              <th style={{ width: "190px" }}>Số lượng gieo (Cây)</th>
              <th style={{ width: "110px", textAlign: "center" }}>Luống chính</th>
              <th>Ghi chú luống</th>
            </tr>
          </thead>
          <tbody>
            {candidateBeds.length === 0 ? (
              <tr>
                <td colSpan="7" className="alloc-empty-row">
                  🔍 Không tìm thấy luống đất nào phù hợp với bộ lọc trong nhà kính này.
                </td>
              </tr>
            ) : (
              candidateBeds.map((bed) => {
                const bId = String(bed._id || bed.id);
                const isSelected = allocMap.has(bId);
                const currentAlloc = allocMap.get(bId) || {};
                const area = Number(bed.size) || 20;
                const maxCap = getBedMaxCapacity(bed);
                const isOverCap =
                  isSelected && Number(currentAlloc.allocatedQuantity || 0) > maxCap;
                const busyCycle = busyBedMap ? busyBedMap[bId] : null;
                const isBedBusy = !!busyCycle || bed.status === "planted";

                return (
                  <tr
                    key={bId}
                    className={`${isSelected ? "row-selected" : ""} ${isOverCap ? "row-warning" : ""} ${isBedBusy ? "row-busy" : ""}`}
                  >
                    {/* 1. Checkbox chọn */}
                    <td style={{ textAlign: "center" }}>
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => {
                          if (!isSelected && isBedBusy && showToast) {
                            showToast(`Cảnh báo: Luống ${bed.name} hiện đang có vụ trồng hoạt động (${busyCycle?.name || "Đang canh tác"}).`, "warning");
                          }
                          handleToggleBed(bed);
                        }}
                        className="alloc-checkbox"
                      />
                    </td>

                    {/* 2. Luống & Lồng */}
                    <td>
                      <div className="bed-info-cell">
                        <strong className="bed-name">{bed.name}</strong>
                        <span className="bed-cage-tag">› {getBedCageName(bed)}</span>
                        {isBedBusy ? (
                          <span
                            className="bed-status-chip planted"
                            style={{ background: "#fee2e2", color: "#b91c1c", border: "1px solid #fecaca" }}
                            title={`Đang có vụ: ${busyCycle?.name || "Đang canh tác"}`}
                          >
                            🔴 BẬN {busyCycle ? `(${busyCycle.name})` : ""}
                          </span>
                        ) : (
                          <span
                            className={`bed-status-chip ${bed.status === "empty" ? "empty" : "planted"}`}
                          >
                            {bed.status === "under_renovation" ? "🔧 Đang cải tạo" : bed.status === "empty" ? "⚪ Trống" : "🟢 Đang trồng"}
                          </span>
                        )}
                      </div>
                    </td>

                    {/* 3. Diện tích */}
                    <td>
                      <span className="bed-area-text">
                        {area.toFixed(1)} m²
                        <small>({bed.length || 10}m × {bed.width || 2}m)</small>
                      </span>
                    </td>

                    {/* 4. Sức chứa tối đa */}
                    <td>
                      <span className="bed-cap-text">
                        ~{maxCap} cây
                        <small>({currentDensity} c/m²)</small>
                      </span>
                    </td>

                    {/* 5. Số lượng phân bổ */}
                    <td>
                      {isSelected ? (
                        <div className="alloc-qty-input-group">
                          <input
                            type="number"
                            min="1"
                            className={`alloc-qty-input ${isOverCap ? "input-over-cap" : ""}`}
                            value={currentAlloc.allocatedQuantity || 0}
                            onChange={(e) => handleQuantityChange(bId, e.target.value)}
                          />
                          <button
                            type="button"
                            className="alloc-btn-fill-max"
                            onClick={() => handleQuantityChange(bId, maxCap)}
                            title="Lấp đầy theo sức chứa tối đa của luống"
                          >
                            Max
                          </button>
                        </div>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                      {isOverCap && (
                        <div className="warn-over-cap">⚠️ Vượt sức chứa khuyến nghị</div>
                      )}
                    </td>

                    {/* 6. Luống chính (Primary) */}
                    <td style={{ textAlign: "center" }}>
                      {isSelected ? (
                        <label className="primary-radio-label" title="Chọn làm luống đại diện vụ trồng">
                          <input
                            type="radio"
                            name="primaryBedRadio"
                            checked={Boolean(currentAlloc.isPrimary)}
                            onChange={() => handleSetPrimary(bId)}
                          />
                          <span className={currentAlloc.isPrimary ? "primary-star-active" : ""}>
                            {currentAlloc.isPrimary ? "⭐ Chính" : "Phụ"}
                          </span>
                        </label>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>

                    {/* 7. Ghi chú */}
                    <td>
                      {isSelected ? (
                        <input
                          type="text"
                          className="alloc-note-input"
                          placeholder="Ghi chú phân bổ..."
                          value={currentAlloc.notes || ""}
                          onChange={(e) => {
                            const val = e.target.value;
                            const updated = allocations.map((a) =>
                              String(a.bed || a.bedId) === bId ? { ...a, notes: val } : a
                            );
                            onChangeAllocations(updated);
                          }}
                        />
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
