import React, { useState, useMemo } from "react";

/**
 * Bộ biểu đồ SVG thuần React - Không phụ thuộc thư viện ngoài
 * Đảm bảo hiển thị sắc nét, tương tác mượt mà, hỗ trợ in ấn (Print/PDF) hoàn hảo.
 */

// 1. BIỂU ĐỒ DONUT (TRÒN KHUYẾT)
export function SvgDonutChart({ data = [], totalLabel = "Tổng số", size = 220 }) {
  const [hoveredIdx, setHoveredIdx] = useState(null);

  const total = data.reduce((sum, item) => sum + (item.count || 0), 0);
  if (total === 0) {
    return (
      <div className="svg-empty-chart">
        <p>Chưa có dữ liệu thống kê</p>
      </div>
    );
  }

  const radius = 70;
  const strokeWidth = 28;
  const circumference = 2 * Math.PI * radius;
  let accumulatedAngle = 0;

  return (
    <div className="donut-chart-container">
      <svg
        width={size}
        height={size}
        viewBox="0 0 200 200"
        className="donut-svg"
      >
        <circle
          cx="100"
          cy="100"
          r={radius}
          fill="transparent"
          stroke="#f1f5f9"
          strokeWidth={strokeWidth}
        />
        {data.map((item, idx) => {
          if (!item.count) return null;
          const strokeDasharray = `${(item.count / total) * circumference} ${circumference}`;
          const strokeDashoffset = -accumulatedAngle;
          accumulatedAngle += (item.count / total) * circumference;

          const isHovered = hoveredIdx === idx;

          return (
            <circle
              key={idx}
              cx="100"
              cy="100"
              r={radius}
              fill="transparent"
              stroke={item.color || "#16a34a"}
              strokeWidth={isHovered ? strokeWidth + 4 : strokeWidth}
              strokeDasharray={strokeDasharray}
              strokeDashoffset={strokeDashoffset}
              strokeLinecap="round"
              className="donut-slice"
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              style={{
                transform: "rotate(-90deg)",
                transformOrigin: "50% 50%",
                transition: "all 0.25s ease",
                cursor: "pointer",
                filter: isHovered ? "drop-shadow(0 4px 6px rgba(0,0,0,0.15))" : "none",
              }}
            />
          );
        })}
        {/* Nhãn trung tâm */}
        <text
          x="100"
          y="93"
          textAnchor="middle"
          className="donut-center-total"
          style={{ fontSize: "24px", fontWeight: "800", fill: "#0f172a" }}
        >
          {hoveredIdx !== null ? data[hoveredIdx]?.count : total}
        </text>
        <text
          x="100"
          y="114"
          textAnchor="middle"
          className="donut-center-label"
          style={{ fontSize: "11px", fill: "#64748b", textTransform: "uppercase", letterSpacing: "0.5px" }}
        >
          {hoveredIdx !== null ? data[hoveredIdx]?.label : totalLabel}
        </text>
      </svg>

      {/* Chú thích (Legend) */}
      <div className="chart-legend-list">
        {data.map((item, idx) => {
          const percent = Math.round((item.count / total) * 100);
          const isHovered = hoveredIdx === idx;
          return (
            <div
              key={idx}
              className={`legend-item ${isHovered ? "active" : ""}`}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              <span className="legend-color-dot" style={{ backgroundColor: item.color }} />
              <span className="legend-label">{item.label}</span>
              <span className="legend-value">
                <strong>{item.count}</strong> <small>({percent}%)</small>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// 2. BIỂU ĐỒ CỘT ĐƠN (BAR CHART)
export function SvgBarChart({ data = [], height = 240, valueUnit = "vụ", color = "#16a34a", visibleBars = null }) {
  const [hoveredIdx, setHoveredIdx] = useState(null);

  if (!data || data.length === 0) {
    return <div className="svg-empty-chart"><p>Chưa có dữ liệu</p></div>;
  }

  const maxVal = Math.max(...data.map(d => d.value || d.cyclesCount || d.yieldKg || 0), 1);
  const chartHeight = Math.max(height - 70, 150);

  const isPagedSlide = Boolean(visibleBars && data.length > visibleBars);
  const minTrackWidth = data.length > 7 ? `${data.length * 56}px` : "100%";
  const wrapStyle = isPagedSlide
    ? {
        width: `${(data.length / visibleBars) * 100}%`,
        minWidth: `${data.length * 72}px`,
        justifyContent: "flex-start",
      }
    : { minWidth: minTrackWidth };
  const colStyle = isPagedSlide ? { flex: "1 1 0", minWidth: "56px", maxWidth: "none" } : undefined;
  const labelStyle = isPagedSlide ? { maxWidth: "100%" } : undefined;

  return (
    <div className="bar-chart-container" style={{ minHeight: `${height}px` }}>
      <div className="bar-chart-bars-wrap" style={wrapStyle}>
        {data.map((item, idx) => {
          const val = item.value ?? item.cyclesCount ?? item.yieldKg ?? 0;
          const barHeight = Math.max((val / maxVal) * chartHeight, 6);
          const label = item.crop ?? item.label ?? `Mục ${idx + 1}`;
          const isHovered = hoveredIdx === idx;
          const barColor = item.color || color;

          return (
            <div
              key={idx}
              className="bar-column"
              style={colStyle}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              {/* Tooltip khi hover */}
              <div className={`bar-value-badge ${isHovered ? "visible" : ""}`}>
                {val.toLocaleString("vi-VN")} {valueUnit}
              </div>

              {/* Cột SVG */}
              <div className="bar-track" style={{ height: `${chartHeight}px` }}>
                <div
                  className="bar-fill"
                  style={{
                    height: `${barHeight}px`,
                    backgroundColor: barColor,
                    filter: isHovered ? "brightness(1.15)" : "none",
                    boxShadow: isHovered ? `0 6px 14px ${barColor}55` : "none",
                  }}
                />
              </div>

              {/* Nhãn bên dưới cột */}
              <span className="bar-label" style={labelStyle} title={label}>{label}</span>
              <span className="bar-sub-val">{val} {valueUnit}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// 3. BIỂU ĐỒ CỘT ĐÔI SO SÁNH (MỤC TIÊU VS THỰC TẾ)
export function SvgGroupedBarChart({ data = [], height = 260, unit = "kg" }) {
  const [hoveredIdx, setHoveredIdx] = useState(null);

  if (!data || data.length === 0) {
    return <div className="svg-empty-chart"><p>Chưa có dữ liệu</p></div>;
  }

  const maxVal = Math.max(
    ...data.flatMap(d => [d.target || 0, d.actual || 0]),
    1
  );
  const chartHeight = 170;

  return (
    <div className="grouped-chart-container" style={{ minHeight: `${height}px` }}>
      <div className="chart-header-legend">
        <span className="legend-chip">
          <span className="legend-dot" style={{ backgroundColor: "#0284c7" }} />
          Mục tiêu kế hoạch
        </span>
        <span className="legend-chip">
          <span className="legend-dot" style={{ backgroundColor: "#16a34a" }} />
          Thực tế thu hoạch
        </span>
      </div>

      <div className="grouped-bars-wrap">
        {data.map((item, idx) => {
          const targetHeight = Math.max(((item.target || 0) / maxVal) * chartHeight, 4);
          const actualHeight = Math.max(((item.actual || 0) / maxVal) * chartHeight, 4);
          const rate = item.target > 0 ? Math.round(((item.actual || 0) / item.target) * 100) : 0;
          const isHovered = hoveredIdx === idx;

          return (
            <div
              key={idx}
              className={`grouped-group ${isHovered ? "hovered" : ""}`}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              {/* Tooltip so sánh */}
              <div className={`grouped-tooltip ${isHovered ? "visible" : ""}`}>
                <strong>{item.label}</strong>
                <div>Mục tiêu: {item.target?.toLocaleString("vi-VN")} {unit}</div>
                <div>Thực tế: {item.actual?.toLocaleString("vi-VN")} {unit}</div>
                <div style={{ color: rate >= 100 ? "#16a34a" : "#d97706", fontWeight: "700" }}>
                  Đạt: {rate}%
                </div>
              </div>

              <div className="pair-track" style={{ height: `${chartHeight}px` }}>
                <div
                  className="bar-target"
                  style={{ height: `${targetHeight}px`, backgroundColor: "#0284c7" }}
                  title={`Mục tiêu: ${item.target} ${unit}`}
                />
                <div
                  className="bar-actual"
                  style={{
                    height: `${actualHeight}px`,
                    backgroundColor: item.actual >= item.target ? "#16a34a" : "#10b981",
                  }}
                  title={`Thực tế: ${item.actual} ${unit}`}
                />
              </div>

              <span className="group-label">{item.label}</span>
              <span className="group-rate-badge" style={{ color: rate >= 100 ? "#16a34a" : "#d97706" }}>
                {rate}%
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// 4. BIỂU ĐỒ ĐƯỜNG (LINE CHART) CHO MÔI TRƯỜNG THEO THỜI GIAN
export function SvgTimelineChart({ data = [], height = 240, activeMetric = "temperature" }) {
  const [hoveredPoint, setHoveredPoint] = useState(null);
  const len = data ? data.length : 0;

  // Chọn thông minh tối đa 6-7 mốc thời gian hiển thị đều nhau, tuyệt đối không bị đè chữ (Hook gọi vô điều kiện)
  const visibleTickIndices = useMemo(() => {
    if (len <= 7) {
      return new Set(Array.from({ length: len }, (_, i) => i));
    }
    const maxTicks = 6;
    const step = Math.ceil((len - 1) / (maxTicks - 1));
    const indices = [];
    for (let i = 0; i < len; i += step) {
      indices.push(i);
    }
    const lastIdx = len - 1;
    if (indices[indices.length - 1] !== lastIdx) {
      if (lastIdx - indices[indices.length - 1] < step * 0.6) {
        indices[indices.length - 1] = lastIdx;
      } else {
        indices.push(lastIdx);
      }
    }
    return new Set(indices);
  }, [len]);

  if (!data || data.length === 0) {
    return <div className="svg-empty-chart"><p>Chưa có dữ liệu cảm biến theo mốc thời gian</p></div>;
  }

  const metricConfigs = {
    temperature: { label: "Nhiệt độ", unit: "°C", color: "#ef4444", key: "temperature" },
    soilMoisture: { label: "Độ ẩm đất", unit: "%", color: "#06b6d4", key: "soilMoisture" },
    airHumidity: { label: "Độ ẩm không khí", unit: "%", color: "#3b82f6", key: "airHumidity" },
    light: { label: "Ánh sáng", unit: "lux", color: "#eab308", key: "light" },
  };

  const config = metricConfigs[activeMetric] || metricConfigs.temperature;
  const values = data.map(d => d[config.key] ?? 0);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const range = maxVal - minVal === 0 ? 1 : maxVal - minVal;

  const width = 800;
  const chartHeight = 145;
  const paddingX = 50;
  const paddingY = 25;
  const bottomPadding = 45;
  const svgTotalHeight = chartHeight + paddingY + bottomPadding;

  const points = data.map((d, i) => {
    const x = len === 1 ? width / 2 : paddingX + (i / (len - 1)) * (width - 2 * paddingX);
    const val = d[config.key] ?? 0;
    const y = paddingY + chartHeight - ((val - minVal) / range) * chartHeight;
    return { x, y, val, time: d.time || `T${i + 1}`, raw: d };
  });

  // Tách chuỗi thời gian: Giờ và Ngày tháng (nếu có)
  const parseTimeLabel = (timeStr) => {
    if (!timeStr) return { time: "", date: "" };
    const parts = String(timeStr).trim().split(/\s+/);
    if (parts.length >= 2) {
      return { time: parts[0], date: parts[1] };
    }
    return { time: parts[0], date: "" };
  };

  const pathD = points.reduce(
    (acc, p, i) => (i === 0 ? `M ${p.x} ${p.y}` : `${acc} L ${p.x} ${p.y}`),
    ""
  );

  const areaD = `${pathD} L ${points[points.length - 1].x} ${paddingY + chartHeight} L ${points[0].x} ${paddingY + chartHeight} Z`;

  return (
    <div className="timeline-chart-wrap">
      <svg
        viewBox={`0 0 ${width} ${svgTotalHeight}`}
        className="timeline-svg"
        preserveAspectRatio="xMidYMid meet"
      >
        <defs>
          <linearGradient id={`gradient-${config.key}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={config.color} stopOpacity="0.30" />
            <stop offset="100%" stopColor={config.color} stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {/* Các đường gióng ngang và giá trị trục Y */}
        {[0, 0.25, 0.5, 0.75, 1].map((pct, idx) => {
          const y = paddingY + chartHeight * (1 - pct);
          const v = Math.round(minVal + pct * range);
          return (
            <g key={idx}>
              <line
                x1={paddingX}
                y1={y}
                x2={width - paddingX}
                y2={y}
                stroke="#e2e8f0"
                strokeDasharray="4 4"
                strokeWidth="1"
              />
              <text
                x={paddingX - 10}
                y={y + 4}
                textAnchor="end"
                fontSize="11"
                fontWeight="500"
                fill="#94a3b8"
              >
                {v}
              </text>
            </g>
          );
        })}

        {/* Trục hoành đáy */}
        <line
          x1={paddingX}
          y1={paddingY + chartHeight}
          x2={width - paddingX}
          y2={paddingY + chartHeight}
          stroke="#cbd5e1"
          strokeWidth="1.5"
        />

        {/* Vùng đổ màu Gradient */}
        <path d={areaD} fill={`url(#gradient-${config.key})`} />

        {/* Đường nối biểu đồ chính */}
        <path
          d={pathD}
          fill="none"
          stroke={config.color}
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Đường dóng dọc khi hover (Crosshair indicator) */}
        {hoveredPoint && (
          <line
            x1={hoveredPoint.x}
            y1={paddingY}
            x2={hoveredPoint.x}
            y2={paddingY + chartHeight}
            stroke={config.color}
            strokeWidth="1.5"
            strokeDasharray="3 3"
            opacity="0.65"
          />
        )}

        {/* Nhãn trục thời gian X - Chỉ hiển thị các mốc được lọc đều, chia dòng Giờ và Ngày */}
        {points.map((p, idx) => {
          if (!visibleTickIndices.has(idx)) return null;
          const { time: timePart, date: datePart } = parseTimeLabel(p.time);
          return (
            <g key={`tick-${idx}`} className="timeline-axis-tick">
              <line
                x1={p.x}
                y1={paddingY + chartHeight}
                x2={p.x}
                y2={paddingY + chartHeight + 6}
                stroke="#94a3b8"
                strokeWidth="1.5"
              />
              <text
                x={p.x}
                y={paddingY + chartHeight + 18}
                textAnchor="middle"
                fontSize="11"
                fontWeight="600"
                fill="#475569"
              >
                {timePart}
                {datePart && (
                  <tspan x={p.x} dy="13" fontSize="9.5" fontWeight="400" fill="#94a3b8">
                    {datePart}
                  </tspan>
                )}
              </text>
            </g>
          );
        })}

        {/* Vùng tương tác hover & Các điểm nút (Nodes) */}
        {points.map((p, idx) => {
          const isHovered = hoveredPoint?.time === p.time;
          const hitWidth = Math.max(22, (width - 2 * paddingX) / len);
          return (
            <g key={`node-${idx}`} className="timeline-node">
              {/* Hitbox vô hình giúp rê chuột mượt mà */}
              <rect
                x={p.x - hitWidth / 2}
                y={paddingY}
                width={hitWidth}
                height={chartHeight + 10}
                fill="transparent"
                style={{ cursor: "pointer" }}
                onMouseEnter={() => setHoveredPoint(p)}
                onMouseLeave={() => setHoveredPoint(null)}
              />

              {/* Vòng sáng ngoài khi hover */}
              {isHovered && (
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={10}
                  fill={config.color}
                  fillOpacity="0.2"
                  style={{ pointerEvents: "none" }}
                />
              )}

              {/* Điểm nút chính */}
              <circle
                cx={p.x}
                cy={p.y}
                r={isHovered ? 6 : 3.5}
                fill="#ffffff"
                stroke={config.color}
                strokeWidth={isHovered ? 3 : 2}
                style={{ cursor: "pointer", transition: "all 0.15s ease", pointerEvents: "none" }}
              />
            </g>
          );
        })}
      </svg>

      {/* Tooltip khi hover điểm nút */}
      {hoveredPoint && (
        <div className="timeline-floating-tooltip">
          <span>🕒 {hoveredPoint.time}</span>
          <strong>
            {hoveredPoint.val} {config.unit}
          </strong>
        </div>
      )}
    </div>
  );
}

// 5. VÒNG TRÒN TIẾN ĐỘ (PROGRESS RING)
export function SvgProgressRing({ rate = 0, size = 90, stroke = 10, color = "#16a34a" }) {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const numRate = Number(rate) || 0;
  const clampedRate = Math.min(Math.max(numRate, 0), 100);
  const strokeDashoffset = circumference - (clampedRate / 100) * circumference;

  return (
    <div className="progress-ring-wrap" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="transparent"
          stroke="#e2e8f0"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="transparent"
          stroke={color}
          strokeWidth={stroke}
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          style={{
            transform: "rotate(-90deg)",
            transformOrigin: "50% 50%",
            transition: "stroke-dashoffset 0.8s ease",
          }}
        />
        <text
          x="50%"
          y="50%"
          dy="0.35em"
          textAnchor="middle"
          fontSize={size * 0.22}
          fontWeight="800"
          fill="#0f172a"
        >
          {Math.round(rate)}%
        </text>
      </svg>
    </div>
  );
}
