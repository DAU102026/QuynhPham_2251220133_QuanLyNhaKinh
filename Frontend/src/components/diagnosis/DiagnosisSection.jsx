import React, { useState, useEffect, useRef, useCallback } from "react";
import api from "../../api/client";
import { compressImageClient } from "../../utils/imageCompressor";
import "./DiagnosisSection.css";

export default function DiagnosisSection({ beds = [], crops = [], onDiagnoseSuccess }) {
  const [selectedFile, setSelectedFile] = useState(null);
  const [imageUrlInput, setImageUrlInput] = useState("");
  const [previewUrl, setPreviewUrl] = useState("");
  const [isResolvingUrl, setIsResolvingUrl] = useState(false);
  const [urlResolveError, setUrlResolveError] = useState(null);
  const [resolvedPayloadUrl, setResolvedPayloadUrl] = useState("");
  const [symptoms, setSymptoms] = useState("");
  const [cropType, setCropType] = useState("");
  const [dbCrops, setDbCrops] = useState(crops || []);
  const [customCropInput, setCustomCropInput] = useState("");
  const [isCustomCrop, setIsCustomCrop] = useState(false);
  const [bedId, setBedId] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [diagnosisData, setDiagnosisData] = useState(null);
  const [treatmentTab, setTreatmentTab] = useState("both"); // 'both' | 'organic' | 'chemical'
  const [resolvedStatus, setResolvedStatus] = useState(false);
  const [hoveredBoxIdx, setHoveredBoxIdx] = useState(null);
  const [overlayMode, setOverlayMode] = useState("interactive"); // 'interactive' | 'opencv' | 'clean'

  // Image dimension mapping for accurate bounding box overlay
  const stageImgRef = useRef(null);
  const [imgMetrics, setImgMetrics] = useState({
    renderedWidth: 0,
    renderedHeight: 0,
    offsetX: 0,
    offsetY: 0
  });

  const updateImageMetrics = useCallback(() => {
    if (!stageImgRef.current) return;
    const img = stageImgRef.current;
    const rw = img.clientWidth || img.offsetWidth;
    const rh = img.clientHeight || img.offsetHeight;
    const nw = img.naturalWidth || rw;
    const nh = img.naturalHeight || rh;

    if (!rw || !rh) return;

    const imgRatio = nw / nh;
    const elemRatio = rw / rh;

    let actualW = rw;
    let actualH = rh;
    let offsetX = 0;
    let offsetY = 0;

    // Account for object-fit: contain aspect ratio offsets
    if (Math.abs(imgRatio - elemRatio) > 0.01) {
      if (imgRatio > elemRatio) {
        // Letterboxed top and bottom
        actualH = rw / imgRatio;
        offsetY = (rh - actualH) / 2;
      } else {
        // Pillarboxed left and right
        actualW = rh * imgRatio;
        offsetX = (rw - actualW) / 2;
      }
    }

    setImgMetrics({
      renderedWidth: actualW,
      renderedHeight: actualH,
      offsetX: img.offsetLeft + offsetX,
      offsetY: img.offsetTop + offsetY
    });
  }, []);

  useEffect(() => {
    updateImageMetrics();
    const handleResize = () => updateImageMetrics();
    window.addEventListener("resize", handleResize);

    let observer = null;
    if (window.ResizeObserver && stageImgRef.current) {
      observer = new ResizeObserver(() => updateImageMetrics());
      observer.observe(stageImgRef.current);
    }

    return () => {
      window.removeEventListener("resize", handleResize);
      if (observer) observer.disconnect();
    };
  }, [updateImageMetrics, diagnosisData, overlayMode]);

  // Tải danh sách cây trồng trực tiếp từ CSDL (/api/crop)
  useEffect(() => {
    if (crops && crops.length > 0) {
      setDbCrops(crops);
      return;
    }
    const fetchCrops = async () => {
      try {
        const res = await api.get("/crop?limit=100");
        const list = res.data?.data || [];
        if (Array.isArray(list) && list.length > 0) {
          setDbCrops(list);
        }
      } catch (err) {
        console.warn("Không tải được danh mục cây trồng từ CSDL:", err);
      }
    };
    fetchCrops();
  }, [crops]);

  // Tự động nhận diện cây đang trồng khi người dùng chọn luống
  const handleBedChange = (e) => {
    const selectedBedId = e.target.value;
    setBedId(selectedBedId);
    if (!selectedBedId) return;

    const foundBed = beds.find((b) => b._id === selectedBedId);
    if (foundBed && foundBed.crops && foundBed.crops.length > 0) {
      const firstCrop = foundBed.crops[0];
      const cropId = typeof firstCrop === "object" ? firstCrop._id : firstCrop;
      const matched = dbCrops.find((c) => c._id === cropId);
      if (matched) {
        setCropType(matched.name);
        setIsCustomCrop(false);
      } else if (typeof firstCrop === "object" && firstCrop.name) {
        setCropType(firstCrop.name);
        setIsCustomCrop(false);
      }
    }
  };

  // Danh sách triệu chứng gợi ý nhanh
  const quickSymptoms = [
    "Đốm nâu đen ủng nước",
    "Mốc trắng mặt dưới lá",
    "Lá héo rũ khi còn xanh",
    "Lớp phấn trắng rắc bột mặt lá",
    "Bọ phấn trắng bay khi rung cây",
    "Mạng tơ li ti, lá lấm tấm vàng"
  ];

  // Lắng nghe sự kiện Paste (Ctrl+V) toàn cục để dán trực tiếp ảnh từ clipboard
  useEffect(() => {
    const handlePaste = (e) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type && items[i].type.indexOf("image") !== -1) {
          const file = items[i].getAsFile();
          if (file) {
            setSelectedFile(file);
            setImageUrlInput("");
            setResolvedPayloadUrl("");
            setUrlResolveError(null);
            setIsResolvingUrl(false);
            setPreviewUrl(URL.createObjectURL(file));
            setError("");
            break;
          }
        }
      }
    };
    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, []);

  // Tự động phân giải ảnh từ URL hoặc bài viết web khi người dùng nhập/dán URL
  useEffect(() => {
    const raw = imageUrlInput.trim();
    if (!raw) {
      if (!selectedFile) {
        setPreviewUrl("");
        setResolvedPayloadUrl("");
        setUrlResolveError(null);
        setIsResolvingUrl(false);
      }
      return;
    }

    if (selectedFile) return;

    // Kiểm tra nhanh định dạng ảnh trực tiếp
    const isDirectImage = /\.(jpeg|jpg|png|webp|bmp|gif)(\?.*)?$/i.test(raw);

    if (isDirectImage) {
      setPreviewUrl(raw);
      setResolvedPayloadUrl(raw);
      setUrlResolveError(null);
      setIsResolvingUrl(false);
      return;
    }

    // Với link bài viết web, link Google Images hoặc link không có đuôi ảnh rõ ràng
    const timer = setTimeout(async () => {
      let targetUrl = raw;
      if (!targetUrl.startsWith("http://") && !targetUrl.startsWith("https://")) {
        if (targetUrl.includes(".") && targetUrl.length > 5) {
          targetUrl = "https://" + targetUrl;
        } else {
          return;
        }
      }

      setIsResolvingUrl(true);
      setUrlResolveError(null);

      try {
        const res = await api.get("/diagnosis/resolve-image-url", {
          params: { url: targetUrl },
          timeout: 12000
        });
        if (res.data?.success && res.data?.dataUri) {
          setPreviewUrl(res.data.dataUri);
          setResolvedPayloadUrl(res.data.resolvedUrl || targetUrl);
          setUrlResolveError(null);
        } else {
          setUrlResolveError("Không tìm thấy hình ảnh nào tại trang web này.");
        }
      } catch (err) {
        const msg = err.response?.data?.message || "Không thể tải ảnh từ địa chỉ này (bị chặn bản quyền hoặc URL không hợp lệ).";
        setUrlResolveError(msg);
      } finally {
        setIsResolvingUrl(false);
      }
    }, 500);

    return () => clearTimeout(timer);
  }, [imageUrlInput, selectedFile]);

  const revokePreviewBlob = (url) => {
    if (url && typeof url === "string" && url.startsWith("blob:")) {
      URL.revokeObjectURL(url);
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      revokePreviewBlob(previewUrl);
      setSelectedFile(file);
      setImageUrlInput("");
      setResolvedPayloadUrl("");
      setUrlResolveError(null);
      setIsResolvingUrl(false);
      setPreviewUrl(URL.createObjectURL(file));
      setError("");
    }
  };

  const handleUrlChange = (e) => {
    const url = e.target.value;
    setImageUrlInput(url);
    if (!url.trim()) {
      setPreviewUrl("");
      setResolvedPayloadUrl("");
      setUrlResolveError(null);
      setIsResolvingUrl(false);
    } else {
      setSelectedFile(null);
      setError("");
    }
  };

  const handleImageLoadError = async () => {
    if (!imageUrlInput.trim() || selectedFile) return;
    setIsResolvingUrl(true);
    try {
      const res = await api.get("/diagnosis/resolve-image-url", {
        params: { url: imageUrlInput.trim() },
        timeout: 12000
      });
      if (res.data?.success && res.data?.dataUri) {
        setPreviewUrl(res.data.dataUri);
        setResolvedPayloadUrl(res.data.resolvedUrl || imageUrlInput.trim());
        setUrlResolveError(null);
      } else {
        setUrlResolveError("Không thể tải ảnh từ địa chỉ này do chính sách bảo mật/chặn chia sẻ ngoài của trang web.");
      }
    } catch {
      setUrlResolveError("Không thể hiển thị ảnh từ địa chỉ này. Vui lòng tải ảnh về máy tính rồi chọn tệp trực tiếp.");
    } finally {
      setIsResolvingUrl(false);
    }
  };

  const handleClearImage = () => {
    revokePreviewBlob(previewUrl);
    setSelectedFile(null);
    setImageUrlInput("");
    setPreviewUrl("");
    setResolvedPayloadUrl("");
    setUrlResolveError(null);
    setIsResolvingUrl(false);
  };

  const handleAddSymptom = (text) => {
    if (!symptoms.includes(text)) {
      setSymptoms((prev) => (prev ? `${prev}, ${text}` : text));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedFile && !imageUrlInput.trim() && !resolvedPayloadUrl && !symptoms.trim()) {
      setError("Vui lòng tải ảnh chụp thực tế hoặc nhập mô tả triệu chứng bất thường!");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const effectiveCrop = isCustomCrop ? customCropInput.trim() : cropType;
      let res;
      if (selectedFile) {
        // Tối ưu hóa: Nén ảnh phía client (Canvas) trước khi gửi để giảm dung lượng và tăng tốc tải lên
        const fileToSend = await compressImageClient(selectedFile, 1024, 0.82);
        const formData = new FormData();
        formData.append("image", fileToSend);
        if (symptoms.trim()) formData.append("symptoms", symptoms.trim());
        if (effectiveCrop) formData.append("cropType", effectiveCrop);
        if (bedId) formData.append("bedId", bedId);

        res = await api.post("/diagnosis/pest", formData);
      } else {
        // Gửi qua JSON payload
        res = await api.post("/diagnosis/pest", {
          imageUrl: (resolvedPayloadUrl || imageUrlInput).trim() || undefined,
          symptoms: symptoms.trim() || undefined,
          cropType: effectiveCrop || undefined,
          bedId: bedId || undefined
        });
      }

      if (res.data?.success && res.data?.data) {
        setDiagnosisData(res.data.data);
        setResolvedStatus(false);
        setHoveredBoxIdx(null);
        setOverlayMode("interactive");
        window.scrollTo({ top: 120, behavior: "smooth" });
        if (onDiagnoseSuccess) {
          onDiagnoseSuccess(res.data.data);
        }
      } else {
        setError(res.data?.message || "Không nhận được kết quả chẩn đoán phù hợp.");
      }
    } catch (err) {
      console.error("Diagnosis error:", err);
      setError(
        err.response?.data?.message ||
        "Lỗi kết nối máy chủ chẩn đoán AI. Vui lòng kiểm tra lại dịch vụ Backend."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleReset = () => {
    revokePreviewBlob(previewUrl);
    setDiagnosisData(null);
    setSelectedFile(null);
    setImageUrlInput("");
    setPreviewUrl("");
    setResolvedPayloadUrl("");
    setUrlResolveError(null);
    setIsResolvingUrl(false);
    setSymptoms("");
    setError("");
    setResolvedStatus(false);
    setHoveredBoxIdx(null);
    setOverlayMode("interactive");
  };

  const getSeverityBadge = (severity, { isHealthy = false, detected = false, diagnosisStatus = "" } = {}) => {
    switch (severity) {
      case "critical":
        return { label: "Nguy cấp (Critical)", cls: "badge-critical", icon: "🚨" };
      case "high":
        return { label: "Nghiêm trọng (High)", cls: "badge-high", icon: "🟠" };
      case "warning":
      case "medium":
        return { label: "Cảnh báo (Warning)", cls: "badge-warning", icon: "⚠️" };
      default:
        if (diagnosisStatus === "uncertain") {
          return { label: "Chưa chắc chắn (Cần kiểm tra)", cls: "badge-warning", icon: "❓" };
        }
        if (detected || !isHealthy) {
          return { label: "Cảnh báo (Có dấu hiệu bệnh)", cls: "badge-warning", icon: "⚠️" };
        }
        return { label: "An toàn / Bình thường", cls: "badge-safe", icon: "✅" };
    }
  };

  const getGrowthStatusBadge = (status, { isHealthy = false, detected = false, diagnosisStatus = "" } = {}) => {
    switch (status) {
      case "poor":
        return { label: "Kém (Poor)", cls: "growth-poor" };
      case "average":
        return { label: "Trung bình (Average)", cls: "growth-average" };
      case "good":
        return { label: "Tốt (Good)", cls: "growth-good" };
      case "excellent":
        return { label: "Xuất sắc (Excellent)", cls: "growth-excellent" };
      default:
        if (diagnosisStatus === "uncertain") {
          return { label: "Chưa xác định", cls: "growth-average" };
        }
        if (detected || !isHealthy) {
          return { label: "Cần theo dõi", cls: "growth-average" };
        }
        return { label: status || "Bình thường", cls: "growth-average" };
    }
  };

  const getPestStatusBadge = (status, { isHealthy = false, detected = false, diagnosisStatus = "" } = {}) => {
    switch (status) {
      case "high":
        return { label: "Mật độ cao (High)", cls: "pest-high" };
      case "medium":
        return { label: "Mật độ vừa (Medium)", cls: "pest-medium" };
      case "low":
        return { label: "Mật độ thấp (Low)", cls: "pest-low" };
      default:
        if (diagnosisStatus === "uncertain") {
          return { label: "Chưa xác định", cls: "pest-low" };
        }
        if (detected || !isHealthy) {
          return { label: "Có dấu hiệu bệnh", cls: "pest-medium" };
        }
        return { label: "Không có (None)", cls: "pest-none" };
    }
  };

  const getConfidencePercent = (conf) => {
    if (typeof conf !== "number" || Number.isNaN(conf)) return 0;
    return Math.min(100, Math.max(0, Math.round(conf * 100)));
  };

  return (
    <div className="diagnosis-container">
      {/* 1. FORM NHẬP YÊU CẦU CHẨN ĐOÁN (HIỂN THỊ KHI CHƯA CÓ KẾT QUẢ) */}
      {!diagnosisData && (
        <form className="agri-form-card diagnosis-input-card" onSubmit={handleSubmit}>
          <div className="agri-form-header">
            <div className="agri-header-info">
              <div className="agri-header-icon ai-glow-icon">🔬</div>
              <div className="agri-header-text">
                <h2>Chẩn Đoán Sâu Bệnh Cây Trồng Bằng AI (IPM)</h2>
                <p>
                  Sử dụng mô hình thị giác AI chuyên sâu kết hợp từ điển bệnh học nông nghiệp để quét ảnh và đề xuất phác đồ xử lý
                </p>
              </div>
            </div>
            <div className="ai-status-pill">
              <span className="live-dot"></span> Sẵn sàng chẩn đoán
            </div>
          </div>

          {error && <div className="toast-message error-toast">{error}</div>}

          <div className="diag-layout-grid">
            <div className="diag-col-upload">
              <label className="agri-label">
                📸 Ảnh chụp thực tế lá / thân / quả bệnh <span className="agri-required">*</span>
              </label>

              {isResolvingUrl ? (
                <div className="diag-preview-loading">
                  <div className="spinner-dot"></div>
                  <span>Đang tải và nạp ảnh từ địa chỉ web...</span>
                </div>
              ) : urlResolveError ? (
                <div className="dropzone-preview-wrap diag-preview-box">
                  <div className="diag-preview-error-card">
                    <span className="diag-error-icon">⚠️</span>
                    <div className="diag-error-title">Không thể hiển thị ảnh từ địa chỉ này</div>
                    <div className="diag-error-desc">{urlResolveError}</div>
                    <div className="diag-error-hint">
                      💡 <b>Mẹo khắc phục:</b>
                      <ul style={{ margin: "4px 0 0 16px", padding: 0 }}>
                        <li>Nhấp chuột phải vào ảnh trên trang web &gt; chọn <b>"Sao chép địa chỉ hình ảnh"</b> (Copy image address).</li>
                        <li>Hoặc lưu ảnh về máy tính rồi bấm vào ô chọn tệp phía trên.</li>
                      </ul>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="dropzone-remove-btn"
                    onClick={handleClearImage}
                    title="Xóa đổi ảnh khác"
                  >
                    ✕
                  </button>
                </div>
              ) : previewUrl ? (
                <div className="dropzone-preview-wrap diag-preview-box">
                  <img
                    src={previewUrl}
                    alt="Mẫu bệnh cần quét"
                    className="dropzone-preview-img"
                    referrerPolicy="no-referrer"
                    crossOrigin="anonymous"
                    onError={handleImageLoadError}
                  />
                  <button
                    type="button"
                    className="dropzone-remove-btn"
                    onClick={handleClearImage}
                    title="Xóa đổi ảnh khác"
                  >
                    ✕
                  </button>
                </div>
              ) : (
                <label className="agri-dropzone-box diag-dropzone">
                  <span className="agri-dropzone-icon">📷</span>
                  <span className="agri-dropzone-text">Bấm vào đây để chọn ảnh lá cây bị bệnh</span>
                  <span className="agri-dropzone-hint">
                    Hỗ trợ JPG, PNG, WEBP — Hoặc nhấn <b>Ctrl + V</b> để dán ảnh trực tiếp
                  </span>
                  <input
                    type="file"
                    className="hidden"
                    accept="image/*"
                    onChange={handleFileChange}
                  />
                </label>
              )}

              <div className="url-input-wrap">
                <span className="url-input-label">Hoặc dán URL ảnh trực tiếp:</span>
                <input
                  className="agri-input url-input-field"
                  placeholder="Dán link ảnh (.jpg, .png), link bài viết hoặc Google Images..."
                  value={imageUrlInput}
                  onChange={handleUrlChange}
                />
                <span className="url-input-hint">
                  💡 Hỗ trợ: Sao chép địa chỉ hình ảnh, link Google Images, hoặc link bài viết có ảnh bệnh
                </span>
              </div>
            </div>

            <div className="diag-col-details">
              <div className="diag-grid-2">
                <div className="agri-field">
                  <label className="agri-label">Loại cây trồng</label>

                  <select
                    className="agri-select"
                    value={isCustomCrop ? "__custom__" : cropType}
                    onChange={(e) => {
                      if (e.target.value === "__custom__") {
                        setIsCustomCrop(true);
                        setCropType(customCropInput || "");
                      } else {
                        setIsCustomCrop(false);
                        setCropType(e.target.value);
                      }
                    }}
                  >
                    <option value="">✨ Tự động nhận diện từ ảnh (AI Auto-detect)</option>

                    {dbCrops.length > 0 && (
                      <optgroup label="🌱 Giống cây trồng nhà kính">
                        {dbCrops.map((c) => (
                          <option key={c._id} value={c.name}>
                            🌿 {c.name} {c.soilType ? `(Đất ${c.soilType})` : ""}
                          </option>
                        ))}
                      </optgroup>
                    )}

                    <optgroup label="🍅 Cây trồng nông nghiệp phổ biến">
                      <option value="Trái cam / Cây có múi">🍊 Trái cam / Cây có múi</option>
                      <option value="Cà chua">🍅 Cà chua</option>
                      <option value="Dưa leo">🥒 Dưa leo</option>
                      <option value="Xà lách">🥬 Xà lách</option>
                      <option value="Dâu tây">🍓 Dâu tây</option>
                      <option value="Ớt chuông">🫑 Ớt chuông</option>
                      <option value="Cây bắp / Ngô">🌽 Cây bắp / Ngô</option>
                    </optgroup>

                    <optgroup label="✏️ Khác">
                      <option value="__custom__">✍️ Tự nhập loại cây khác...</option>
                    </optgroup>
                  </select>

                  {isCustomCrop && (
                    <input
                      className="agri-input"
                      style={{ marginTop: "6px", borderColor: "#16a34a" }}
                      placeholder="Nhập tên cây trồng (VD: Cây bưởi, Ớt hiểm, Dưa hấu...)"
                      value={customCropInput}
                      onChange={(e) => {
                        setCustomCropInput(e.target.value);
                        setCropType(e.target.value);
                      }}
                      autoFocus
                    />
                  )}
                </div>

                <div className="agri-field">
                  <label className="agri-label">Luống kiểm tra (Tự động lưu nhật ký)</label>
                  <select
                    className="agri-select"
                    value={bedId}
                    onChange={handleBedChange}
                  >
                    <option value="">-- Không liên kết luống --</option>
                    {beds.map((b) => (
                      <option key={b._id} value={b._id}>
                        {b.name} ({b.status === "planted" ? "Đang trồng" : "Trống"})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="agri-field">
                <label className="agri-label">Triệu chứng quan sát lâm sàng</label>
                <textarea
                  className="agri-textarea diag-symptom-input"
                  rows={3}
                  placeholder="Ví dụ: Đốm nâu đen ủng nước ở mép lá, lớp nấm mốc trắng ở mặt dưới, ngọn lá héo rũ..."
                  value={symptoms}
                  onChange={(e) => setSymptoms(e.target.value)}
                />
              </div>

              <div className="quick-suggestions-box">
                <span className="suggestions-title">Gợi ý triệu chứng nhanh:</span>
                <div className="suggestions-pills">
                  {quickSymptoms.map((qs, i) => (
                    <button
                      key={i}
                      type="button"
                      className="suggestion-pill-btn"
                      onClick={() => handleAddSymptom(qs)}
                    >
                      + {qs}
                    </button>
                  ))}
                </div>
              </div>

              <div className="submit-action-row">
                <button
                  type="submit"
                  className="btn-primary-diagnose"
                  disabled={loading}
                >
                  {loading ? (
                    <>
                      <span className="spinner-circle"></span>
                      AI Đang quét & chẩn đoán bệnh học...
                    </>
                  ) : (
                    <>🚀 Bắt đầu Chẩn đoán với AI</>
                  )}
                </button>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* 2. GIAO DIỆN HIỂN THỊ KẾT QUẢ THEO ĐÚNG SCHEMA JSON CUNG CẤP */}
      {diagnosisData && (
        <div className="diagnosis-result-wrapper">
          {/* BẢNG TIÊU ĐỀ BÁO CÁO CHÍNH THỨC DÀNH CHO BẢN IN PDF (CHỈ HIỂN THỊ KHI IN) */}
          <div className="print-report-header">
            <div className="print-header-top">
              <div className="print-org-block">
                <div className="print-org-brand">🌿 GREENHOUSE OS • NÔNG NGHIỆP THÔNG MINH</div>
                <div className="print-org-sub">HỆ THỐNG GIÁM SÁT VI KHÍ HẬU & QUẢN LÝ NHÀ KÍNH IOT</div>
                <div className="print-org-center">TRUNG TÂM CHẨN ĐOÁN LÂM SÀNG BỆNH HỌC VÀ DỊCH HẠI IPM</div>
              </div>
              <div className="print-meta-block">
                <div className="print-meta-line"><span>Mã phiếu:</span> <strong>#IPM-DIAG-{(diagnosisData._id || Date.now().toString()).slice(-6).toUpperCase()}</strong></div>
                <div className="print-meta-line"><span>Ngày lập:</span> <strong>{new Date().toLocaleDateString("vi-VN")} {new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}</strong></div>
                <div className="print-meta-line"><span>Tiêu chuẩn:</span> <strong>TCVN / VietGAP IPM 2024</strong></div>
                <div className="print-meta-line"><span>Kết luận:</span> <strong className={diagnosisData.detected ? "print-tag-danger" : "print-tag-safe"}>{diagnosisData.detected ? "PHÁT HIỆN DỊCH HẠI" : "AN TOÀN - CÂY KHỎE"}</strong></div>
              </div>
            </div>

            <div className="print-title-section">
              <h1 className="print-main-title">PHIẾU KẾT QUẢ CHẨN ĐOÁN BỆNH HỌC CÂY TRỒNG</h1>
              <p className="print-sub-title">(Clinical Plant Pathology & AI Vision Diagnostic Certificate)</p>
            </div>

            <div className="print-summary-strip">
              <div className="print-strip-col">
                <span className="strip-label">Nông sản / Cây trồng:</span>
                <span className="strip-val">🌱 {diagnosisData.plant_name || diagnosisData.crop_name || (isCustomCrop ? customCropInput : cropType) || "Rau màu / Cây nông nghiệp"} {diagnosisData.plant_part ? `(${diagnosisData.plant_part})` : ""}</span>
              </div>
              <div className="print-strip-col">
                <span className="strip-label">Vị trí kiểm tra:</span>
                <span className="strip-val">📍 {bedId ? (beds.find(b => b._id === bedId)?.name || `Luống #${bedId}`) : "Toàn vườn (Chưa gán luống)"}</span>
              </div>
              <div className="print-strip-col">
                <span className="strip-label">Công nghệ phân tích:</span>
                <span className="strip-val">🔬 AI Multimodal Vision + Tri thức VietGAP</span>
              </div>
              <div className="print-strip-col">
                <span className="strip-label">Độ tin cậy AI:</span>
                <span className="strip-val highlight-green">🎯 {getConfidencePercent(diagnosisData.confidence)}%</span>
              </div>
            </div>
          </div>

          {/* Thông báo Realtime Alert khi chẩn đoán hoàn tất (chỉ hiện trên màn hình) */}
          <div className="diag-screen-alert" style={{
            background: diagnosisData.detected ? "#fef2f2" : "#ecfdf5",
            border: `1px solid ${diagnosisData.detected ? "#fca5a5" : "#6ee7b7"}`,
            borderRadius: "12px",
            padding: "12px 16px",
            display: "flex",
            flexWrap: "wrap",
            gap: "10px",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: "14px",
            color: diagnosisData.detected ? "#991b1b" : "#065f46",
            fontWeight: 500,
            boxShadow: "0 2px 6px rgba(0,0,0,0.04)"
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <span style={{ fontSize: "20px" }}>{diagnosisData.detected ? "🚨" : "✅"}</span>
              <span>
                <strong>{diagnosisData.detected ? "Phát hiện dấu hiệu sâu bệnh!" : "Cây trồng phát triển khỏe mạnh!"}</strong>
                {" — "}
                {diagnosisData.detected 
                  ? "Hệ thống đã tự động gửi cảnh báo khẩn cấp lên Chuông Thông Báo (🔔) và lưu vào Quản lý Sâu bệnh IPM."
                  : "Đã cập nhật tình trạng an toàn lên Chuông Thông Báo (🔔) hệ thống."}
              </span>
            </div>
            <span style={{ fontSize: "12px", background: diagnosisData.detected ? "#fee2e2" : "#d1fae5", padding: "4px 10px", borderRadius: "20px", fontWeight: 600 }}>
              Đã đồng bộ Chuông 🔔
            </span>
          </div>

          {/* Header Banner: Thông báo tóm tắt (summary_message) & Nút thao tác */}
          <div className="result-banner-card">
            <div className="summary-left">
              <span className="summary-badge-icon">💡</span>
              <div className="summary-text-wrap">
                <span className="summary-title-tag">Tóm tắt chẩn đoán AI:</span>
                <p className="summary-quote">{diagnosisData.summary_message}</p>
              </div>
            </div>
            <div className="summary-actions">
              <button
                type="button"
                className="btn-banner-action print-btn"
                onClick={() => window.print()}
                title="In hoặc xuất phác đồ điều trị dưới dạng PDF tiêu chuẩn"
              >
                🖨️ In Phiếu PDF
              </button>
              <button
                type="button"
                className="btn-banner-action reset-btn"
                onClick={handleReset}
              >
                🔄 Chẩn đoán ảnh khác
              </button>
            </div>
          </div>

          {/* Khối nội dung chính: 2 Cột */}
          <div className="result-content-grid">
            {/* Cột 1: Ảnh đã quét + Thanh đo độ tin cậy + Nhật ký lưu trữ */}
            <div className="result-left-column">
              {/* Ảnh đã quét kèm lớp phủ Bounding Box AI trực tiếp trên ảnh */}
              <div className="result-image-card">
                <div className="stage-image-container" style={{ position: 'relative', display: 'inline-block', lineHeight: 0, maxWidth: '100%', verticalAlign: 'middle', margin: '0 auto', padding: 0 }}>
                  <img
                    src={
                      overlayMode === "opencv" && diagnosisData.annotated_image
                        ? diagnosisData.annotated_image
                        : (diagnosisData.imageUrl || previewUrl || diagnosisData.annotated_image || "https://images.unsplash.com/photo-1592417817098-8f3d6910985b?w=600")
                    }
                    alt="Ảnh nông sản chẩn đoán bệnh học"
                    className="stage-main-image"
                    style={{ display: 'block', maxWidth: '100%', maxHeight: '520px', width: 'auto', height: 'auto', margin: 0, padding: 0 }}
                  />

                  {/* Lớp phủ Bounding Box Vector trực tiếp trên ảnh (CSS / SVG Overlay) */}
                  {overlayMode !== "opencv" && overlayMode !== "clean" && (
                    <div
                      className="bbox-overlay-layer"
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        width: '100%',
                        height: '100%',
                        pointerEvents: 'none'
                      }}
                    >
                      {((diagnosisData.detections && diagnosisData.detections.length > 0)
                        ? diagnosisData.detections
                        : (diagnosisData.bounding_boxes || [])
                      ).map((box, idx) => {
                        let ymin = 0, xmin = 0, ymax = 0, xmax = 0;
                        if (box.box_2d && Array.isArray(box.box_2d) && box.box_2d.length === 4) {
                          // Chuẩn Gemini / Multi-Lesion box_2d: [ymin, xmin, ymax, xmax] 0-1000
                          [ymin, xmin, ymax, xmax] = box.box_2d.map(Number);
                        } else if (box.box && Array.isArray(box.box) && box.box.length === 4) {
                          // Chuẩn OpenCV / YOLO [x1, y1, x2, y2]
                          const [b0, b1, b2, b3] = box.box.map(Number);
                          if (Math.max(b0, b1, b2, b3) <= 1.0) {
                            xmin = b0 * 1000;
                            ymin = b1 * 1000;
                            xmax = b2 * 1000;
                            ymax = b3 * 1000;
                          } else {
                            xmin = Math.min(b0, b2);
                            ymin = Math.min(b1, b3);
                            xmax = Math.max(b0, b2);
                            ymax = Math.max(b1, b3);
                          }
                        } else if (Array.isArray(box) && box.length === 4) {
                          [ymin, xmin, ymax, xmax] = box.map(Number);
                        } else {
                          return null;
                        }

                        // Validate that ymax > ymin and xmax > xmin (swap if inverted)
                        if (ymin > ymax) [ymin, ymax] = [ymax, ymin];
                        if (xmin > xmax) [xmin, xmax] = [xmax, xmin];

                        // Clamp strictly to 0 - 1000 scale
                        ymin = Math.max(0, Math.min(990, ymin));
                        xmin = Math.max(0, Math.min(990, xmin));
                        ymax = Math.max(ymin + 12, Math.min(1000, ymax));
                        xmax = Math.max(xmin + 12, Math.min(1000, xmax));

                        // Convert [ymin, xmin, ymax, xmax] (0-1000) using percentages directly so it never drifts
                        const top = `${(ymin / 1000) * 100}%`;
                        const left = `${(xmin / 1000) * 100}%`;
                        const height = `${((ymax - ymin) / 1000) * 100}%`;
                        const width = `${((xmax - xmin) / 1000) * 100}%`;

                        const isHovered = hoveredBoxIdx === idx;
                        const diagName = box.chan_doan || box.disease_name || box.vietnamese_name || '';
                        const diagLower = diagName.toLowerCase();
                        const isCritical = box.severity === 'critical' || diagLower.includes('thối') || diagLower.includes('sương mai') || diagLower.includes('cháy');
                        const isWhiteOrMildew = diagLower.includes('phấn trắng') || diagLower.includes('rỉ trắng') || diagLower.includes('đốm trắng') || diagLower.includes('white');
                        const isLeafSpot = diagLower.includes('đốm lá') || diagLower.includes('mắt cua') || diagLower.includes('đốm vòng') || diagLower.includes('rỉ sắt');

                        // Màu sắc nổi bật, tương phản sắc nét trên nền lá xanh hoặc nền tối
                        const themeColor = isCritical
                          ? '#ef4444' // Đỏ tươi cho bệnh nặng / thối quả
                          : isWhiteOrMildew
                          ? '#06b6d4' // Neon Cyan rực rỡ tương phản cao trên đốm trắng / phấn trắng lá
                          : isLeafSpot
                          ? '#f59e0b' // Vàng cam hổ phách cho đốm lá
                          : '#10b981'; // Xanh ngọc

                        const themeBg = isHovered
                          ? (isCritical ? 'rgba(239, 68, 68, 0.35)' : isWhiteOrMildew ? 'rgba(6, 182, 212, 0.32)' : 'rgba(245, 158, 11, 0.30)')
                          : (isCritical ? 'rgba(239, 68, 68, 0.14)' : isWhiteOrMildew ? 'rgba(6, 182, 212, 0.12)' : 'rgba(245, 158, 11, 0.14)');

                        // Dynamic Label Placement
                        const labelPos = box.label_position || (ymin < 40 ? 'inside_top_left' : (ymax > 950 ? 'inside_top_left' : 'outside_top_left'));
                        const confPct = typeof (box.do_tin_cay !== undefined ? box.do_tin_cay : box.confidence) === 'number'
                          ? ((box.do_tin_cay || box.confidence) <= 1 ? Math.round((box.do_tin_cay || box.confidence) * 100) : Math.round(box.do_tin_cay || box.confidence))
                          : 88;
                        const tagText = box.label_text || `${diagName || 'Tổn thương'} ${confPct}%`;

                        return (
                          <div
                            key={idx}
                            className={`bbox-box-rect ${isHovered ? 'bbox-hovered' : ''}`}
                            style={{
                              position: 'absolute',
                              top,
                              left,
                              width,
                              height,
                              border: `2px solid ${themeColor}`,
                              backgroundColor: themeBg,
                              boxShadow: isHovered ? `0 0 10px ${themeColor}, inset 0 0 6px ${themeColor}` : '0 1px 4px rgba(0,0,0,0.45)',
                              borderRadius: '4px',
                              pointerEvents: 'auto',
                              cursor: 'pointer',
                              transition: 'all 0.15s ease-in-out',
                              zIndex: isHovered ? 25 : 12,
                              boxSizing: 'border-box'
                            }}
                            onMouseEnter={() => setHoveredBoxIdx(idx)}
                            onMouseLeave={() => setHoveredBoxIdx(null)}
                            title={`Ổ #${idx + 1}: ${tagText} ${box.spatial_anchor ? `[${box.spatial_anchor}]` : ''}`}
                          >
                            <div
                              className="bbox-tag-badge"
                              style={{
                                position: 'absolute',
                                ...(labelPos === 'inside_top_left' ? { top: '3px', left: '3px' } :
                                   labelPos === 'inside_bottom_left' ? { bottom: '3px', left: '3px' } :
                                   { bottom: '100%', left: '-2px', marginBottom: '3px' }),
                                background: themeColor,
                                color: '#ffffff',
                                fontSize: '10.5px',
                                fontWeight: 700,
                                padding: '2px 6px',
                                borderRadius: '4px',
                                whiteSpace: 'nowrap',
                                pointerEvents: 'none',
                                boxShadow: '0 2px 4px rgba(0,0,0,0.4)',
                                lineHeight: '1.2',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '3px'
                              }}
                            >
                              <span>#{idx + 1}</span>
                              <span>{tagText}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Thanh nhãn trạng thái */}
                  <div className="stage-controls-overlay">
                    <span className="stage-watermark-tag">
                      🎯 {((diagnosisData.detections && diagnosisData.detections.length) || (diagnosisData.bounding_boxes && diagnosisData.bounding_boxes.length) || 0) > 0
                        ? `${(diagnosisData.detections || diagnosisData.bounding_boxes).length} vùng tổn thương khoanh vị trí`
                        : (diagnosisData.diagnosis_status === 'uncertain' ? "Chưa xác định rõ (Cần ảnh rõ hơn)" : (diagnosisData.is_healthy ? "Cây trồng khỏe mạnh" : "Thị giác AI"))}
                    </span>
                  </div>
                </div>
              </div>

              {/* Danh sách các ổ bệnh đa vùng được phát hiện hoặc thông báo khỏe mạnh */}
              {(diagnosisData.detections?.length > 0 || diagnosisData.bounding_boxes?.length > 0) ? (
                <div className="lesions-list-card" style={{
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: '10px',
                  padding: '12px',
                  marginTop: '10px',
                  marginBottom: '10px'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                    <span style={{ fontSize: '13px', fontWeight: 600, color: '#334155' }}>
                      🔍 Vết bệnh & tổn thương khoanh vùng ({(diagnosisData.detections || diagnosisData.bounding_boxes).length} vị trí):
                    </span>
                    <span style={{ fontSize: '11px', color: '#64748b' }}>Định vị Object Detection</span>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', maxHeight: '160px', overflowY: 'auto' }}>
                    {(diagnosisData.detections && diagnosisData.detections.length > 0 ? diagnosisData.detections : diagnosisData.bounding_boxes).map((box, idx) => {
                      const isCritical = box.severity === 'critical';
                      const isHovered = hoveredBoxIdx === idx;
                      const confPct = typeof box.confidence === 'number'
                        ? (box.confidence <= 1 ? Math.round(box.confidence * 100) : Math.round(box.confidence))
                        : 88;
                      const tagText = box.label_text || `${box.disease_name || box.chan_doan || box.vietnamese_name || 'Ổ bệnh'} ${confPct}%`;
                      const areaType = box.area_type || (box.label_text && box.label_text.includes('thủng') ? 'Lỗ thủng trên lá' : 'Vết tổn thương');
                      return (
                        <span
                          key={idx}
                          onMouseEnter={() => setHoveredBoxIdx(idx)}
                          onMouseLeave={() => setHoveredBoxIdx(null)}
                          style={{
                            fontSize: '11px',
                            fontWeight: 500,
                            padding: '3px 8px',
                            borderRadius: '6px',
                            border: isHovered ? (isCritical ? '2px solid #ef4444' : '2px solid #f59e0b') : (isCritical ? '1px solid #f87171' : '1px solid #fbbf24'),
                            background: isHovered ? (isCritical ? '#fee2e2' : '#fef3c7') : (isCritical ? '#fef2f2' : '#fffbeb'),
                            color: isCritical ? '#b91c1c' : '#b45309',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            cursor: 'pointer',
                            transform: isHovered ? 'scale(1.04)' : 'none',
                            transition: 'all 0.15s ease'
                          }}
                          title={`Phân loại vùng: ${box.spatial_anchor ? `[${box.spatial_anchor}] ` : ''}${areaType} | Tọa độ: [${box.box_2d ? box.box_2d.join(', ') : ''}] | Vị trí nhãn: ${box.label_position || 'inside_top_left'}`}
                        >
                          <span style={{
                            width: '6px',
                            height: '6px',
                            borderRadius: '50%',
                            background: isCritical ? '#ef4444' : '#f59e0b'
                          }}></span>
                          <strong>#{idx + 1}:</strong> {areaType ? <span style={{ opacity: 0.85 }}>[{areaType}]</span> : null} {tagText}
                        </span>
                      );
                    })}
                  </div>
                </div>
              ) : (
                diagnosisData.is_healthy && (
                  <div className="lesions-list-card" style={{
                    background: '#f0fdf4',
                    border: '1px solid #bbf7d0',
                    borderRadius: '10px',
                    padding: '12px',
                    marginTop: '10px',
                    marginBottom: '10px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    color: '#15803d',
                    fontSize: '13px',
                    fontWeight: 500
                  }}>
                    <span>✅</span>
                    <span>Nông sản sinh trưởng khỏe mạnh, bề mặt bình thường, không ghi nhận vết bệnh tổn thương.</span>
                  </div>
                )
              )}

              {/* Thanh đo độ tin cậy (confidence * 100%) */}
              <div className="confidence-meter-container">
                <div className="meter-header">
                  <span className="meter-title">Độ tin cậy chẩn đoán bệnh:</span>
                  <strong className="meter-value">
                    {getConfidencePercent(diagnosisData.confidence)}%
                  </strong>
                </div>
                <div className="confidence-progress-track">
                  <div
                    className="confidence-progress-bar"
                    style={{ width: `${getConfidencePercent(diagnosisData.confidence)}%` }}
                  ></div>
                </div>

                {(diagnosisData.produce_confidence || diagnosisData.crop_confidence) && (
                  <div style={{ marginTop: "10px" }}>
                    <div className="meter-header">
                      <span className="meter-title">Độ tin cậy nhận diện nông sản:</span>
                      <strong className="meter-value" style={{ color: "#059669" }}>
                        {Math.round((diagnosisData.produce_confidence || diagnosisData.crop_confidence) * 100)}%
                      </strong>
                    </div>
                    <div className="confidence-progress-track">
                      <div
                        className="confidence-progress-bar"
                        style={{
                          width: `${Math.round((diagnosisData.produce_confidence || diagnosisData.crop_confidence) * 100)}%`,
                          background: "linear-gradient(90deg, #10b981, #059669)"
                        }}
                      ></div>
                    </div>
                  </div>
                )}

                <span style={{ fontSize: "11px", color: "#64748b", marginTop: "8px", display: "block", fontStyle: "italic" }}>
                  * Độ tin cậy tính toán theo bằng chứng hình thái và độ khớp triệu chứng, không thay thế xét nghiệm vi sinh phòng thí nghiệm.
                </span>
              </div>

              {/* Trạng thái lưu trữ Quản lý sâu bệnh IPM */}
              <div className="storage-status-card">
                {diagnosisData.savedToPestManagement ? (
                  <div className="storage-badge-synced">
                    <span className="sync-icon">✅</span>
                    <div>
                      <strong>Đã lưu vào danh sách Quản lý Sâu bệnh IPM</strong>
                      <div className="sync-timestamp">
                        {diagnosisData.savedObservation?.bed
                          ? "Đã liên kết và cập nhật trạng thái luống"
                          : "Đã ghi nhận dịch hại (Toàn vườn / Chưa gán luống)"}
                      </div>
                    </div>
                  </div>
                ) : diagnosisData.auto_saved_to_bed ? (
                  <div className="storage-badge-synced">
                    <span className="sync-icon">✅</span>
                    <div>
                      <strong>Đã tự động đồng bộ vào nhật ký luống cây</strong>
                    </div>
                  </div>
                ) : (
                  <div className="storage-badge-unsynced">
                    <span className="sync-icon">ℹ️</span>
                    <div>{diagnosisData.detected ? "Chưa lưu vào hồ sơ dịch hại" : "Cây trồng khỏe mạnh - Không có dịch hại cần lưu"}</div>
                  </div>
                )}
              </div>
            </div>

            {/* Cột 2: Tên bệnh + Huy hiệu trạng thái + Triệu chứng quan sát */}
            <div className="result-right-column">
              {/* Huy hiệu / Badges trạng thái */}
              <div className="result-badges-row">
                {(() => {
                  const s = getSeverityBadge(diagnosisData.severity, {
                    isHealthy: Boolean(diagnosisData.is_healthy),
                    detected: Boolean(diagnosisData.detected),
                    diagnosisStatus: diagnosisData.diagnosis_status || ""
                  });
                  return (
                    <span className={`status-badge ${s.cls}`}>
                      {s.icon} Mức độ: {s.label}
                    </span>
                  );
                })()}

                {(() => {
                  const g = getGrowthStatusBadge(diagnosisData.growth_status, {
                    isHealthy: Boolean(diagnosisData.is_healthy),
                    detected: Boolean(diagnosisData.detected),
                    diagnosisStatus: diagnosisData.diagnosis_status || ""
                  });
                  return (
                    <span className={`status-badge ${g.cls}`}>
                      🌱 Sinh trưởng: {g.label}
                    </span>
                  );
                })()}

                {(() => {
                  const p = getPestStatusBadge(diagnosisData.pest_status, {
                    isHealthy: Boolean(diagnosisData.is_healthy),
                    detected: Boolean(diagnosisData.detected),
                    diagnosisStatus: diagnosisData.diagnosis_status || ""
                  });
                  return (
                    <span className={`status-badge ${p.cls}`}>
                      🐛 Mật độ dịch: {p.label}
                    </span>
                  );
                })()}

                {diagnosisData.diagnosis_status && (
                  <span className="status-badge" style={{
                    background: diagnosisData.diagnosis_status === 'confirmed' ? '#dcfce7' : (diagnosisData.diagnosis_status === 'suspected' ? '#fef3c7' : '#e0e7ff'),
                    color: diagnosisData.diagnosis_status === 'confirmed' ? '#15803d' : (diagnosisData.diagnosis_status === 'suspected' ? '#b45309' : '#3730a3'),
                    border: `1px solid ${diagnosisData.diagnosis_status === 'confirmed' ? '#86efac' : (diagnosisData.diagnosis_status === 'suspected' ? '#fcd34d' : '#a5b4fc')}`,
                    fontWeight: 600
                  }}>
                    {diagnosisData.diagnosis_status === 'confirmed'
                      ? '🎯 Xác thực lâm sàng'
                      : (diagnosisData.diagnosis_status === 'suspected'
                        ? '⚠️ Nghi vấn lâm sàng'
                        : (diagnosisData.diagnosis_status === 'uncertain' || diagnosisData.is_uncertain
                          ? '❓ Không chắc chắn (< 60%)'
                          : '❓ Chưa đủ bằng chứng'))}
                  </span>
                )}
              </div>

              {/* Tên bệnh (disease_name), Tên khoa học (scientific_name) & Tác nhân (pathogen_type) */}
              <div className="disease-headline-box">
                {/* Banner Nông sản & Trạng thái Sức khỏe */}
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px", marginBottom: "12px" }}>
                  <div className="produce-detected-banner" style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "8px",
                    background: "#f0fdf4",
                    border: "1px solid #bbf7d0",
                    borderRadius: "8px",
                    padding: "6px 14px",
                    fontSize: "13px",
                    fontWeight: 600,
                    color: "#15803d",
                  }}>
                    <span>🌾 Nông sản vật chủ: <strong>{diagnosisData.host_plant?.name || diagnosisData.plant_name || diagnosisData.crop_name}</strong></span>
                    <span style={{ color: "#166534" }}>• Bộ phận: <strong>{diagnosisData.host_plant?.part_analyzed || diagnosisData.plant_part || "Quả và Lá"}</strong></span>
                    <span style={{ color: "#15803d", background: "#dcfce7", padding: "2px 8px", borderRadius: "12px", fontSize: "12px" }}>
                      🎯 Nhận diện: {diagnosisData.host_plant?.identification_confidence || Math.round((diagnosisData.produce_confidence || 0.95) * 100)}%
                    </span>
                  </div>

                  {/* Badge Trạng thái Sức khỏe Toàn diện */}
                  <span style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    padding: "6px 12px",
                    borderRadius: "8px",
                    fontSize: "13px",
                    fontWeight: 700,
                    background: (diagnosisData.health_status === "Khỏe mạnh" || diagnosisData.is_healthy) ? "#dcfce7" : "#fee2e2",
                    color: (diagnosisData.health_status === "Khỏe mạnh" || diagnosisData.is_healthy) ? "#166534" : "#991b1b",
                    border: `1px solid ${(diagnosisData.health_status === "Khỏe mạnh" || diagnosisData.is_healthy) ? "#86efac" : "#fca5a5"}`
                  }}>
                    {(diagnosisData.health_status === "Khỏe mạnh" || diagnosisData.is_healthy) ? "✅ Trạng thái: Khỏe mạnh" : "⚠️ Trạng thái: Bất thường / Có triệu chứng hại"}
                  </span>
                </div>

                <h1 className="disease-main-title">
                  {diagnosisData.diagnosis?.primary_issue || diagnosisData.disease_name}
                </h1>

                <div className="disease-meta-line" style={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center" }}>
                  {diagnosisData.diagnosis?.category && (
                    <span className="pathogen-type-badge" style={{
                      fontWeight: 700,
                      background: diagnosisData.diagnosis.category === "Côn trùng gây hại" ? "#fef3c7" :
                                 diagnosisData.diagnosis.category === "Sinh lý / Dinh dưỡng" ? "#e0e7ff" :
                                 diagnosisData.diagnosis.category === "Virus" ? "#fce7f3" : "#fee2e2",
                      color: diagnosisData.diagnosis.category === "Côn trùng gây hại" ? "#92400e" :
                             diagnosisData.diagnosis.category === "Sinh lý / Dinh dưỡng" ? "#3730a3" :
                             diagnosisData.diagnosis.category === "Virus" ? "#831843" : "#991b1b",
                      border: "1px solid currentColor"
                    }}>
                      Phân loại: {diagnosisData.diagnosis.category}
                    </span>
                  )}
                  {diagnosisData.scientific_name && diagnosisData.scientific_name !== "N/A" && (
                    <span className="scientific-name-italic">
                      Tên khoa học: <em>{diagnosisData.scientific_name}</em>
                    </span>
                  )}
                  <span style={{ fontSize: "12px", color: "#64748b" }}>
                    Độ tin cậy: <strong>{diagnosisData.diagnosis?.confidence_score ?? Math.round((diagnosisData.confidence ?? 0) * 100)}%</strong>
                  </span>
                </div>

                {/* Các tác nhân khả dĩ (possible_causes) */}
                {Array.isArray(diagnosisData.diagnosis?.possible_causes) && diagnosisData.diagnosis.possible_causes.length > 0 && (
                  <div style={{
                    marginTop: "10px",
                    padding: "8px 12px",
                    background: "#f8fafc",
                    borderLeft: "4px solid #f59e0b",
                    borderRadius: "4px",
                    fontSize: "12.5px"
                  }}>
                    <div style={{ fontWeight: 600, color: "#b45309", marginBottom: "4px" }}>
                      📌 Các tác nhân & nguyên nhân khả dĩ:
                    </div>
                    <ul style={{ margin: 0, paddingLeft: "18px", color: "#334155" }}>
                      {diagnosisData.diagnosis.possible_causes.map((cause, cIdx) => (
                        <li key={cIdx} style={{ marginBottom: "2px" }}>{cause}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* Danh sách triệu chứng & quan sát chi tiết lâm sàng */}
              <div className="symptoms-section-box">
                <h3 className="section-small-title">
                  🔍 Quan sát chi tiết hình thái & tán lá lâm sàng:
                </h3>
                <ul className="symptoms-checklist">
                  {((diagnosisData.detailed_observations && diagnosisData.detailed_observations.length > 0)
                    ? diagnosisData.detailed_observations
                    : (diagnosisData.symptoms_observed || [])
                  ).map((item, idx) => (
                    <li key={idx} className="symptom-row">
                      <span className="checklist-bullet">✔</span>
                      <span className="symptom-desc-text">{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Biện pháp can thiệp ưu tiên (recommended_actions) */}
              {Array.isArray(diagnosisData.recommended_actions) && diagnosisData.recommended_actions.length > 0 && (
                <div style={{
                  background: "#f0fdf4",
                  border: "1px solid #bbf7d0",
                  borderRadius: "10px",
                  padding: "12px 16px",
                  marginTop: "12px",
                  marginBottom: "12px"
                }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "6px" }}>
                    <span style={{ fontSize: "16px" }}>⚡</span>
                    <strong style={{ fontSize: "13px", color: "#166534" }}>Biện pháp khắc phục & can thiệp ưu tiên:</strong>
                  </div>
                  <ul style={{ margin: 0, paddingLeft: "20px", fontSize: "12.5px", color: "#15803d" }}>
                    {diagnosisData.recommended_actions.map((act, aIdx) => (
                      <li key={aIdx} style={{ marginBottom: "3px" }}>{act}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Danh sách chẩn đoán phân biệt & Các khả năng tương tự (differential_diagnoses) */}
              {Array.isArray(diagnosisData.differential_diagnoses) && diagnosisData.differential_diagnoses.length > 0 && (
                <div className="differential-diagnosis-box" style={{
                  background: "#fffbeb",
                  border: "1px solid #fde68a",
                  borderRadius: "10px",
                  padding: "12px 16px",
                  marginTop: "12px",
                  marginBottom: "12px"
                }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "6px" }}>
                    <span style={{ fontSize: "16px" }}>🩺</span>
                    <strong style={{ fontSize: "13px", color: "#92400e" }}>Chẩn đoán phân biệt & Các khả năng tương tự:</strong>
                  </div>
                  <ul style={{ margin: 0, paddingLeft: "20px", fontSize: "12px", color: "#78350f" }}>
                    {diagnosisData.differential_diagnoses.map((item, idx) => (
                      <li key={idx} style={{ marginBottom: "4px" }}>
                        <strong>{typeof item === 'object' ? item.disease : item}:</strong>{" "}
                        <span>{typeof item === 'object' ? item.reason : "Triệu chứng có độ tương đồng trên cùng loại cây, cần theo dõi thêm."}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Khối hành động vi khí hậu nhà kính (greenhouse_actions) */}
              {diagnosisData.greenhouse_actions && (
                <div className="greenhouse-actions-box">
                  <div className="gh-icon-bubble">🌬️</div>
                  <div className="gh-info-text">
                    <h4>Hành động vi khí hậu nhà kính khuyến nghị:</h4>
                    <p>{diagnosisData.greenhouse_actions}</p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Khối Phác đồ điều trị & Hành động can thiệp (IPM) - 2 Card / Tab so sánh */}
          <div className="ipm-treatment-container">
            <div className="ipm-header-row">
              <div className="ipm-title-wrap">
                <h2>🌿 Phác Đồ Điều Trị & Hành Động Can Thiệp (IPM)</h2>
                <p>So sánh biện pháp kiểm soát sinh học ưu tiên và biện pháp hóa học an toàn</p>
              </div>
              <div className="ipm-view-tabs">
                <button
                  type="button"
                  className={`ipm-tab-toggle ${treatmentTab === "both" ? "active" : ""}`}
                  onClick={() => setTreatmentTab("both")}
                >
                  👁️ Xem cả hai
                </button>
                <button
                  type="button"
                  className={`ipm-tab-toggle ${treatmentTab === "organic" ? "active" : ""}`}
                  onClick={() => setTreatmentTab("organic")}
                >
                  🌱 Sinh học / Hữu cơ
                </button>
                <button
                  type="button"
                  className={`ipm-tab-toggle ${treatmentTab === "chemical" ? "active" : ""}`}
                  onClick={() => setTreatmentTab("chemical")}
                >
                  🧪 Hóa học an toàn
                </button>
              </div>
            </div>

            <div className="treatment-cards-grid">
              {/* Card 1: Biện pháp Sinh học / Hữu cơ (treatment.organic) */}
              <div className={`treatment-card organic-card ${treatmentTab !== "both" && treatmentTab !== "organic" ? "treatment-card-hidden-screen" : ""}`}>
                <div className="card-top-header">
                  <span className="card-icon">🌱</span>
                  <div>
                    <h3>Biện pháp Sinh học / Hữu cơ</h3>
                    <small>Ưu tiên áp dụng - An toàn cho sức khỏe và môi trường</small>
                  </div>
                </div>
                <div className="card-body-text">
                  <p>
                    {diagnosisData.treatment?.organic ||
                      "Cắt tỉa ngay cành lá bệnh đem đốt. Phun dung dịch nano đồng hoặc dầu neem."}
                  </p>
                </div>
                <div className="card-footer-tip">
                  <span>💡 Khuyên dùng:</span> Tác động êm dịu, không cần thời gian cách ly nông sản.
                </div>
              </div>

              {/* Card 2: Biện pháp Hóa học (treatment.chemical) */}
              <div className={`treatment-card chemical-card ${treatmentTab !== "both" && treatmentTab !== "chemical" ? "treatment-card-hidden-screen" : ""}`}>
                <div className="card-top-header">
                  <span className="card-icon">🧪</span>
                  <div>
                    <h3>Biện pháp Hóa học an toàn</h3>
                    <small>Áp dụng khi mật độ lây lan nhanh - Tuân thủ cách ly</small>
                  </div>
                </div>
                <div className="card-body-text">
                  <p>
                    {diagnosisData.treatment?.chemical ||
                      "Phun hoạt chất Metalaxyl, Mancozeb (Ridomil Gold 68WG) hoặc Dimethomorph liều lượng khuyến cáo."}
                  </p>
                </div>
                <div className="card-footer-tip caution-tip">
                  <span>⚠️ Lưu ý an toàn:</span> Phun vào sáng sớm hoặc chiều mát, trang bị đầy đủ bảo hộ.
                </div>
              </div>
            </div>
          </div>

          {/* BẢNG CHÂN TRANG IN ẤN CHÍNH THỨC (CHỈ HIỂN THỊ KHI IN / XUẤT PDF) */}
          <div className="print-report-footer">
            <div className="print-footer-disclaimer">
              <strong>* Khuyến nghị kỹ thuật & Cam kết VietGAP:</strong> Kết quả chẩn đoán và phác đồ điều trị được trích xuất tự động từ Hệ thống Thị giác Máy tính AI Multimodal kết hợp Cơ sở Tri thức Nông nghiệp VietGAP. Đề nghị kỹ thuật viên tuân thủ nghiêm ngặt nguyên tắc <strong>"4 Đúng"</strong> (Đúng thuốc, Đúng liều, Đúng lúc, Đúng cách) trong quản lý dịch hại tổng hợp (IPM) để đảm bảo an toàn nông sản và môi trường sinh thái.
            </div>
            <div className="print-footer-signatures">
              <div className="print-sign-block">
                <div className="sign-role-title">KỸ THUẬT VIÊN VẬN HÀNH</div>
                <div className="sign-hint-text">(Ký, ghi rõ họ tên và xác nhận hiện trường)</div>
                <div className="sign-space-area"></div>
                <div className="sign-name-text">Kỹ thuật viên canh tác</div>
              </div>
              <div className="print-sign-block">
                <div className="sign-role-title">HỆ THỐNG AI & TRUNG TÂM GIÁM ĐỊNH</div>
                <div className="sign-hint-text">(Xác thực chữ ký số điện tử hệ thống)</div>
                <div className="print-stamp-seal">
                  <div className="seal-circle">
                    <span className="seal-top">★ GREENHOUSE OS ★</span>
                    <span className="seal-mid">VIETGAP IPM</span>
                    <span className="seal-bot">CERTIFIED AI</span>
                  </div>
                </div>
                <div className="sign-name-text">Plant Doctor AI Engine v2.4</div>
              </div>
            </div>
          </div>

          {/* Dải nút hành động hoàn tất (chỉ hiện trên màn hình) */}
          <div className="result-bottom-actions">
            <button
              type="button"
              className={`btn-confirm-action ${resolvedStatus ? "btn-confirmed" : ""}`}
              onClick={() => setResolvedStatus(!resolvedStatus)}
            >
              {resolvedStatus ? "✔ Đã xác nhận áp dụng phác đồ xử lý" : "📋 Xác nhận đã áp dụng phác đồ"}
            </button>
            <button
              type="button"
              className="btn-secondary-action"
              onClick={handleReset}
            >
              📷 Chẩn đoán cây trồng khác
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
