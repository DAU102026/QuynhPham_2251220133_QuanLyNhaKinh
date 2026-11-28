import React from "react";
import { SvgProgressRing } from "./SvgCharts";

export default function TraceabilityReport({
  traceabilityReport = {},
}) {
  const {
    totalTracedLots = 0,
    completeProfileLots = 0,
    incompleteProfileLots = 0,
    totalScanCount = 0,
    completionRate = 0,
    lifecycleFlow = [],
  } = traceabilityReport;

  return (
    <section className="report-section-card">
      <div className="section-card-header">
        <div className="header-title-box">
          <span className="section-badge badge-primary">Module 08</span>
          <h2>🔍 Báo cáo truy xuất nguồn gốc & Chuỗi cung ứng minh bạch</h2>
          <p className="section-desc">
            Đo lường mức độ hoàn thiện dữ liệu số xuyên suốt từ hạt giống đến bàn ăn người tiêu dùng
          </p>
        </div>
      </div>

      {/* CHỈ SỐ TRUY XUẤT */}
      <div className="trace-kpi-row">
        <div className="trace-kpi-item">
          <span className="trace-kpi-num">{totalTracedLots}</span>
          <span className="trace-kpi-lbl">Lô sản phẩm có mã QR</span>
        </div>
        <div className="trace-kpi-item">
          <span className="trace-kpi-num text-emerald">{completeProfileLots}</span>
          <span className="trace-kpi-lbl">Hồ sơ 100% đầy đủ</span>
        </div>
        <div className="trace-kpi-item">
          <span className="trace-kpi-num text-warning">{incompleteProfileLots}</span>
          <span className="trace-kpi-lbl">Chưa hoàn thiện hồ sơ</span>
        </div>
        <div className="trace-kpi-item">
          <span className="trace-kpi-num text-primary">{Number(totalScanCount).toLocaleString("vi-VN")}</span>
          <span className="trace-kpi-lbl">Lượt quét QR của khách</span>
        </div>
        <div className="trace-kpi-item ring-item">
          <SvgProgressRing rate={completionRate} size={64} stroke={7} color="#0284c7" />
          <span className="trace-kpi-lbl">Tỷ lệ hoàn thiện hồ sơ</span>
        </div>
      </div>

      {/* QUY TRÌNH 7 BƯỚC: HẠT GIỐNG -> TRUY XUẤT */}
      <div className="lifecycle-flow-card">
        <h3 className="flow-title">Chuỗi dữ liệu truy xuất vòng đời nông sản khép kín</h3>
        <p className="flow-sub">Tỷ lệ hoàn thành ghi chép số hóa trên từng chặng sản xuất:</p>

        <div className="flow-steps-track">
          {lifecycleFlow.map((step, idx) => (
            <React.Fragment key={step.step}>
              <div className="flow-step-node">
                <div className="node-icon-circle">
                  <span>{step.icon}</span>
                </div>
                <strong className="node-name">{step.name}</strong>
                <span className="node-desc">{step.desc}</span>
                <span className="node-badge" style={{ color: step.completed >= 90 ? "#16a34a" : "#d97706" }}>
                  {step.completed}%
                </span>
              </div>
              {idx < lifecycleFlow.length - 1 && (
                <div className="flow-connector-arrow">
                  <span>➔</span>
                </div>
              )}
            </React.Fragment>
          ))}
        </div>
      </div>
    </section>
  );
}
