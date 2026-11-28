import React, { useState, useMemo } from "react";

export default function GreenhouseCompareReport({ greenhouseCompareList = [] }) {
  const [ghAId, setGhAId] = useState(() => {
    return greenhouseCompareList[0]?.id || "";
  });
  const [ghBId, setGhBId] = useState(() => {
    return greenhouseCompareList[1]?.id || greenhouseCompareList[0]?.id || "";
  });

  const ghA = useMemo(() => {
    return greenhouseCompareList.find((g) => g.id === ghAId) || greenhouseCompareList[0] || null;
  }, [greenhouseCompareList, ghAId]);

  const ghB = useMemo(() => {
    return greenhouseCompareList.find((g) => g.id === ghBId) || greenhouseCompareList[1] || greenhouseCompareList[0] || null;
  }, [greenhouseCompareList, ghBId]);

  if (!greenhouseCompareList || greenhouseCompareList.length === 0 || !ghA || !ghB) {
    return (
      <section className="report-section-card">
        <div className="section-card-header">
          <div className="header-title-box">
            <span className="section-badge">TC-REP-011</span>
            <h2>⚖️ So sánh hiệu suất giữa các nhà kính</h2>
            <p className="section-desc">
              Công cụ đối sánh trực tiếp các chỉ tiêu vận hành và chất lượng nông sản giữa 2 nhà kính
            </p>
          </div>
        </div>
        <div className="empty-report-state">
          <div className="empty-icon">🏡</div>
          <h3>Không có đủ dữ liệu nhà kính để so sánh đối đầu</h3>
          <p>Cần tối thiểu dữ liệu các cơ sở nhà kính đang hoạt động.</p>
        </div>
      </section>
    );
  }

  // 4 CHỈ SỐ SO SÁNH BẮT BUỘC THEO TC-REP-011
  const metrics = [
    {
      key: "yield",
      title: "1. Năng suất thu hoạch",
      unit: "kg/m²",
      valA: ghA.harvestYieldKgM2 || 0,
      valB: ghB.harvestYieldKgM2 || 0,
      higherIsBetter: true,
      hint: "Sản lượng trên diện tích thực canh tác",
    },
    {
      key: "water",
      title: "2. Lượng nước tưới sử dụng",
      unit: "lít",
      valA: ghA.waterUsedLiters || 0,
      valB: ghB.waterUsedLiters || 0,
      higherIsBetter: false, // Ít nước hơn = tiết kiệm hơn
      hint: "Tổng lượng nước tưới tự động rải luống",
    },
    {
      key: "fertilizer",
      title: "3. Lượng phân bón sử dụng",
      unit: "kg",
      valA: ghA.fertilizerUsedKg || 0,
      valB: ghB.fertilizerUsedKg || 0,
      higherIsBetter: false, // Tối ưu phân bón hữu cơ
      hint: "Lượng phân bón NPK và hữu cơ đã bón",
    },
    {
      key: "grade1",
      title: "4. Tỷ lệ nông sản Loại 1",
      unit: "%",
      valA: ghA.grade1Ratio || 0,
      valB: ghB.grade1Ratio || 0,
      higherIsBetter: true,
      hint: "Đạt chuẩn VietGAP xuất sắc (Grade A)",
    },
  ];

  return (
    <section className="report-section-card" id="greenhouse-compare-report-card">
      <div className="section-card-header">
        <div className="header-title-box">
          <span className="section-badge">TC-REP-011</span>
          <h2>⚖️ So sánh hiệu suất giữa các nhà kính</h2>
          <p className="section-desc">
            Đối đầu trực quan giữa 2 cơ sở: Năng suất (kg/m²), Lượng nước tưới (Lít), Phân bón (kg) và Tỷ lệ loại 1 (%)
          </p>
        </div>
      </div>

      {/* THANH CHỌN 2 NHÀ KÍNH ĐỐI ĐẦU */}
      <div className="compare-selectors-bar">
        <div className="compare-picker-box box-a">
          <span className="picker-badge badge-a">Nhà kính A (Màu xanh lam)</span>
          <select
            className="filter-select compare-select"
            value={ghAId}
            onChange={(e) => setGhAId(e.target.value)}
          >
            {greenhouseCompareList.map((g) => (
              <option key={g.id} value={g.id}>
                🏡 {g.name} ({g.area} m²)
              </option>
            ))}
          </select>
        </div>

        <div className="compare-vs-badge">
          <span>VS</span>
        </div>

        <div className="compare-picker-box box-b">
          <span className="picker-badge badge-b">Nhà kính B (Màu xanh ngọc)</span>
          <select
            className="filter-select compare-select"
            value={ghBId}
            onChange={(e) => setGhBId(e.target.value)}
          >
            {greenhouseCompareList.map((g) => (
              <option key={g.id} value={g.id}>
                🏡 {g.name} ({g.area} m²)
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* BIỂU ĐỒ CỘT ĐÔI (DOUBLE BAR CHART) TRỰC QUAN */}
      <div className="compare-chart-card">
        <div className="sub-card-header">
          <h3>Biểu đồ cột đôi so sánh trực diện (Double Bar Chart)</h3>
          <div className="compare-legend">
            <span className="legend-item">
              <span className="legend-color-box color-a"></span> {ghA.name}
            </span>
            <span className="legend-item">
              <span className="legend-color-box color-b"></span> {ghB.name}
            </span>
          </div>
        </div>

        <div className="double-bars-grid">
          {metrics.map((m) => {
            const maxVal = Math.max(m.valA, m.valB, 1);
            const widthPctA = Math.round((m.valA / maxVal) * 100);
            const widthPctB = Math.round((m.valB / maxVal) * 100);

            const isTie = m.valA === m.valB;
            const aWon = m.higherIsBetter ? m.valA > m.valB : m.valA < m.valB;

            return (
              <div key={m.key} className="double-bar-item">
                <div className="metric-header-row">
                  <span className="metric-title">{m.title}</span>
                  <span className="metric-unit">({m.unit})</span>
                </div>
                <p className="metric-hint-text">{m.hint}</p>

                {/* Thanh Nhà kính A */}
                <div className="bar-row">
                  <span className="bar-label">🏡 {ghA.name}:</span>
                  <div className="bar-track">
                    <div
                      className="bar-fill bar-fill-a"
                      style={{ width: `${Math.max(8, widthPctA)}%` }}
                    >
                      <span className="bar-val-text">
                        {m.valA.toLocaleString("vi-VN")} {m.unit}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Thanh Nhà kính B */}
                <div className="bar-row">
                  <span className="bar-label">🏡 {ghB.name}:</span>
                  <div className="bar-track">
                    <div
                      className="bar-fill bar-fill-b"
                      style={{ width: `${Math.max(8, widthPctB)}%` }}
                    >
                      <span className="bar-val-text">
                        {m.valB.toLocaleString("vi-VN")} {m.unit}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="metric-winner-tag">
                  {isTie ? (
                    <span className="winner-pill tie">Ngang bằng nhau</span>
                  ) : aWon ? (
                    <span className="winner-pill won-a">
                      🏆 {ghA.name} tối ưu hơn ({Math.abs(m.valA - m.valB).toLocaleString("vi-VN")} {m.unit})
                    </span>
                  ) : (
                    <span className="winner-pill won-b">
                      🏆 {ghB.name} tối ưu hơn ({Math.abs(m.valA - m.valB).toLocaleString("vi-VN")} {m.unit})
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* BẢNG ĐỐI CHIẾU CHI TIẾT SỐ LIỆU */}
      <div className="report-sub-card table-sub-card" style={{ marginTop: "1.5rem" }}>
        <div className="sub-card-header">
          <h3>Bảng chi tiết chênh lệch chỉ số hiệu suất</h3>
          <span className="sub-card-tag">Chênh lệch &amp; Đánh giá</span>
        </div>

        <div className="report-table-responsive">
          <table className="report-data-table">
            <thead>
              <tr>
                <th>Chỉ số so sánh cốt lõi</th>
                <th>Đơn vị tính</th>
                <th style={{ textAlign: "right" }}>🏡 {ghA.name}</th>
                <th style={{ textAlign: "right" }}>🏡 {ghB.name}</th>
                <th style={{ textAlign: "right" }}>Mức chênh lệch</th>
                <th>Đánh giá ưu thế</th>
              </tr>
            </thead>
            <tbody>
              {metrics.map((m) => {
                const diff = Math.round((m.valA - m.valB) * 10) / 10;
                const isTie = diff === 0;
                const aWon = m.higherIsBetter ? diff > 0 : diff < 0;

                return (
                  <tr key={m.key}>
                    <td>
                      <strong>{m.title}</strong>
                    </td>
                    <td>
                      <span className="category-pill">{m.unit}</span>
                    </td>
                    <td style={{ textAlign: "right", fontWeight: "700", color: "#0284c7" }}>
                      {m.valA.toLocaleString("vi-VN")}
                    </td>
                    <td style={{ textAlign: "right", fontWeight: "700", color: "#059669" }}>
                      {m.valB.toLocaleString("vi-VN")}
                    </td>
                    <td style={{ textAlign: "right", fontWeight: "800", color: "#0f172a" }}>
                      {diff > 0 ? `+${diff.toLocaleString("vi-VN")}` : diff.toLocaleString("vi-VN")} {m.unit}
                    </td>
                    <td>
                      {isTie ? (
                        <span className="status-badge">Tương đương</span>
                      ) : aWon ? (
                        <span className="status-badge badge-completed">
                          Ưu thế: {ghA.name}
                        </span>
                      ) : (
                        <span className="status-badge badge-active">
                          Ưu thế: {ghB.name}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

