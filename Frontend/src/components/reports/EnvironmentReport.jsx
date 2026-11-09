import React, { useState } from "react";
import { SvgTimelineChart } from "./SvgCharts";

export default function EnvironmentReport({
  environmentMetrics = {},
  environmentTimeline = [],
  greenhouses = [],
  cages = [],
  beds = [],
}) {
  const [activeMetric, setActiveMetric] = useState("temperature");
  const [selectedGh, setSelectedGh] = useState("all");
  const [selectedCage, setSelectedCage] = useState("all");
  const [selectedBed, setSelectedBed] = useState("all");

  const {
    temperature = { avg: "0.0", min: "0.0", max: "0.0", unit: "°C" },
    soilMoisture = { avg: "0.0", min: "0.0", max: "0.0", unit: "%" },
    airHumidity = { avg: "0.0", min: "0.0", max: "0.0", unit: "%" },
    light = { avg: 0, min: 0, max: 0, unit: "lux" },
  } = environmentMetrics || {};

  // Lọc lồng kính theo nhà kính được chọn
  const filteredCages = selectedGh === "all"
    ? cages
    : cages.filter((c) => (c.greenhouse?._id || c.greenhouse) === selectedGh);

  // Lọc luống theo lồng kính hoặc nhà kính được chọn
  const filteredBeds = selectedCage !== "all"
    ? beds.filter((b) => (b.cage?._id || b.cage) === selectedCage)
    : selectedGh !== "all"
    ? beds.filter((b) => (b.greenhouse?._id || b.greenhouse) === selectedGh)
    : beds;

  const metricTabs = [
    { key: "temperature", label: "Nhiệt độ", icon: "🌡️", unit: "°C", color: "#ef4444" },
    { key: "soilMoisture", label: "Độ ẩm đất", icon: "💧", unit: "%", color: "#06b6d4" },
    { key: "airHumidity", label: "Độ ẩm không khí", icon: "💨", unit: "%", color: "#3b82f6" },
    { key: "light", label: "Cường độ ánh sáng", icon: "☀️", unit: "lux", color: "#eab308" },
  ];

  return (
    <section className="report-section-card">
      <div className="section-card-header">
        <div className="header-title-box">
          <span className="section-badge">Module 04</span>
          <h2>🌡️ Điều kiện môi trường nhà kính</h2>
          <p className="section-desc">
            Quan trắc vi khí hậu thời gian thực, dải nhiệt độ, ẩm độ và bức xạ quang phổ trong nhà màng
          </p>
        </div>

        {/* BỘ LỌC ĐA CẤP: NHÀ KÍNH -> LỒNG KÍNH -> LUỐNG */}
        <div className="env-hierarchy-filter">
          <select
            className="env-filter-select"
            value={selectedGh}
            onChange={(e) => {
              setSelectedGh(e.target.value);
              setSelectedCage("all");
              setSelectedBed("all");
            }}
          >
            <option value="all">Tất cả nhà kính</option>
            {greenhouses.map((g) => (
              <option key={g._id || g.id} value={g._id || g.id}>
                {g.name}
              </option>
            ))}
          </select>

          <select
            className="env-filter-select"
            value={selectedCage}
            onChange={(e) => {
              setSelectedCage(e.target.value);
              setSelectedBed("all");
            }}
          >
            <option value="all">Tất cả lồng kính</option>
            {filteredCages.map((cg) => (
              <option key={cg._id || cg.id} value={cg._id || cg.id}>
                {cg.name}
              </option>
            ))}
          </select>

          <select
            className="env-filter-select"
            value={selectedBed}
            onChange={(e) => setSelectedBed(e.target.value)}
          >
            <option value="all">Tất cả luống trồng</option>
            {filteredBeds.map((b) => (
              <option key={b._id || b.id} value={b._id || b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 4 CARD CHỈ SỐ MÔI TRƯỜNG: MIN, MAX, AVG */}
      <div className="env-metrics-grid">
        {/* Nhiệt độ */}
        <div
          className={`env-metric-card ${activeMetric === "temperature" ? "selected" : ""}`}
          onClick={() => setActiveMetric("temperature")}
        >
          <div className="env-card-top">
            <span className="env-icon bg-red-soft">🌡️</span>
            <span className="env-name">Nhiệt độ không khí</span>
          </div>
          <div className="env-main-val">
            <strong>{temperature.avg}</strong>
            <span className="env-unit">{temperature.unit}</span>
          </div>
          <div className="env-min-max-row">
            <span>Thấp nhất: <strong>{temperature.min} {temperature.unit}</strong></span>
            <span>Cao nhất: <strong>{temperature.max} {temperature.unit}</strong></span>
          </div>
        </div>

        {/* Độ ẩm đất */}
        <div
          className={`env-metric-card ${activeMetric === "soilMoisture" ? "selected" : ""}`}
          onClick={() => setActiveMetric("soilMoisture")}
        >
          <div className="env-card-top">
            <span className="env-icon bg-cyan-soft">💧</span>
            <span className="env-name">Độ ẩm giá thể / đất</span>
          </div>
          <div className="env-main-val">
            <strong>{soilMoisture.avg}</strong>
            <span className="env-unit">{soilMoisture.unit}</span>
          </div>
          <div className="env-min-max-row">
            <span>Thấp nhất: <strong>{soilMoisture.min} {soilMoisture.unit}</strong></span>
            <span>Cao nhất: <strong>{soilMoisture.max} {soilMoisture.unit}</strong></span>
          </div>
        </div>

        {/* Độ ẩm không khí */}
        <div
          className={`env-metric-card ${activeMetric === "airHumidity" ? "selected" : ""}`}
          onClick={() => setActiveMetric("airHumidity")}
        >
          <div className="env-card-top">
            <span className="env-icon bg-blue-soft">💨</span>
            <span className="env-name">Độ ẩm không khí</span>
          </div>
          <div className="env-main-val">
            <strong>{airHumidity.avg}</strong>
            <span className="env-unit">{airHumidity.unit}</span>
          </div>
          <div className="env-min-max-row">
            <span>Thấp nhất: <strong>{airHumidity.min} {airHumidity.unit}</strong></span>
            <span>Cao nhất: <strong>{airHumidity.max} {airHumidity.unit}</strong></span>
          </div>
        </div>

        {/* Ánh sáng */}
        <div
          className={`env-metric-card ${activeMetric === "light" ? "selected" : ""}`}
          onClick={() => setActiveMetric("light")}
        >
          <div className="env-card-top">
            <span className="env-icon bg-amber-soft">☀️</span>
            <span className="env-name">Cường độ ánh sáng</span>
          </div>
          <div className="env-main-val">
            <strong>{Number(light.avg).toLocaleString("vi-VN")}</strong>
            <span className="env-unit">{light.unit}</span>
          </div>
          <div className="env-min-max-row">
            <span>Thấp: <strong>{Number(light.min).toLocaleString("vi-VN")}</strong></span>
            <span>Cao: <strong>{Number(light.max).toLocaleString("vi-VN")}</strong></span>
          </div>
        </div>
      </div>

      {/* BIỂU ĐỒ DIỄN BIẾN THEO THỜI GIAN */}
      <div className="env-timeline-box">
        <div className="timeline-header-tabs">
          <span className="timeline-title">
            Biểu đồ diễn biến theo thời gian (
            {metricTabs.find((m) => m.key === activeMetric)?.label}
            )
          </span>
          <div className="timeline-switch-buttons">
            {metricTabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                className={`btn-metric-pill ${activeMetric === tab.key ? "active" : ""}`}
                onClick={() => setActiveMetric(tab.key)}
              >
                {tab.icon} {tab.label}
              </button>
            ))}
          </div>
        </div>

        <SvgTimelineChart
          data={environmentTimeline}
          activeMetric={activeMetric}
          height={240}
        />
      </div>
    </section>
  );
}
