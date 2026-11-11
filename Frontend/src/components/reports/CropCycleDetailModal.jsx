import React from "react";

export default function CropCycleDetailModal({ cycle, onClose }) {
  if (!cycle) return null;

  return (
    <div className="report-modal-overlay" onClick={onClose}>
      <div className="report-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="report-modal-header">
          <div className="modal-title-group">
            <span className="modal-icon">🌱</span>
            <div>
              <h3>{cycle.name}</h3>
              <p className="modal-subtitle">Chi tiết vụ trồng & Kế hoạch canh tác</p>
            </div>
          </div>
          <button type="button" className="btn-modal-close" onClick={onClose}>✕</button>
        </div>

        <div className="report-modal-body">
          <div className="detail-meta-grid">
            <div className="detail-item">
              <span className="item-label">Cây trồng / Giống</span>
              <strong className="item-value">{cycle.crop} ({cycle.cropVariety || "Chuẩn giống"})</strong>
            </div>
            <div className="detail-item">
              <span className="item-label">Vị trí canh tác</span>
              <strong className="item-value">{cycle.greenhouseName} • {cycle.cageName} • {cycle.bedName}</strong>
            </div>
            <div className="detail-item">
              <span className="item-label">Thời gian triển khai</span>
              <strong className="item-value">{cycle.startDate} → {cycle.expectedHarvestDate}</strong>
            </div>
            <div className="detail-item">
              <span className="item-label">Trạng thái & Giai đoạn</span>
              <span className={`status-pill status-${cycle.status?.toLowerCase()}`}>
                {cycle.statusLabel} ({cycle.stage})
              </span>
            </div>
            <div className="detail-item">
              <span className="item-label">Quy mô gieo trồng</span>
              <strong className="item-value">{cycle.plantedQuantity?.toLocaleString("vi-VN")} {cycle.unit}</strong>
            </div>
            <div className="detail-item">
              <span className="item-label">Sản lượng mục tiêu / Thực tế</span>
              <strong className="item-value">
                {cycle.targetYield?.toLocaleString("vi-VN")} kg / {cycle.actualYield?.toLocaleString("vi-VN")} kg
              </strong>
            </div>
          </div>

          {cycle.notes && (
            <div className="detail-notes-box">
              <span className="notes-label">📝 Ghi chú kỹ thuật canh tác:</span>
              <p>{cycle.notes}</p>
            </div>
          )}
        </div>

        <div className="report-modal-footer">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Đóng cửa sổ
          </button>
        </div>
      </div>
    </div>
  );
}
