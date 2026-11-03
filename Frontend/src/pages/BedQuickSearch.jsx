import React, { useState, useEffect, useRef, useMemo } from "react";

// Hàm chuẩn hóa tiếng Việt không dấu để tìm kiếm thông minh
function normalizeText(str) {
  if (!str) return "";
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

export default function BedQuickSearch({
  greenhouses = [],
  cages = [],
  beds = [],
  alerts = [],
  onSelectLocation,
  selectedBedId = "",
}) {
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);

  const containerRef = useRef(null);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  // Debounce input search query (250ms)
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query);
      setSelectedIndex(0);
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

  // Lắng nghe phím tắt toàn cục Ctrl + K hoặc Cmd + K
  useEffect(() => {
    const handleGlobalKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
        setIsOpen(true);
      }
      if (e.key === "Escape" && isOpen) {
        setIsOpen(false);
      }
    };
    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, [isOpen]);

  // Đóng dropdown khi click ra ngoài
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Xây dựng mảng phẳng (Flattened Map) toàn bộ luống với phân cấp Nhà kính -> Lồng -> Luống
  const flattenedBeds = useMemo(() => {
    const ghMap = new Map();
    greenhouses.forEach((g) => ghMap.set(g._id, g));

    const cageMap = new Map();
    cages.forEach((c) => cageMap.set(c._id, c));

    // Tập hợp tất cả các cảnh báo active theo luống
    const alertBedMap = new Map();
    alerts.forEach((a) => {
      if (a.status === "active") {
        const bId = typeof a.bed === "object" ? a.bed?._id : a.bed;
        if (bId) {
          alertBedMap.set(bId, (alertBedMap.get(bId) || 0) + 1);
        }
      }
    });

    return beds.map((bed) => {
      // Tìm cage
      let cageObj = null;
      if (bed.cage && typeof bed.cage === "object") {
        cageObj = bed.cage;
      } else if (bed.cage && cageMap.has(bed.cage)) {
        cageObj = cageMap.get(bed.cage);
      }

      // Tìm greenhouse
      let ghObj = null;
      if (cageObj?.greenhouse) {
        if (typeof cageObj.greenhouse === "object") {
          ghObj = cageObj.greenhouse;
        } else if (ghMap.has(cageObj.greenhouse)) {
          ghObj = ghMap.get(cageObj.greenhouse);
        }
      }

      const ghName = ghObj?.name || "Nhà kính";
      const cageName = cageObj?.name || "Lồng kính";
      const bedName = bed.name || "Luống trồng";

      const searchContent = `${bedName} ${cageName} ${ghName} ${bed.soilType || ""}`;
      const normalizedSearch = normalizeText(searchContent);
      const activeAlertCount = alertBedMap.get(bed._id) || 0;

      return {
        bedId: bed._id,
        bedName,
        cageId: cageObj?._id || "",
        cageName,
        greenhouseId: ghObj?._id || "",
        greenhouseName: ghName,
        status: bed.status || "empty",
        activeAlertCount,
        searchContent,
        normalizedSearch,
      };
    });
  }, [greenhouses, cages, beds, alerts]);

  // Lọc kết quả tìm kiếm
  const searchResults = useMemo(() => {
    const trimmed = debouncedQuery.trim();
    if (!trimmed) {
      // Khi chưa nhập, hiển thị tối đa 8 luống đầu tiên hoặc luống có cảnh báo
      return flattenedBeds
        .slice()
        .sort((a, b) => b.activeAlertCount - a.activeAlertCount)
        .slice(0, 8);
    }

    const normalizedQ = normalizeText(trimmed);
    const keywords = normalizedQ.split(/\s+/).filter(Boolean);

    return flattenedBeds
      .filter((item) => {
        return keywords.every((kw) => item.normalizedSearch.includes(kw));
      })
      .slice(0, 15);
  }, [flattenedBeds, debouncedQuery]);

  const handleSelect = (item) => {
    if (onSelectLocation) {
      onSelectLocation({
        greenhouseId: item.greenhouseId,
        cageId: item.cageId,
        bedId: item.bedId,
        bedName: item.bedName,
      });
    }
    setQuery("");
    setIsOpen(false);
  };

  // Điều hướng bằng phím mũi tên & Enter
  const handleKeyDown = (e) => {
    if (!isOpen && (e.key === "ArrowDown" || e.key === "Enter")) {
      setIsOpen(true);
      return;
    }

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((prev) =>
        prev < searchResults.length - 1 ? prev + 1 : 0
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((prev) =>
        prev > 0 ? prev - 1 : searchResults.length - 1
      );
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (searchResults[selectedIndex]) {
        handleSelect(searchResults[selectedIndex]);
      }
    }
  };

  return (
    <div className="bed-quick-search-wrapper" ref={containerRef}>
      <div className={`bed-quick-search-input-box ${isOpen ? "focused" : ""}`}>
        <span className="bed-search-icon" aria-hidden="true">🔍</span>
        <input
          ref={inputRef}
          type="text"
          className="bed-quick-search-input"
          placeholder="Tìm nhanh tên luống, lồng, nhà kính..."
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!isOpen) setIsOpen(true);
          }}
          onFocus={() => setIsOpen(true)}
          onKeyDown={handleKeyDown}
          aria-label="Tìm kiếm nhanh luống trồng"
        />
        {query ? (
          <button
            type="button"
            className="search-clear-btn"
            onClick={() => {
              setQuery("");
              setDebouncedQuery("");
              inputRef.current?.focus();
            }}
            title="Xóa tìm kiếm"
          >
            ✕
          </button>
        ) : (
          <kbd className="search-shortcut-badge" title="Nhấn Ctrl + K để tìm nhanh">
            Ctrl K
          </kbd>
        )}
      </div>

      {/* DROPDOWN KẾT QUẢ GỢI Ý */}
      {isOpen && (
        <div className="bed-quick-search-dropdown" ref={listRef}>
          <div className="dropdown-header-bar">
            <span>
              {debouncedQuery ? `Kết quả tìm kiếm (${searchResults.length})` : "Gợi ý vị trí canh tác nhanh"}
            </span>
            <span className="dropdown-hint-kbd">↑↓ di chuyển • ↵ chọn • Esc đóng</span>
          </div>

          <div className="search-results-list">
            {searchResults.length > 0 ? (
              searchResults.map((item, idx) => {
                const isSelected = idx === selectedIndex;
                const isCurrentActive = item.bedId === selectedBedId;

                return (
                  <div
                    key={item.bedId}
                    className={`search-result-item ${isSelected ? "highlighted" : ""} ${isCurrentActive ? "current-active" : ""}`}
                    onClick={() => handleSelect(item)}
                    onMouseEnter={() => setSelectedIndex(idx)}
                  >
                    <div className="result-main-col">
                      <div className="result-breadcrumb">
                        <span className="breadcrumb-gh">{item.greenhouseName}</span>
                        <span className="breadcrumb-separator">›</span>
                        <span className="breadcrumb-cage">{item.cageName}</span>
                        <span className="breadcrumb-separator">›</span>
                        <strong className="breadcrumb-bed">{item.bedName}</strong>
                      </div>
                    </div>

                    <div className="result-meta-col">
                      {item.activeAlertCount > 0 ? (
                        <span className="badge-alert-pill" title={`${item.activeAlertCount} sự cố đang kích hoạt`}>
                          🚨 {item.activeAlertCount} Cảnh báo
                        </span>
                      ) : (
                        <span
                          className={`badge-status-pill ${item.status === "growing" ? "status-growing" : item.status === "empty" ? "status-empty" : "status-other"}`}
                        >
                          {item.status === "growing" ? "🟢 Đang trồng" : item.status === "empty" ? "⚪ Trống" : "🟠 Thu hoạch"}
                        </span>
                      )}
                      {isCurrentActive && <span className="current-indicator">Đang xem</span>}
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="search-empty-state">
                <span>🔎</span>
                <p>Không tìm thấy vị trí nào phù hợp với từ khóa "<strong>{debouncedQuery}</strong>"</p>
                <small>Thử tìm theo từ khóa: Tên luống (VD: Luống 01), Lồng (VD: Lồng A), hoặc Nhà kính.</small>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

