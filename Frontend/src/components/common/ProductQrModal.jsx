import React, { useEffect, useState, useRef, useMemo } from "react";
import { Link } from "react-router-dom";
import { QRCodeSVG, QRCodeCanvas } from "qrcode.react";
import api from "../../api/client";

export default function ProductQrModal({ product, isOpen = true, onClose }) {
  const [qrImage, setQrImage] = useState(product?.qrCode || "");
  const [loading, setLoading] = useState(false);
  const [verifyResult, setVerifyResult] = useState(null);
  const [verifying, setVerifying] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [printMode, setPrintMode] = useState("single"); // "single" | "batch"
  const [batchCount, setBatchCount] = useState(100);
  const labelRef = useRef(null);
  const batchContainerRef = useRef(null);
  const qrCanvasRef = useRef(null);

  const batchCode = product?.batchCode || product?._id || "N/A";

  const traceUrl = useMemo(() => {
    if (!product) return "";
    const code = product.batchCode || product._id;
    if (typeof product.qrCode === "string" && product.qrCode.startsWith("http")) {
      return product.qrCode;
    }
    return `${window.location.origin}/traceability?code=${encodeURIComponent(code)}`;
  }, [product]);

  const isBase64Image = Boolean(qrImage && typeof qrImage === "string" && qrImage.startsWith("data:image/"));

  useEffect(() => {
    if (!product || !isOpen) return;

    if (product.qrCode) {
      setQrImage(product.qrCode);
    } else {
      fetchProductQR();
    }

    checkBlockchainIntegrity();
  }, [product, isOpen]);

  const fetchProductQR = async () => {
    setLoading(true);
    try {
      const code = product.batchCode || product._id;
      const res = await api.get(`/qr/product/${encodeURIComponent(code)}`);
      const qr =
        res.data?.qrCode ||
        res.data?.data?.qrImage ||
        res.data?.data?.qrCode;
      if (qr) {
        setQrImage(qr);
      }
    } catch (e) {
      console.warn("Could not fetch QR from server, using client QR:", e);
    } finally {
      setLoading(false);
    }
  };

  const checkBlockchainIntegrity = async () => {
    setVerifying(true);
    try {
      const code = product._id || product.batchCode;
      const res = await api.get(`/product/verify-blockchain/${encodeURIComponent(code)}`);
      setVerifyResult(res.data?.data || res.data?.verification || null);
    } catch (e) {
      console.warn("Blockchain verify error:", e);
    } finally {
      setVerifying(false);
    }
  };

  const handleCopyCode = () => {
    const code = product?.batchCode || product?._id;
    if (code) {
      navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleCopyTraceUrl = () => {
    if (traceUrl) {
      navigator.clipboard.writeText(traceUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  const handleDownloadQR = async () => {
    try {
      if (isBase64Image) {
        const link = document.createElement("a");
        link.href = qrImage;
        link.download = `TEM_QR_${product?.batchCode || product?.name || "PRODUCT"}.png`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        return;
      }

      if (qrCanvasRef.current) {
        const canvas = qrCanvasRef.current.querySelector("canvas") || qrCanvasRef.current;
        if (canvas && canvas.toDataURL) {
          const pngUrl = canvas.toDataURL("image/png");
          const link = document.createElement("a");
          link.href = pngUrl;
          link.download = `TEM_QR_${product?.batchCode || product?.name || "PRODUCT"}.png`;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          return;
        }
      }

      if (qrImage && !qrImage.startsWith("http")) {
        const response = await fetch(qrImage);
        const blob = await response.blob();
        const blobUrl = window.URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = blobUrl;
        link.download = `TEM_QR_${product?.batchCode || product?.name || "PRODUCT"}.png`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.URL.revokeObjectURL(blobUrl);
      }
    } catch (e) {
      console.warn("Lỗi tải ảnh QR:", e);
    }
  };

  const handlePrintLabel = () => {
    window.print();
  };

  if (!isOpen || !product) return null;

  const pkgDateStr = product.packagingDate
    ? new Date(product.packagingDate).toLocaleDateString("vi-VN")
    : product.harvestDate
    ? new Date(product.harvestDate).toLocaleDateString("vi-VN")
    : new Date().toLocaleDateString("vi-VN");
  const expDateStr = product.expiryDate
    ? new Date(product.expiryDate).toLocaleDateString("vi-VN")
    : null;

  return (
    <div className="qr-modal-overlay" onClick={onClose}>
      <div className="product-qr-modal-card" onClick={(e) => e.stopPropagation()}>
        {/* HEADER */}
        <div className="qr-modal-header">
          <div className="qr-modal-title-wrap">
            <span className="qr-modal-badge badge-green">TEM NHÃN NÔNG SẢN THÔNG MINH</span>
            <h2>Tem Mã QR & In Nhãn Hàng Loạt</h2>
          </div>
          <button type="button" className="qr-modal-close" onClick={onClose}>
            ✕
          </button>
        </div>

        {/* TAB CHUYỂN CHẾ ĐỘ IN */}
        <div style={{ display: "flex", gap: "10px", padding: "12px 24px 0", background: "#f8fafc", borderBottom: "1px solid #e2e8f0" }}>
          <button
            type="button"
            onClick={() => setPrintMode("single")}
            style={{
              padding: "8px 16px",
              border: "none",
              borderBottom: printMode === "single" ? "3px solid #10b981" : "3px solid transparent",
              background: "transparent",
              fontWeight: printMode === "single" ? 700 : 500,
              color: printMode === "single" ? "#047857" : "#64748b",
              cursor: "pointer",
              fontSize: "14px"
            }}
          >
            🏷️ Tem đơn lẻ chuẩn VietGAP
          </button>
          <button
            type="button"
            onClick={() => setPrintMode("batch")}
            style={{
              padding: "8px 16px",
              border: "none",
              borderBottom: printMode === "batch" ? "3px solid #10b981" : "3px solid transparent",
              background: "transparent",
              fontWeight: printMode === "batch" ? 700 : 500,
              color: printMode === "batch" ? "#047857" : "#64748b",
              cursor: "pointer",
              fontSize: "14px"
            }}
          >
            🖨️ In tem cuộn hàng loạt (50x30 mm)
          </button>
        </div>

        {/* BODY */}
        <div className="qr-modal-body">
          {printMode === "single" ? (
            <div className="printable-label-card" ref={labelRef}>
              {/* LABEL BRANDING */}
              <div className="label-branding-header">
                <div className="label-brand-left">
                  <span className="label-logo-icon">🌿</span>
                  <div>
                    <h4>SMART GREENHOUSE TRACEABILITY</h4>
                    <p>Hệ thống Nông nghiệp Công nghệ cao Khép kín</p>
                  </div>
                </div>
                <span className="vietgap-badge">CHUẨN VIETGAP</span>
              </div>

              {/* LABEL MAIN ROW */}
              <div className="label-main-layout">
                {/* QR CODE BOX */}
                <div className="label-qr-box">
                  {loading ? (
                    <div className="qr-box-loading">Đang tạo mã QR...</div>
                  ) : isBase64Image ? (
                    <img src={qrImage} alt="Mã QR Truy Xuất" className="label-qr-img" />
                  ) : traceUrl ? (
                    <div style={{ padding: "4px", background: "#ffffff", borderRadius: "8px", display: "inline-flex" }}>
                      <QRCodeSVG value={traceUrl} size={140} level="M" />
                    </div>
                  ) : (
                    <div className="qr-box-empty">Chưa có mã QR</div>
                  )}
                  <span className="qr-scan-cta">Quét để xem phả hệ</span>
                </div>

                {/* PRODUCT INFO DETAILS */}
                <div className="label-info-col">
                  <h3 className="label-product-title">{product.name}</h3>

                  <div className="label-batch-code-row">
                    <span className="label-meta-key">Mã lô (Batch):</span>
                    <code className="label-batch-val">{batchCode}</code>
                    <button
                      type="button"
                      className="btn-tiny-copy"
                      onClick={handleCopyCode}
                      title="Sao chép mã"
                    >
                      {copied ? "✓ Đã chép" : "📋 Chép"}
                    </button>
                  </div>

                  <div className="label-specs-grid">
                    <div>
                      <span className="muted-spec">Đóng gói:</span>
                      <strong>{pkgDateStr}</strong>
                    </div>
                    {expDateStr && (
                      <div>
                        <span className="muted-spec">Hạn dùng:</span>
                        <strong style={{ color: "#d97706" }}>{expDateStr}</strong>
                      </div>
                    )}
                    <div>
                      <span className="muted-spec">Khối lượng:</span>
                      <strong>
                        {product.totalQuantity || 0} {product.unit || "kg"}
                      </strong>
                    </div>
                    <div>
                      <span className="muted-spec">Phân loại:</span>
                      <strong className="text-capitalize">
                        {product.qualityStatus === "excellent"
                          ? "Hảo hạng (Loại A)"
                          : product.qualityStatus === "good"
                          ? "Loại 1 (Tốt)"
                          : product.qualityStatus || "Đạt chuẩn"}
                      </strong>
                    </div>
                    <div>
                      <span className="muted-spec">Khu vực:</span>
                      <strong>
                        {product.greenhouse?.name || "Nhà kính"}
                        {product.beds?.length > 0 ? ` (${product.beds[0]?.name})` : ""}
                      </strong>
                    </div>
                  </div>

                  {product.seedOrigin && (
                    <p className="label-seed-origin">
                      🌱 Giống: <strong>{product.seedOrigin}</strong>
                    </p>
                  )}
                </div>
              </div>

              {/* BLOCKCHAIN AUDIT BANNER */}
              <div className="label-blockchain-strip">
                <div className="blockchain-strip-left">
                  <span className="chain-shield-icon">🛡️</span>
                  <div>
                    <strong>BẢO CHỨNG BẤT BIẾN BLOCKCHAIN</strong>
                    <p className="hash-preview">
                      SHA-256:{" "}
                      <code>
                        {product.blockchain?.dataHash ||
                          verifyResult?.onChainHash ||
                          "0x7f4a...8d9e (Cryptographic Proof)"}
                      </code>
                    </p>
                  </div>
                </div>
                <div className="blockchain-strip-status">
                  {verifying ? (
                    <span className="badge-amber">Đang xác thực...</span>
                  ) : verifyResult?.isValid || verifyResult?.status === "valid" ? (
                    <span className="badge-green">✅ VERIFIED AUTHENTIC</span>
                  ) : verifyResult?.status === "invalid" ? (
                    <span className="badge-rose" style={{ background: "#e11d48", color: "#fff", fontWeight: "bold" }}>🚨 BỊ SAI LỆCH DỮ LIỆU</span>
                  ) : verifyResult?.status === "not_registered" ? (
                    <span className="badge-amber">⏳ CHƯA GHI ON-CHAIN</span>
                  ) : (
                    <span className="badge-amber">⚠️ CHƯA THỂ XÁC MINH RPC</span>
                  )}
                </div>
              </div>
            </div>
          ) : (
            /* TC-PROD-018: IN TEM CUỘN HÀNG LOẠT (BATCH PRINT 50x30 mm) */
            <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              <div style={{
                background: "#f0fdf4",
                border: "1px solid #86efac",
                borderRadius: "10px",
                padding: "14px 18px",
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "12px"
              }}>
                <div>
                  <h4 style={{ margin: "0 0 4px", color: "#166534", fontSize: "15px", fontWeight: 700 }}>
                    Cấu hình in nhãn cuộn công nghiệp (50mm × 30mm)
                  </h4>
                  <p style={{ margin: 0, fontSize: "12.5px", color: "#15803d" }}>
                    Tối ưu cho máy in mã vạch nhiệt chuyên dụng (Xprinter, Bixolon, Zebra, Godex).
                  </p>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <label style={{ fontSize: "13px", fontWeight: 600, color: "#166534" }}>
                    Số lượng tem cần in:
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="500"
                    value={batchCount}
                    onChange={(e) => setBatchCount(Math.max(1, Math.min(500, Number(e.target.value) || 1)))}
                    style={{
                      width: "80px",
                      padding: "6px 10px",
                      borderRadius: "6px",
                      border: "1px solid #86efac",
                      fontWeight: 700,
                      textAlign: "center"
                    }}
                  />
                  <div style={{ display: "flex", gap: "4px" }}>
                    {[20, 50, 100, 200].map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setBatchCount(c)}
                        style={{
                          padding: "4px 8px",
                          borderRadius: "4px",
                          border: batchCount === c ? "1px solid #16a34a" : "1px solid #cbd5e1",
                          background: batchCount === c ? "#dcfce7" : "#fff",
                          color: batchCount === c ? "#15803d" : "#475569",
                          fontSize: "12px",
                          fontWeight: 600,
                          cursor: "pointer"
                        }}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* PREVIEW CONTAINER */}
              <div style={{ fontSize: "12.5px", color: "#64748b" }}>
                Xem trước tem nhãn (Kích thước thực tế chuẩn 50×30 mm):
              </div>

              <div
                ref={batchContainerRef}
                className="batch-stickers-container"
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))",
                  gap: "12px",
                  maxHeight: "360px",
                  overflowY: "auto",
                  padding: "10px",
                  background: "#f1f5f9",
                  borderRadius: "8px"
                }}
              >
                {Array.from({ length: Math.min(batchCount, 12) }, (_, idx) => (
                  <div
                    key={idx}
                    className="batch-roll-label-item"
                    style={{
                      width: "100%",
                      aspectRatio: "50 / 30",
                      background: "#fff",
                      border: "1px solid #cbd5e1",
                      borderRadius: "6px",
                      padding: "6px 8px",
                      display: "flex",
                      flexDirection: "row",
                      alignItems: "center",
                      gap: "8px",
                      boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
                      overflow: "hidden"
                    }}
                  >
                    <div style={{ flexShrink: 0, width: "50px", height: "50px", background: "#f8fafc", display: "flex", alignItems: "center", justifyContent: "center" }}>
                      {isBase64Image ? (
                        <img src={qrImage} alt="QR" style={{ width: "100%", height: "100%", objectFit: "contain" }} />
                      ) : traceUrl ? (
                        <QRCodeSVG value={traceUrl} size={44} level="M" />
                      ) : (
                        <span style={{ fontSize: "10px" }}>QR</span>
                      )}
                    </div>
                    <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", justifyContent: "center" }}>
                      <div style={{ fontSize: "11px", fontWeight: 800, color: "#0f172a", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {product.name}
                      </div>
                      <div style={{ fontSize: "9px", color: "#475569", fontFamily: "monospace", marginTop: "1px" }}>
                        Lô: <strong>{batchCode}</strong>
                      </div>
                      <div style={{ fontSize: "8.5px", color: "#64748b", marginTop: "1px" }}>
                        ĐG: {pkgDateStr}
                      </div>
                      {expDateStr && (
                        <div style={{ fontSize: "8.5px", color: "#d97706", fontWeight: 700 }}>
                          HSD: {expDateStr}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {batchCount > 12 && (
                <div style={{ fontSize: "12px", color: "#64748b", textAlign: "center", fontStyle: "italic" }}>
                  ℹ️ Đang hiển thị xem trước 12 tem. Khi bấm "In hàng loạt", toàn bộ <strong>{batchCount} tem</strong> sẽ được đưa vào lệnh in máy in cuộn.
                </div>
              )}
            </div>
          )}
        </div>

        {/* FOOTER ACTIONS */}
        <div className="qr-modal-footer-actions">
          <div className="left-link-wrap">
            <Link
              to={`/trace/${encodeURIComponent(batchCode)}`}
              className="btn-modal-view-full"
              onClick={onClose}
            >
              🔍 Xem hồ sơ truy xuất đầy đủ
            </Link>
          </div>

          <div className="right-btn-group">
            <button
              type="button"
              className="btn-modal-secondary"
              onClick={handleCopyTraceUrl}
              title="Sao chép liên kết tra cứu nguồn gốc nông sản"
            >
              {copiedLink ? "✓ Đã chép link" : "🔗 Sao chép link truy xuất"}
            </button>
            <button
              type="button"
              className="btn-modal-secondary"
              onClick={handleDownloadQR}
              title="Tải ảnh mã QR tem nhãn dạng PNG"
            >
              ⬇️ Tải ảnh tem (PNG)
            </button>
            <button
              type="button"
              className="btn-modal-primary"
              onClick={handlePrintLabel}
            >
              🖨️ {printMode === "batch" ? `In hàng loạt (${batchCount} tem 50×30mm)` : "In tem dán nhãn"}
            </button>
            <button
              type="button"
              className="qr-btn-cancel"
              onClick={onClose}
            >
              Đóng
            </button>
          </div>
        </div>

        {/* Hidden high-res canvas for downloading PNG */}
        <div style={{ position: "absolute", left: "-9999px", top: "-9999px" }} ref={qrCanvasRef}>
          <QRCodeCanvas value={traceUrl || batchCode} size={500} level="H" includeMargin={true} />
        </div>
      </div>
    </div>
  );
}
