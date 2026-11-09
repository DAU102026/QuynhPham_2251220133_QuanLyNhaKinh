import React, { useState, useEffect } from "react";
import "./PestDetailModal.css";

export default function PestDetailModal({
  isOpen,
  pest,
  onClose,
  onResolve,
  onDelete,
  isStaffOrHigher = true,
}) {
  const [showLightbox, setShowLightbox] = useState(false);

  // Đóng modal khi bấm phím Escape
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        if (showLightbox) {
          setShowLightbox(false);
        } else if (isOpen) {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, showLightbox, onClose]);

  if (!isOpen || !pest) return null;

  const isResolved =
    pest.status === "resolved" ||
    (pest.treatment && pest.treatment.result === "resolved");

  const severityClass = pest.severity || "low";
  const severityLabel =
    pest.severity === "critical"
      ? "🔴 Nguy cấp"
      : pest.severity === "high"
      ? "🟠 Mức Cao"
      : pest.severity === "medium"
      ? "🟡 Trung bình"
      : "🟢 Mức Thấp";

  const detectedDateStr = pest.detectedDate
    ? new Date(pest.detectedDate).toLocaleString("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      })
    : "Chưa ghi nhận";

  // Mở chatbot trợ lý với ngữ cảnh ca bệnh này
  const handleAskAi = () => {
    const bedName = pest.bed?.name || "Khu vực vườn chung";
    const prompt = `Tôi cần tư vấn thêm phác đồ điều trị VietGAP chi tiết cho dịch hại "${pest.pestType}" tại ${bedName}. Triệu chứng thực tế: "${pest.symptoms || "quan sát trên lá"}". Cần can thiệp vi khí hậu và chế phẩm sinh học gì ngay?`;
    window.dispatchEvent(
      new CustomEvent("open-copilot-chat", {
        detail: { prompt },
      })
    );
    onClose();
  };

  return (
    <>
      <div className="pest-modal-overlay" onClick={onClose}>
        <div
          className="pest-modal-container"
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-modal="true"
        >
          {/* Header */}
          <div className="pest-modal-header">
            <div className="pest-header-left">
              <div className="pest-header-badges">
                <span className={`severity-pill ${severityClass}`}>
                  {severityLabel}
                </span>
                <span
                  className={`status-pill-pest ${
                    isResolved ? "resolved" : "monitoring"
                  }`}
                >
                  {isResolved ? "✓ Đã khống chế thành công" : "⚠️ Đang theo dõi dịch tễ"}
                </span>
              </div>
              <h2 className="pest-modal-title">{pest.pestType}</h2>
              <div className="pest-modal-subtitle">
                <span>📍 {pest.bed?.name || "Khu vực vườn chung"}</span>
                {pest.cropCycle && (
                  <span>
                    {" "}• 🥬 Vụ: {pest.cropCycle.name || pest.cropCycle.cycleCode}
                  </span>
                )}
              </div>
            </div>

            <button
              type="button"
              className="pest-modal-close-btn"
              onClick={onClose}
              title="Đóng cửa sổ (Esc)"
            >
              ✕
            </button>
          </div>

          {/* Body: 2 Columns */}
          <div className="pest-modal-body">
            {/* Cột Trái: Ảnh & Metadata Thực Địa */}
            <div className="pest-modal-left-col">
              <div className="pest-modal-image-box">
                {pest.image ? (
                  <div
                    className="pest-image-clickable"
                    onClick={() => setShowLightbox(true)}
                    title="Bấm để phóng to xem chi tiết ảnh"
                  >
                    <img
                      src={pest.image}
                      alt={pest.pestType}
                      className="pest-modal-img"
                    />
                    <div className="pest-image-zoom-overlay">
                      <span>🔍 Nhấp để phóng to toàn màn hình</span>
                    </div>
                  </div>
                ) : (
                  <div className="pest-modal-no-img">
                    <span className="no-img-icon">🐛</span>
                    <span>Chưa có ảnh chụp thực địa</span>
                  </div>
                )}
                <div className="pest-image-badge">
                  <span>🎯 Nhận diện thị giác AI & Hồ sơ dịch tễ</span>
                </div>
              </div>

              {/* Thông tin ngữ cảnh thực địa */}
              <div className="pest-meta-card">
                <h4 className="meta-card-heading">📋 Thông Tin Thực Địa</h4>
                <div className="pest-meta-grid">
                  <div className="meta-item">
                    <span className="meta-label">📅 Ngày phát hiện:</span>
                    <strong className="meta-value">{detectedDateStr}</strong>
                  </div>
                  <div className="meta-item">
                    <span className="meta-label">📍 Vị trí luống:</span>
                    <strong className="meta-value">
                      {pest.bed?.name || "Khu vực vườn chung"}
                    </strong>
                  </div>
                  {pest.bed?.greenhouse && (
                    <div className="meta-item">
                      <span className="meta-label">🏛️ Nhà kính:</span>
                      <strong className="meta-value">
                        {pest.bed.greenhouse.name || "Nhà kính công nghệ cao"}
                      </strong>
                    </div>
                  )}
                  {pest.cropCycle && (
                    <div className="meta-item">
                      <span className="meta-label">🥬 Vụ mùa canh tác:</span>
                      <strong className="meta-value">
                        {pest.cropCycle.name || pest.cropCycle.cycleCode}
                      </strong>
                    </div>
                  )}
                  <div className="meta-item">
                    <span className="meta-label">👤 Kỹ thuật viên:</span>
                    <strong className="meta-value">
                      {pest.treatment?.operator || "Kỹ thuật viên trang trại"}
                    </strong>
                  </div>
                  <div className="meta-item">
                    <span className="meta-label">🔬 Trạng thái xử lý:</span>
                    <strong
                      className={`meta-value ${
                        isResolved ? "text-success" : "text-warning"
                      }`}
                    >
                      {isResolved ? "Đã an toàn" : "Đang giám sát tích cực"}
                    </strong>
                  </div>
                </div>
              </div>
            </div>

            {/* Cột Phải: Triệu Chứng & Phác Đồ Xử Lý VietGAP */}
            <div className="pest-modal-right-col">
              {/* Box Triệu Chứng */}
              <div className="pest-section-card symptoms-card">
                <div className="section-card-header">
                  <span className="section-icon">🔬</span>
                  <h3>Triệu Chứng Lâm Sàng Quan Sát Được</h3>
                </div>
                <div className="symptoms-content">
                  <p className="symptoms-text">
                    {pest.symptoms || "Chưa có mô tả chi tiết triệu chứng cho ca bệnh này."}
                  </p>
                </div>
              </div>

              {/* Box Phác Đồ Xử Lý IPM */}
              <div className="pest-section-card treatment-card">
                <div className="section-card-header">
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <span className="section-icon">🛡️</span>
                    <h3>Phác Đồ Xử Lý Dịch Hại Theo Chuẩn VietGAP</h3>
                  </div>
                  <span className="method-tag-large">
                    {pest.treatment?.method === "biological"
                      ? "🌿 Sinh học VietGAP"
                      : pest.treatment?.method === "physical"
                      ? "🪤 Bẫy cơ học"
                      : pest.treatment?.method === "cultural"
                      ? "🌾 Biện pháp canh tác"
                      : "🧪 Hóa học an toàn"}
                  </span>
                </div>

                <div className="treatment-content">
                  {/* Biện pháp chính */}
                  <div className="treatment-main-box">
                    <strong>HƯỚNG DẪN ĐIỀU TRỊ CHÍNH:</strong>
                    <p>
                      {pest.treatment?.measure ||
                        "Thực hiện cách ly luống đất, tỉa sạch lá bệnh đem tiêu hủy và phun chế phẩm sinh học đối kháng (Trichoderma / Bacillus subtilis)."}
                    </p>
                  </div>

                  {/* 3 Trụ cột xử lý chuẩn VietGAP */}
                  <div className="vietgap-steps-grid">
                    <div className="vietgap-step-item">
                      <div className="step-badge">1. Hiện trường</div>
                      <h4>Vệ sinh & Cách ly</h4>
                      <p>
                        Cắt tỉa ngay các lá bệnh nặng đem tiêu hủy xa khu canh tác (không để tồn dư). Hạn chế di chuyển giữa các luống.
                      </p>
                    </div>

                    <div className="vietgap-step-item">
                      <div className="step-badge">2. Vi khí hậu</div>
                      <h4>Điều chỉnh nhà kính</h4>
                      <p>
                        Tăng quạt thông gió, mở mái che để hạ độ ẩm không khí xuống an toàn (&lt; 75-80%). Tạm dừng tưới phun sương.
                      </p>
                    </div>

                    <div className="vietgap-step-item">
                      <div className="step-badge">3. Sinh học</div>
                      <h4>Chế phẩm đối kháng</h4>
                      <p>
                        Ưu tiên phun vi sinh đối kháng (Trichoderma, Bacillus subtilis) hoặc dầu Neem, Baking soda để ức chế mầm bệnh.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Footer Actions */}
          <div className="pest-modal-footer">
            <div className="footer-left">
              {isStaffOrHigher && (
                <button
                  type="button"
                  className="btn-modal-delete"
                  onClick={() => {
                    onDelete(pest);
                    onClose();
                  }}
                  title="Xóa bản ghi ca bệnh này"
                >
                  🗑️ Xóa bản ghi
                </button>
              )}
            </div>

            <div className="footer-right">
              <button
                type="button"
                className="btn-modal-ask-ai"
                onClick={handleAskAi}
                title="Mở chatbot trợ lý để hỏi chuyên sâu về ca bệnh này"
              >
                💬 Tham vấn Trợ lý AI
              </button>

              {isStaffOrHigher && (
                <button
                  type="button"
                  className={`btn-modal-status ${
                    isResolved ? "btn-undo-resolve" : "btn-resolve"
                  }`}
                  onClick={() => {
                    onResolve(pest._id, isResolved ? "monitoring" : "resolved");
                  }}
                >
                  {isResolved ? "🔄 Đưa về theo dõi lại" : "✓ Đánh dấu đã khống chế"}
                </button>
              )}

              <button
                type="button"
                className="btn-modal-close"
                onClick={onClose}
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Lightbox Phóng To Ảnh */}
      {showLightbox && pest.image && (
        <div
          className="pest-lightbox-overlay"
          onClick={() => setShowLightbox(false)}
        >
          <div
            className="pest-lightbox-container"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="lightbox-close-btn"
              onClick={() => setShowLightbox(false)}
            >
              ✕
            </button>
            <img
              src={pest.image}
              alt={pest.pestType}
              className="lightbox-img"
            />
            <div className="lightbox-caption">
              <strong>{pest.pestType}</strong> — {pest.bed?.name || "Khu vực vườn chung"} ({detectedDateStr})
            </div>
          </div>
        </div>
      )}
    </>
  );
}
