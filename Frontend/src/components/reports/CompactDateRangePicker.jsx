import React, { useState, useEffect, useRef, useMemo } from "react";
import { formatDateToYMD, getPresetDates } from "../../services/reportService";

const VIETNAMESE_MONTHS = [
  "Tháng một",
  "Tháng hai",
  "Tháng ba",
  "Tháng tư",
  "Tháng năm",
  "Tháng sáu",
  "Tháng bảy",
  "Tháng tám",
  "Tháng chín",
  "Tháng mười",
  "Tháng mười một",
  "Tháng mười hai",
];

/**
 * Định dạng DD/MM/YYYY an toàn tuyệt đối
 */
const formatDisplayDate = (val) => {
  if (!val) return "";
  if (typeof val === "object" && val !== null) {
    if (val.startDate) return formatDisplayDate(val.startDate);
    if (val instanceof Date) return formatDateToYMD(val);
  }
  const str = String(val).trim();
  const parts = str.split("-");
  if (parts.length !== 3) return str;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
};

export default function CompactDateRangePicker({
  startDate = "",
  endDate = "",
  timeRange = "30days",
  onChange,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef(null);

  const todayStr = useMemo(() => formatDateToYMD(new Date()), []);

  // Temporary selection state when picking on the calendar
  const [tempStart, setTempStart] = useState(startDate);
  const [tempEnd, setTempEnd] = useState(endDate);
  const [hoverDate, setHoverDate] = useState(null);

  // Calendar view Month & Year
  const [viewYear, setViewYear] = useState(() => {
    const d = startDate ? new Date(startDate) : new Date();
    return isNaN(d.getFullYear()) ? new Date().getFullYear() : d.getFullYear();
  });
  const [viewMonth, setViewMonth] = useState(() => {
    const d = startDate ? new Date(startDate) : new Date();
    return isNaN(d.getMonth()) ? new Date().getMonth() : d.getMonth();
  });

  // Sync when props change
  useEffect(() => {
    setTempStart(startDate);
    setTempEnd(endDate);
    if (startDate) {
      const d = new Date(startDate);
      if (!isNaN(d.getFullYear())) {
        setViewYear(d.getFullYear());
        setViewMonth(d.getMonth());
      }
    }
  }, [startDate, endDate]);

  // Click outside & ESC listener
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      document.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  // Điều hướng tháng
  const handlePrevMonth = (e) => {
    e.stopPropagation();
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = (e) => {
    e.stopPropagation();
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  // Tính toán text hiển thị trong ô input: "16/10/2026 đến 17/10/2026"
  const inputValue = useMemo(() => {
    if (timeRange === "all" || (!startDate && !endDate)) {
      return "Toàn bộ thời gian";
    }
    if (startDate && endDate) {
      return `${formatDisplayDate(startDate)} đến ${formatDisplayDate(endDate)}`;
    }
    if (startDate) {
      return `Từ ${formatDisplayDate(startDate)}`;
    }
    return "Chọn khoảng ngày...";
  }, [startDate, endDate, timeRange]);

  // Click chọn nhanh (LỌC NHANH)
  const handleQuickSelect = (presetKey) => {
    try {
      if (presetKey === "all") {
        if (typeof onChange === "function") {
          onChange({
            timeRange: "all",
            startDate: "",
            endDate: "",
          });
        }
        setTempStart("");
        setTempEnd("");
        setIsOpen(false);
        return;
      }

      const { startDate: s, endDate: e } = getPresetDates(presetKey);
      if (typeof onChange === "function") {
        onChange({
          timeRange: presetKey,
          startDate: s || "",
          endDate: e || "",
        });
      }
      setTempStart(s || "");
      setTempEnd(e || "");
      setIsOpen(false);

      if (s) {
        const d = new Date(s);
        if (!isNaN(d.getFullYear())) {
          setViewYear(d.getFullYear());
          setViewMonth(d.getMonth());
        }
      }
    } catch (err) {
      console.error("[CompactDateRangePicker] Lỗi khi chọn nhanh:", err);
    }
  };

  // Click chọn ngày trên Lịch
  const handleDayClick = (dateStr, isOtherMonth) => {
    if (isOtherMonth) return;

    if (!tempStart || (tempStart && tempEnd)) {
      // Bắt đầu chọn Start Date
      setTempStart(dateStr);
      setTempEnd("");
    } else if (tempStart && !tempEnd) {
      // Đã có Start Date -> Chọn End Date
      let finalStart = tempStart;
      let finalEnd = dateStr;

      if (dateStr < tempStart) {
        finalStart = dateStr;
        finalEnd = tempStart;
      }

      setTempStart(finalStart);
      setTempEnd(finalEnd);

      // Tự động áp dụng sau khi chọn đủ 2 ngày
      onChange({
        timeRange: "custom",
        startDate: finalStart,
        endDate: finalEnd,
      });

      // Đóng popover sau 250ms cho mượt
      setTimeout(() => {
        setIsOpen(false);
      }, 250);
    }
  };

  // Tạo lưới 42 ngày (có ngày tháng trước & tháng sau mờ xám)
  const calendarCells = useMemo(() => {
    const daysInCurrentMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate();

    // 0 = CN, 1 = T2... Quy ước tuần bắt đầu từ Thứ Hai (T2 = 0 ... CN = 6)
    const firstDayIndex = new Date(viewYear, viewMonth, 1).getDay();
    const prevDaysCount = firstDayIndex === 0 ? 6 : firstDayIndex - 1;

    const cells = [];

    // 1. Ngày của tháng trước (faded gray)
    for (let i = prevDaysCount - 1; i >= 0; i--) {
      const dayNum = daysInPrevMonth - i;
      cells.push({
        dayNumber: dayNum,
        isOtherMonth: true,
        key: `prev-${dayNum}`,
      });
    }

    // 2. Ngày của tháng hiện tại
    for (let d = 1; d <= daysInCurrentMonth; d++) {
      const dayPad = String(d).padStart(2, "0");
      const monthPad = String(viewMonth + 1).padStart(2, "0");
      const dateStr = `${viewYear}-${monthPad}-${dayPad}`;

      cells.push({
        dayNumber: d,
        dateStr,
        isOtherMonth: false,
        key: `curr-${dateStr}`,
      });
    }

    // 3. Ngày của tháng sau để vừa đủ 35 hoặc 42 ô
    const totalCurrent = cells.length;
    const targetTotal = totalCurrent > 35 ? 42 : 35;
    const nextDaysCount = targetTotal - totalCurrent;

    for (let d = 1; d <= nextDaysCount; d++) {
      cells.push({
        dayNumber: d,
        isOtherMonth: true,
        key: `next-${d}`,
      });
    }

    return cells;
  }, [viewYear, viewMonth]);

  // Kiểm tra trạng thái active của Lọc nhanh
  const is24HActive = timeRange === "today" || (startDate && endDate && startDate === endDate && startDate === todayStr);
  const is7DActive = timeRange === "7days";
  const is30DActive = timeRange === "30days";
  const isThisMonthActive = timeRange === "thisMonth";
  const isAllActive = timeRange === "all" || (!startDate && !endDate);

  return (
    <div className="clean-date-filter-cluster" ref={containerRef}>
      {/* ── KHỐI 1: LỌC NHANH (QUICK PRESET BUTTONS) ── */}
      <div className="quick-filter-group">
        <label className="filter-label">
          <span className="filter-icon">🕒</span> LỌC NHANH
        </label>
        <div className="quick-presets-pill-group">
          <button
            type="button"
            className={`pill-btn ${is24HActive ? "active" : ""}`}
            onClick={() => handleQuickSelect("today")}
            title="Xem số liệu hôm nay (24H)"
          >
            24H
          </button>
          <button
            type="button"
            className={`pill-btn ${is7DActive ? "active" : ""}`}
            onClick={() => handleQuickSelect("7days")}
            title="Xem số liệu 7 ngày qua"
          >
            7D
          </button>
          <button
            type="button"
            className={`pill-btn ${is30DActive ? "active" : ""}`}
            onClick={() => handleQuickSelect("30days")}
            title="Xem số liệu 30 ngày qua"
          >
            30D
          </button>
          <button
            type="button"
            className={`pill-btn ${isThisMonthActive ? "active" : ""}`}
            onClick={() => handleQuickSelect("thisMonth")}
            title="Xem số liệu trong tháng này"
          >
            Tháng này
          </button>
          <button
            type="button"
            className={`pill-btn ${isAllActive ? "active" : ""}`}
            onClick={() => handleQuickSelect("all")}
            title="Xem toàn bộ thời gian"
          >
            Tất cả
          </button>
        </div>
      </div>

      {/* ── KHỐI 2: KHOẢNG THỜI GIAN (SINGLE INPUT + CALENDAR POPOVER) ── */}
      <div className="date-range-group">
        <label className="filter-label">
          <span className="filter-icon">🗓️</span> KHOẢNG THỜI GIAN
        </label>
        <div className="input-trigger-container">
          <input
            type="text"
            readOnly
            className={`date-range-display-input ${isOpen ? "focused" : ""}`}
            value={inputValue}
            onClick={() => setIsOpen(!isOpen)}
            title="Nhấp để mở lịch chọn ngày bắt đầu & ngày kết thúc"
          />

          {/* ── CALENDAR POPOVER THẢ XUỐNG DƯỚI Ô INPUT ── */}
          {isOpen && (
            <div className="clean-calendar-popover">
              {/* Header Tháng / Năm và nút chuyển tháng */}
              <div className="clean-cal-header">
                <div className="cal-title-section">
                  <span className="cal-month-name">{VIETNAMESE_MONTHS[viewMonth] || `Tháng ${(Number(viewMonth) || 0) + 1}`}</span>
                  <span className="cal-year-text">{viewYear}</span>
                </div>
                <div className="cal-nav-buttons">
                  <button
                    type="button"
                    className="cal-arrow-btn"
                    onClick={handlePrevMonth}
                    title="Tháng trước"
                  >
                    ‹
                  </button>
                  <button
                    type="button"
                    className="cal-arrow-btn"
                    onClick={handleNextMonth}
                    title="Tháng sau"
                  >
                    ›
                  </button>
                </div>
              </div>

              {/* Hàng tên thứ trong tuần */}
              <div className="clean-cal-weekdays">
                <span>T2</span>
                <span>T3</span>
                <span>T4</span>
                <span>T5</span>
                <span>T6</span>
                <span>T7</span>
                <span>CN</span>
              </div>

              {/* Lưới các ô ngày */}
              <div className="clean-cal-grid">
                {calendarCells.map((cell) => {
                  if (cell.isOtherMonth) {
                    return (
                      <div key={cell.key} className="cal-day-cell other-month">
                        {cell.dayNumber}
                      </div>
                    );
                  }

                  const { dateStr, dayNumber } = cell;
                  const isStart = tempStart === dateStr;
                  const isEnd = tempEnd === dateStr;
                  const isSingle = isStart && isEnd;

                  // Kiểm tra xem ngày có nằm trong dải đang chọn hoặc hover hay không
                  let inRange = false;
                  if (tempStart && tempEnd) {
                    inRange = dateStr > tempStart && dateStr < tempEnd;
                  } else if (tempStart && !tempEnd && hoverDate) {
                    if (hoverDate > tempStart) {
                      inRange = dateStr > tempStart && dateStr <= hoverDate;
                    }
                  }

                  let cellClass = "cal-day-cell current-month";
                  if (isSingle) {
                    cellClass += " is-start is-end is-single";
                  } else if (isStart) {
                    cellClass += " is-start";
                  } else if (isEnd) {
                    cellClass += " is-end";
                  } else if (inRange) {
                    cellClass += " in-range";
                  }

                  return (
                    <div
                      key={cell.key}
                      className={cellClass}
                      onClick={() => handleDayClick(dateStr, false)}
                      onMouseEnter={() => setHoverDate(dateStr)}
                      onMouseLeave={() => setHoverDate(null)}
                      title={formatDisplayDate(dateStr)}
                    >
                      <span className="day-number">{dayNumber}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
