import React, { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import api from "../../api/client";

export default function ProductDetailModal({
  product,
  isOpen = true,
  onClose,
  onOpenQR,
  onEdit,
}) {
  const navigate = useNavigate();
  const [copied, setCopied] = useState(false);
  const [blockchainVerify, setBlockchainVerify] = useState(null);
  const [verifying, setVerifying] = useState(false);
  const [resealing, setResealing] = useState(false);
  const [registering, setRegistering] = useState(false);
  const [reconciling, setReconciling] = useState(false);

  const handleRegisterOnChain = async () => {
    setRegistering(true);
    try {
      const code = product._id || product.id || product.batchCode;
      const res = await api.post(`/product/${encodeURIComponent(code)}/register-blockchain`);
      const updated = res.data?.data;
      if (updated?.blockchain) {
        product.blockchain = updated.blockchain;
      }
      const vRes = await api.get(`/product/verify-blockchain/${encodeURIComponent(code)}`);
      setBlockchainVerify(vRes.data?.verification || vRes.data?.data || null);
      alert(res.data?.message || "Đã thực hiện ghi nhận lên Blockchain.");
    } catch (err) {
      alert(err.response?.data?.message || "Lỗi khi ghi nhận lên Blockchain Sepolia.");
    } finally {
      setRegistering(false);
    }
  };

  const handleReconcile = async () => {
    setReconciling(true);
    try {
      const code = product._id || product.id || product.batchCode;
      const res = await api.post(`/product/${encodeURIComponent(code)}/reconcile-blockchain`);
      const updated = res.data?.data;
      if (updated?.blockchain) {
        product.blockchain = updated.blockchain;
      }
      const vRes = await api.get(`/product/verify-blockchain/${encodeURIComponent(code)}`);
      setBlockchainVerify(vRes.data?.verification || vRes.data?.data || null);
      alert(res.data?.message || "Đã đối soát giao dịch Blockchain.");
    } catch (err) {
      alert(err.response?.data?.message || "Lỗi khi đối soát giao dịch.");
    } finally {
      setReconciling(false);
    }
  };

  const handleReseal = async () => {
    const reason = window.prompt(
      "Nhập lý do điều chỉnh để ghi nhận vào Nhật ký Kiểm toán Blockchain (bắt buộc):",
      "Đồng bộ và xác nhận sản lượng thực tế tại thời điểm giao hàng"
    );
    if (!reason || !reason.trim()) return;

    setResealing(true);
    try {
      const code = product._id || product.id || product.batchCode;
      const res = await api.post(`/product/${encodeURIComponent(code)}/reseal`, {
        reason: reason.trim(),
      });
      alert(res.data?.message || "Đã cập nhật mã băm off-chain thành công!");
      const updatedProduct = res.data?.data;
      if (updatedProduct?.blockchain) {
        product.blockchain = updatedProduct.blockchain;
      }
      setBlockchainVerify({
        isValid: false,
        status: "not_registered",
        currentHash: updatedProduct?.blockchain?.dataHash || blockchainVerify?.currentHash,
        storedHash: updatedProduct?.blockchain?.dataHash || blockchainVerify?.currentHash,
      });
    } catch (err) {
      alert(err.response?.data?.message || "Lỗi khi cập nhật mã băm.");
    } finally {
      setResealing(false);
    }
  };

  useEffect(() => {
    if (!product || !isOpen) return;
    let isMounted = true;
    const verifyBlockchain = async () => {
      setVerifying(true);
      try {
        const code = product._id || product.id || product.batchCode;
        const res = await api.get(`/product/verify-blockchain/${encodeURIComponent(code)}`);
        if (isMounted) {
          setBlockchainVerify(res.data?.verification || res.data?.data || null);
        }
      } catch (err) {
        console.warn("Lỗi đối soát blockchain:", err);
      } finally {
        if (isMounted) setVerifying(false);
      }
    };
    verifyBlockchain();
    return () => {
      isMounted = false;
    };
  }, [product, isOpen]);

  if (!isOpen || !product) return null;

  const batchCode = product.batchCode || product._id;
  const qrImage =
    product.qrCode ||
    `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(
      batchCode
    )}`;

  const handleCopy = (text) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const getQualityBadge = (status) => {
    switch (status) {
      case "excellent":
        return { label: "⭐ Hảo hạng (Loại A)", className: "badge-purple" };
      case "good":
        return { label: "✓ Tốt (Loại 1)", className: "badge-green" };
      case "average":
        return { label: "Trung bình (Loại 2)", className: "badge-amber" };
      case "poor":
        return { label: "Hàng loại", className: "badge-rose" };
      default:
        return { label: "Đạt chuẩn", className: "badge-green" };
    }
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case "harvested":
        return { label: "🌾 Vừa thu hoạch", className: "badge-blue" };
      case "processing":
        return { label: "⏳ Đang xử lý / Sơ chế", className: "badge-amber" };
      case "packaged":
        return { label: "📦 Đã đóng gói chuẩn", className: "badge-green" };
      case "in_storage":
        return { label: "🏬 Lưu kho bảo quản lạnh", className: "badge-blue" };
      case "handed_over":
        return { label: "🤝 Đã bàn giao vận chuyển", className: "badge-purple" };
      case "shipped":
        return { label: "🚚 Đang vận chuyển phân phối", className: "badge-blue" };
      case "delivered":
        return { label: "✅ Đã giao đến điểm bán", className: "badge-green" };
      default:
        return { label: "Đang lưu kho", className: "badge-blue" };
    }
  };

  const qualityInfo = getQualityBadge(product.qualityStatus);
  const statusInfo = getStatusBadge(product.status);
  const availableStock = product.availableQuantity !== undefined
    ? Number(product.availableQuantity)
    : Math.max(0, Number(product.totalQuantity || 0) - Number(product.soldQuantity || 0) - Number(product.lossQuantity || 0));

  return (
    <div className="prod-modal-overlay" onClick={onClose}>
      <div
        className="prod-detail-modal-card"
        onClick={(e) => e.stopPropagation()}
      >
        {/* MODAL HEADER */}
        <div className="prod-detail-header">
          <div className="prod-detail-header-info">
            <span className="prod-detail-eyebrow">
              🌿 CHI TIẾT LÔ NÔNG SẢN THU HOẠCH
            </span>
            <h2 className="prod-detail-title">{product.name}</h2>
            <div className="prod-detail-header-badges">
              <span className="prod-badge-code">🏷️ {batchCode}</span>
              <span className={`prod-pill-status ${qualityInfo.className}`}>
                {qualityInfo.label}
              </span>
              <span className={`prod-pill-status ${statusInfo.className}`}>
                {statusInfo.label}
              </span>
            </div>
          </div>
          <button
            type="button"
            className="prod-detail-close-btn"
            onClick={onClose}
            title="Đóng cửa sổ"
          >
            ✕
          </button>
        </div>

        {/* MODAL BODY */}
        <div className="prod-detail-body">
          {/* LEFT COLUMN: HERO VISUAL & QR ACTION CARD */}
          <div className="prod-detail-col-visual">
            <div className="prod-detail-image-box">
              {product.image ? (
                <img
                  src={product.image}
                  alt={product.name}
                  className="prod-detail-img"
                />
              ) : (
                <div className="prod-detail-placeholder-img">
                  <span>🌿</span>
                  <strong>Nông sản VietGAP Chất lượng cao</strong>
                </div>
              )}
            </div>

            {/* INTEGRATED QR PASSPORT CARD */}
            <div className="prod-detail-qr-card">
              <div className="prod-detail-qr-header">
                <span className="qr-card-title">📱 TEM TRUY XUẤT QR</span>
                <span className="qr-badge-mini">Chuẩn VietGAP</span>
              </div>
              <div className="prod-detail-qr-preview-wrap">
                <img
                  src={qrImage}
                  alt="QR Code Lô sản phẩm"
                  className="prod-detail-qr-preview-img"
                />
              </div>
              <div className="prod-detail-qr-code-row">
                <code>{batchCode}</code>
                <button
                  type="button"
                  className="btn-tiny-copy"
                  onClick={() => handleCopy(batchCode)}
                >
                  {copied ? "✓ Đã chép" : "📋 Chép mã"}
                </button>
              </div>
              <div className="prod-detail-qr-actions">
                <button
                  type="button"
                  className="btn-qr-action-primary"
                  onClick={() => {
                    if (onOpenQR) onOpenQR(product);
                  }}
                >
                  🖨️ Mở Tem In Nhãn Khổ Chuẩn
                </button>
                <Link
                  to={`/trace/${encodeURIComponent(batchCode)}`}
                  className="btn-qr-action-secondary"
                  onClick={onClose}
                >
                  🔍 Truy xuất phả hệ đầy đủ
                </Link>
              </div>
            </div>

            {/* BLOCKCHAIN AUDIT BADGE */}
            {product.blockchain?.dataHash && (
              <div
                className="prod-detail-blockchain-box"
                style={{
                  border: blockchainVerify && !blockchainVerify.isValid ? "2px solid #ef4444" : undefined,
                  backgroundColor: blockchainVerify && !blockchainVerify.isValid ? "#fef2f2" : undefined
                }}
              >
                <div className="bc-header">
                  <span>🛡️ CHỨNG THỰC BLOCKCHAIN BẤT BIẾN</span>
                  {verifying ? (
                    <span className="bc-verified" style={{ background: "#f59e0b" }}>Đang kiểm tra...</span>
                  ) : blockchainVerify?.isValid || blockchainVerify?.status === "valid" ? (
                    <span className="bc-verified" style={{ background: "#10b981", color: "#fff" }}>✅ ON-CHAIN (Nguyên bản)</span>
                  ) : blockchainVerify?.status === "invalid" ? (
                    <span className="bc-tampered" style={{ background: "#ef4444", color: "#fff", padding: "3px 8px", borderRadius: "4px", fontWeight: "bold" }}>🚨 BỊ SAI LỆCH (TAMPERED)</span>
                  ) : blockchainVerify?.status === "not_registered" ? (
                    <span className="bc-verified" style={{ background: "#f59e0b", color: "#fff" }}>⏳ CHƯA GHI ON-CHAIN</span>
                  ) : (
                    <span className="bc-verified" style={{ background: "#64748b", color: "#fff" }}>⚠️ CHƯA THỂ XÁC MINH RPC</span>
                  )}
                </div>

                {blockchainVerify?.status === "invalid" && (
                  <div style={{
                    marginTop: "8px",
                    padding: "8px 10px",
                    background: "#fee2e2",
                    borderRadius: "6px",
                    color: "#991b1b",
                    fontSize: "12px",
                    lineHeight: "1.4",
                    border: "1px dashed #ef4444"
                  }}>
                    <div>
                      ⚠️ <strong>CẢNH BÁO TOÀN VẸN:</strong> Dữ liệu lô hàng đã bị chỉnh sửa sau khi niêm phong! Mã băm hiện thời không trùng khớp với Sổ cái Blockchain gốc.
                    </div>
                    {product.blockchain?.txStatus !== "CONFIRMED" && (
                      <button
                        type="button"
                        style={{
                          marginTop: "8px",
                          padding: "6px 12px",
                          background: "#059669",
                          color: "#fff",
                          border: "none",
                          borderRadius: "5px",
                          cursor: resealing ? "not-allowed" : "pointer",
                          fontWeight: "600",
                          fontSize: "12px",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "6px"
                        }}
                        disabled={resealing}
                        onClick={handleReseal}
                      >
                        {resealing ? "⏳ Đang cập nhật..." : "🔄 Cập nhật Hash off-chain"}
                      </button>
                    )}
                  </div>
                )}

                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "8px" }}>
                  {product.blockchain?.txStatus !== "CONFIRMED" && (
                    <button
                      type="button"
                      disabled={registering}
                      onClick={handleRegisterOnChain}
                      style={{
                        padding: "6px 12px",
                        background: "#0284c7",
                        color: "#fff",
                        border: "none",
                        borderRadius: "6px",
                        cursor: registering ? "not-allowed" : "pointer",
                        fontWeight: "600",
                        fontSize: "12px",
                      }}
                    >
                      {registering ? "⏳ Đang gửi Sepolia..." : "⛓️ Ghi nhận lên Sepolia (registerBatch)"}
                    </button>
                  )}
                  {product.blockchain?.txHash && product.blockchain?.txStatus !== "CONFIRMED" && (
                    <button
                      type="button"
                      disabled={reconciling}
                      onClick={handleReconcile}
                      style={{
                        padding: "6px 12px",
                        background: "#d97706",
                        color: "#fff",
                        border: "none",
                        borderRadius: "6px",
                        cursor: reconciling ? "not-allowed" : "pointer",
                        fontWeight: "600",
                        fontSize: "12px",
                      }}
                    >
                      {reconciling ? "⏳ Đang đối soát..." : "🔍 Đối soát Receipt"}
                    </button>
                  )}
                </div>

                <div className="bc-hash-row" style={{ marginTop: "6px" }}>
                  <span className="bc-label">Trạng thái TX:</span>
                  <strong>{product.blockchain?.txStatus || "UNCOMMITTED"}</strong>
                  {product.blockchain?.blockNumber ? ` • Block #${product.blockchain.blockNumber}` : ""}
                </div>
                {product.blockchain?.txHash && (
                  <div className="bc-hash-row" style={{ marginTop: "4px" }}>
                    <span className="bc-label">TxHash:</span>
                    <code title={product.blockchain.txHash}>{product.blockchain.txHash}</code>
                  </div>
                )}
                <div className="bc-hash-row" style={{ marginTop: "6px" }}>
                  <span className="bc-label">Data Hash (Gốc):</span>
                  <code title={product.blockchain.dataHash}>
                    {product.blockchain.dataHash}
                  </code>
                </div>
                {blockchainVerify?.status === "invalid" && (
                  <div className="bc-hash-row" style={{ marginTop: "4px" }}>
                    <span className="bc-label" style={{ color: "#ef4444" }}>Hash tính lại:</span>
                    <code style={{ color: "#b91c1c", borderColor: "#fca5a5" }} title={blockchainVerify.currentHash}>
                      {blockchainVerify.currentHash}
                    </code>
                  </div>
                )}
                <div className="bc-network">
                  Mạng lưới: {product.blockchain.network || "Sepolia Testnet"}
                </div>
              </div>
            )}
          </div>

          {/* RIGHT COLUMN: DETAILED SPECIFICATIONS & JOURNEY */}
          <div className="prod-detail-col-info">
            {/* 1. SẢN LƯỢNG & ĐỊNH LƯỢNG */}
            <div className="prod-info-section">
              <h4 className="prod-section-heading">
                <span>⚖️</span> Sản lượng, Tồn kho & Giá niêm yết
              </h4>
              <div className="prod-spec-grid">
                <div className="prod-spec-item">
                  <span className="spec-label">Tổng nhập đóng gói</span>
                  <strong className="spec-value text-emerald">
                    {Number(product.totalQuantity || 0).toLocaleString("vi-VN")}{" "}
                    {product.unit || "thùng"}
                  </strong>
                </div>

                <div className="prod-spec-item">
                  <span className="spec-label">Tồn kho khả dụng</span>
                  <strong className="spec-value text-blue" style={{ fontSize: "16px", color: "#0284c7" }}>
                    {availableStock.toLocaleString("vi-VN")} {product.unit || "thùng"}
                  </strong>
                </div>

                <div className="prod-spec-item">
                  <span className="spec-label">Đã xuất bán</span>
                  <strong className="spec-value text-purple">
                    {Number(product.soldQuantity || 0).toLocaleString("vi-VN")}{" "}
                    {product.unit || "thùng"}
                  </strong>
                </div>

                <div className="prod-spec-item">
                  <span className="spec-label">Hao hụt / Tiêu hủy</span>
                  <strong className="spec-value text-rose">
                    {Number(product.lossQuantity || 0).toLocaleString("vi-VN")}{" "}
                    {product.unit || "thùng"}
                  </strong>
                </div>

                <div className="prod-spec-item">
                  <span className="spec-label">Giá niêm yết</span>
                  <strong className="spec-value" style={{ color: "#059669" }}>
                    {product.price !== undefined ? `${Number(product.price).toLocaleString("vi-VN")} đ` : "25.000 đ"}
                  </strong>
                </div>

                <div className="prod-spec-item">
                  <span className="spec-label">Ngày đóng gói</span>
                  <strong className="spec-value">
                    {product.packagingDate
                      ? new Date(product.packagingDate).toLocaleDateString("vi-VN")
                      : product.harvestDate
                      ? new Date(product.harvestDate).toLocaleDateString("vi-VN")
                      : "Chưa cập nhật"}
                  </strong>
                </div>

                <div className="prod-spec-item">
                  <span className="spec-label">Hạn sử dụng</span>
                  <strong className="spec-value" style={{ color: "#d97706" }}>
                    {product.expiryDate
                      ? new Date(product.expiryDate).toLocaleDateString("vi-VN")
                      : "Chưa thiết lập"}
                  </strong>
                </div>

                <div className="prod-spec-item">
                  <span className="spec-label">Mã SKU / Mã lô</span>
                  <strong className="spec-value" style={{ fontFamily: "monospace" }}>
                    {product.sku || product.batchCode || "--"}
                  </strong>
                </div>

                {product.trackingCode && (
                  <div className="prod-spec-item" style={{ gridColumn: "1 / -1", background: "#f0fdf4", border: "1px solid #86efac", borderRadius: "6px", padding: "6px 10px" }}>
                    <span className="spec-label" style={{ color: "#166534" }}>🚚 Mã vận đơn theo dõi:</span>
                    <strong className="spec-value" style={{ fontFamily: "monospace", color: "#15803d", fontSize: "14px" }}>
                      {product.trackingCode}
                    </strong>
                  </div>
                )}

                {product.handedOverTo && (
                  <div className="prod-spec-item" style={{ gridColumn: "1 / -1", background: "#faf5ff", border: "1px solid #d8b4fe", borderRadius: "6px", padding: "6px 10px" }}>
                    <span className="spec-label" style={{ color: "#6b21a8" }}>🤝 Bàn giao vận chuyển:</span>
                    <strong className="spec-value" style={{ color: "#7e22ce" }}>
                      Bởi {product.handedOverBy || "Nhân viên kho"} → Chuyển giao: {product.handedOverTo}
                      {product.handedOverAt ? ` (${new Date(product.handedOverAt).toLocaleString("vi-VN")})` : ""}
                    </strong>
                  </div>
                )}
              </div>
            </div>

            {/* 2. NGUỒN GỐC & KHÔNG GIAN CANH TÁC */}
            <div className="prod-info-section">
              <h4 className="prod-section-heading">
                <span>🌾</span> Nguồn gốc, Mùa vụ & Khu vực canh tác
              </h4>
              <div className="prod-spec-grid">
                <div className="prod-spec-item">
                  <span className="spec-label">Vụ trồng liên kết</span>
                  <strong className="spec-value">
                    {product.cropCycle
                      ? `${product.cropCycle.cycleCode ? `[${product.cropCycle.cycleCode}] ` : ""}${product.cropCycle.name || "Vụ chuẩn"}`
                      : "Thu hoạch bổ sung / Tự do"}
                  </strong>
                </div>

                <div className="prod-spec-item">
                  <span className="spec-label">Cây trồng & Giống</span>
                  <strong className="spec-value">
                    {product.crops?.name || product.cropCycle?.crop || "Nông sản VietGAP"}
                  </strong>
                </div>

                <div className="prod-spec-item">
                  <span className="spec-label">Nguồn gốc hạt giống</span>
                  <strong className="spec-value">
                    {product.seedOrigin || "Nhập khẩu chuẩn F1"}
                  </strong>
                </div>

                <div className="prod-spec-item">
                  <span className="spec-label">Khu vực nhà kính</span>
                  <strong className="spec-value">
                    {product.greenhouse?.name || "Nhà kính công nghệ cao"}
                  </strong>
                </div>

                <div className="prod-spec-item">
                  <span className="spec-label">Luống canh tác</span>
                  <strong className="spec-value">
                    {product.beds?.length > 0
                      ? product.beds.map((b) => b.name).join(", ")
                      : product.bed?.name || "Toàn bộ luống"}
                  </strong>
                </div>

                <div className="prod-spec-item">
                  <span className="spec-label">Tiêu chuẩn canh tác</span>
                  <strong className="spec-value text-emerald">
                    VietGAP / Chuỗi an toàn thực phẩm
                  </strong>
                </div>
              </div>
            </div>

            {/* 3. GHI CHÚ BẢO QUẢN & SƠ CHẾ */}
            <div className="prod-info-section">
              <h4 className="prod-section-heading">
                <span>📝</span> Ghi chú kiểm định & Bảo quản
              </h4>
              <div className="prod-notes-card">
                <p>
                  {product.notes ||
                    "Lô nông sản đạt tiêu chuẩn độ ẩm, không tồn dư thuốc bảo vệ thực vật, đã qua sơ chế phân loại đóng gói theo quy chuẩn bảo quản mát 8 - 12°C."}
                </p>
              </div>
            </div>

            {/* 4. LỊCH SỬ TRẠNG THÁI / STATUS TIMELINE */}
            {product.statusHistory && product.statusHistory.length > 0 && (
              <div className="prod-info-section">
                <h4 className="prod-section-heading">
                  <span>⏱️</span> Lịch sử luân chuyển & Giám sát trạng thái
                </h4>
                <div className="prod-timeline">
                  {product.statusHistory.map((h, idx) => {
                    const timeVal = h.changedAt || h.updatedAt;
                    const userVal = h.changedByName || h.updatedBy;
                    const noteVal = h.note || h.notes;
                    return (
                      <div key={idx} className="timeline-node">
                        <div className="node-marker" />
                        <div className="node-content">
                          <div className="node-top">
                            <span className="node-status-title">
                              {getStatusBadge(h.status).label}
                            </span>
                            <span className="node-time">
                              {timeVal
                                ? new Date(timeVal).toLocaleString("vi-VN")
                                : ""}
                            </span>
                          </div>
                          {userVal && (
                            <div className="node-user">
                              Người thực hiện: <strong>{userVal}</strong>{" "}
                              {h.changedByRole ? `(${h.changedByRole})` : ""}
                            </div>
                          )}
                          {noteVal && <p className="node-note">{noteVal}</p>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* MODAL FOOTER */}
        <div className="prod-detail-footer">
          <div className="footer-left-actions">
            <Link
              to={`/trace/${encodeURIComponent(batchCode)}`}
              className="btn-footer-trace"
              onClick={onClose}
            >
              🔍 Đi đến trang Truy Xuất Nguồn Gốc
            </Link>
          </div>

          <div className="footer-right-actions">
            {onEdit && (
              <button
                type="button"
                className="btn-footer-edit"
                style={
                  product.status === "delivered" || product.status === "shipped"
                    ? { background: "#64748b", cursor: "not-allowed", opacity: 0.85 }
                    : {}
                }
                title={
                  product.status === "delivered"
                    ? "Lô hàng đã giao đến điểm bán: Không được phép sửa đổi sản lượng để bảo vệ Blockchain!"
                    : product.status === "shipped"
                    ? "Lô hàng đã xuất kho: Không được phép sửa đổi sản lượng!"
                    : "Sửa thông tin lô"
                }
                onClick={() => {
                  if (product.status === "delivered" || product.status === "shipped") {
                    alert(
                      "🔒 CẢNH BÁO BẢO CHỨNG BLOCKCHAIN:\n\nLô nông sản này " +
                        (product.status === "delivered"
                          ? "ĐÃ GIAO ĐẾN ĐIỂM BÁN"
                          : "ĐÃ XUẤT KHO PHÂN PHỐI") +
                        ".\n\nTheo tiêu chuẩn VietGAP và cơ chế sổ cái bất biến, sản lượng thu hoạch và ngày hái đã được niêm phong, không thể tùy ý thay đổi!"
                    );
                    return;
                  }
                  onEdit(product);
                }}
              >
                {product.status === "delivered" || product.status === "shipped"
                  ? "🔒 Đã niêm phong"
                  : "✏️ Sửa thông tin lô"}
              </button>
            )}
            <button
              type="button"
              className="btn-footer-qr"
              onClick={() => {
                if (onOpenQR) onOpenQR(product);
              }}
            >
              📱 Mở Tem In QR
            </button>
            <button type="button" className="btn-footer-close" onClick={onClose}>
              Đóng
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
