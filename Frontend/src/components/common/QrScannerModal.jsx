import React, { useEffect, useRef, useState, useCallback } from "react";
import { Html5Qrcode } from "html5-qrcode";
import jsQR from "jsqr";
import api from "../../api/client";

/**
 * Trích xuất mã định danh sạch nếu nội dung quét được là URL, chuỗi JSON hoặc tham số code
 */
export const extractCleanCode = (raw) => {
  if (!raw || typeof raw !== "string") return "";
  let text = raw.trim();

  // 1. Nếu là chuỗi JSON (ví dụ nhãn QR chứa metadata JSON)
  try {
    if (text.startsWith("{") && text.endsWith("}")) {
      const parsed = JSON.parse(text);
      if (parsed.batchCode) return parsed.batchCode.trim();
      if (parsed.code) return parsed.code.trim();
      if (parsed.id) return parsed.id.trim();
      if (parsed._id) return parsed._id.trim();
      if (parsed.cropCycleId) return parsed.cropCycleId.trim();
    }
  } catch (e) {
    // Không phải JSON, tiếp tục
  }

  // 2. Nếu là URL (ví dụ https://greenhouse.vn/traceability?code=BATCH-...)
  try {
    if (text.startsWith("http://") || text.startsWith("https://")) {
      const url = new URL(text);
      if (url.searchParams.has("code")) {
        return url.searchParams.get("code").trim();
      }
      if (url.searchParams.has("id")) {
        return url.searchParams.get("id").trim();
      }
      if (url.searchParams.has("batch")) {
        return url.searchParams.get("batch").trim();
      }
      const parts = url.pathname.split("/").filter(Boolean);
      if (parts.length > 0) {
        return parts[parts.length - 1].trim();
      }
    } else if (text.includes("?code=") || text.includes("&code=")) {
      const match = text.match(/[?&]code=([^&]+)/);
      if (match && match[1]) {
        return decodeURIComponent(match[1]).trim();
      }
    }
  } catch (e) {
    // Không phải URL chuẩn
  }

  return text;
};

// Đọc hình ảnh từ File object
const loadImageFromFile = (file) => {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = (e) => {
      URL.revokeObjectURL(url);
      reject(e);
    };
    img.src = url;
  });
};

// Cấp 1: Giải mã bằng BarcodeDetector gốc của trình duyệt (Chrome / Edge / Opera / Android)
const decodeWithBarcodeDetector = async (img) => {
  if (typeof window !== "undefined" && "BarcodeDetector" in window) {
    try {
      const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
      const barcodes = await detector.detect(img);
      if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
        return barcodes[0].rawValue;
      }
    } catch (e) {
      console.warn("BarcodeDetector native error:", e);
    }
  }
  return null;
};

// Cấp 2: Giải mã bằng jsQR với xử lý đa tỉ lệ & ngưỡng nhị phân tương phản cao
const decodeWithJsQR = (img) => {
  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;

    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (!w || !h) return null;

    // Lần 1: Kích thước gốc
    canvas.width = w;
    canvas.height = h;
    ctx.drawImage(img, 0, 0, w, h);
    let imageData = ctx.getImageData(0, 0, w, h);
    let code = jsQR(imageData.data, w, h, { inversionAttempts: "attemptBoth" });
    if (code?.data) return code.data;

    // Lần 2: Downscale nếu ảnh chụp điện thoại quá lớn (>1200px)
    const targetScales = [1200, 800, 600];
    for (const tw of targetScales) {
      if (w > tw + 100) {
        const th = Math.round((h * tw) / w);
        canvas.width = tw;
        canvas.height = th;
        ctx.drawImage(img, 0, 0, tw, th);
        imageData = ctx.getImageData(0, 0, tw, th);
        code = jsQR(imageData.data, tw, th, { inversionAttempts: "attemptBoth" });
        if (code?.data) return code.data;
      }
    }

    // Lần 3: Xử lý tăng cường độ tương phản nhị phân (Binarization) cho ảnh tối/mờ
    const cw = Math.min(w, 800);
    const ch = Math.round((h * cw) / w);
    canvas.width = cw;
    canvas.height = ch;
    ctx.drawImage(img, 0, 0, cw, ch);
    imageData = ctx.getImageData(0, 0, cw, ch);
    const d = imageData.data;
    for (let i = 0; i < d.length; i += 4) {
      const gray = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const val = gray > 128 ? 255 : 0;
      d[i] = val;
      d[i + 1] = val;
      d[i + 2] = val;
    }
    ctx.putImageData(imageData, 0, 0);
    code = jsQR(imageData.data, cw, ch, { inversionAttempts: "attemptBoth" });
    if (code?.data) return code.data;
  } catch (err) {
    console.warn("jsQR engine error:", err);
  }
  return null;
};

// Cấp 3: Backend OpenCV QR Engine (fallback tự động khi client chưa nhận diện được)
const decodeWithBackend = async (file) => {
  try {
    const formData = new FormData();
    formData.append("file", file);
    const res = await api.post("/qr/decode-image", formData, {
      headers: { "Content-Type": "multipart/form-data" },
      timeout: 8000,
    });
    if (res.data?.success && res.data?.code) {
      return res.data.code;
    }
  } catch (err) {
    console.warn("Backend OpenCV decode error:", err);
  }
  return null;
};

export default function QrScannerModal({
  isOpen,
  onClose,
  onScan,
  onScanSuccess,
}) {
  const [activeTab, setActiveTab] = useState("camera"); // "camera" | "upload"
  const [cameras, setCameras] = useState([]);
  const [selectedCameraId, setSelectedCameraId] = useState("");
  const [cameraError, setCameraError] = useState("");
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [scanning, setScanning] = useState(false);

  const [uploadError, setUploadError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [previewUrl, setPreviewUrl] = useState("");

  const scannerRef = useRef(null);
  const fileInputRef = useRef(null);
  const isMountedRef = useRef(true);

  // Âm thanh bip nhẹ khi nhận diện thành công
  const playBeep = () => {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(988, ctx.currentTime); // 988Hz (B5)
      gain.gain.setValueAtTime(0.18, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.14);
    } catch (e) {
      // Bỏ qua nếu browser chặn AudioContext tự động
    }
  };

  // Kích hoạt kết quả thành công cho cả prop onScan và onScanSuccess
  const handleDecoded = useCallback(
    (decodedText) => {
      playBeep();
      stopCamera();
      const cleanCode = extractCleanCode(decodedText);
      const callback = onScan || onScanSuccess;
      if (callback) {
        callback(cleanCode || decodedText);
      }
      if (onClose) {
        onClose();
      }
    },
    [onScan, onScanSuccess, onClose]
  );

  // Khởi động Camera
  const startCamera = async (cameraId) => {
    setCameraError("");
    setPermissionDenied(false);
    setScanning(true);

    try {
      // Kiểm tra hỗ trợ MediaDevices trên trình duyệt
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError(
          "Trình duyệt hiện tại không hỗ trợ truy cập Camera trực tiếp. Vui lòng sử dụng tính năng 'Tải ảnh tem QR' hoặc truy cập qua HTTPS."
        );
        setScanning(false);
        return;
      }

      // Lấy danh sách camera
      let deviceList = cameras;
      if (deviceList.length === 0) {
        try {
          const devices = await Html5Qrcode.getCameras();
          if (devices && devices.length > 0) {
            setCameras(devices);
            deviceList = devices;
            // Ưu tiên camera sau (back / environment)
            const backCam = devices.find((d) => {
              const label = (d.label || "").toLowerCase();
              return (
                label.includes("back") ||
                label.includes("rear") ||
                label.includes("environment")
              );
            });
            const chosenId = cameraId || (backCam ? backCam.id : devices[0].id);
            setSelectedCameraId(chosenId);
            cameraId = chosenId;
          } else {
            setCameraError(
              "Không tìm thấy thiết bị Camera trên máy này. Bạn có thể dùng tính năng 'Tải ảnh tem QR'."
            );
            setScanning(false);
            return;
          }
        } catch (camErr) {
          console.warn("Html5Qrcode.getCameras error:", camErr);
          setPermissionDenied(true);
          setCameraError(
            "Trình duyệt chưa được cấp quyền truy cập Camera. Vui lòng bấm vào biểu tượng 🔒 hoặc 📹 trên thanh địa chỉ URL để BẬT Camera."
          );
          setScanning(false);
          return;
        }
      }

      const targetCamera = cameraId || selectedCameraId || deviceList[0]?.id;
      if (!targetCamera) {
        setCameraError("Không xác định được thiết bị Camera.");
        setScanning(false);
        return;
      }

      // Dừng camera cũ nếu đang chạy
      if (scannerRef.current) {
        try {
          if (scannerRef.current.isScanning) {
            await scannerRef.current.stop();
          }
          await scannerRef.current.clear();
        } catch (e) {
          // ignore
        }
      }

      const scanner = new Html5Qrcode("qr-camera-viewport");
      scannerRef.current = scanner;

      await scanner.start(
        targetCamera,
        {
          fps: 15,
          qrbox: { width: 250, height: 250 },
          aspectRatio: 1.0,
        },
        (decodedText) => {
          handleDecoded(decodedText);
        },
        () => {
          // Frame scan callback: ignore until QR found
        }
      );
    } catch (err) {
      console.warn("Camera start failed:", err);
      const msg = String(err?.message || err).toLowerCase();
      if (msg.includes("permission") || msg.includes("notallowederror")) {
        setPermissionDenied(true);
        setCameraError(
          "Quyền truy cập Camera bị từ chối. Hãy mở thanh địa chỉ trình duyệt, chọn Cho phép (Allow) Camera rồi bấm Thử lại."
        );
      } else if (msg.includes("notfounderror")) {
        setCameraError(
          "Không tìm thấy Camera kết nối. Vui lòng chuyển sang tab 'Tải ảnh tem QR'."
        );
      } else {
        setCameraError(
          "Không thể kích hoạt Camera trực tiếp. Vui lòng kiểm tra quyền Camera hoặc dùng tính năng 'Tải ảnh tem QR'."
        );
      }
      setScanning(false);
    }
  };

  const stopCamera = async () => {
    if (scannerRef.current) {
      try {
        if (scannerRef.current.isScanning) {
          await scannerRef.current.stop();
        }
        await scannerRef.current.clear();
      } catch (err) {
        // ignore
      }
      scannerRef.current = null;
    }
    if (isMountedRef.current) {
      setScanning(false);
    }
  };

  useEffect(() => {
    isMountedRef.current = true;
    if (isOpen && activeTab === "camera") {
      const timer = setTimeout(() => {
        startCamera();
      }, 200);
      return () => {
        clearTimeout(timer);
        stopCamera();
      };
    } else {
      stopCamera();
    }
    return () => {
      isMountedRef.current = false;
      stopCamera();
    };
  }, [isOpen, activeTab]);

  // Đổi Camera nếu có nhiều webcam
  const handleCameraChange = async (e) => {
    const newId = e.target.value;
    setSelectedCameraId(newId);
    await stopCamera();
    startCamera(newId);
  };

  // Xử lý giải mã ảnh file (Đa tầng: BarcodeDetector -> jsQR -> OpenCV Backend)
  const processImageFile = async (file) => {
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setUploadError("Vui lòng chọn đúng tệp hình ảnh (PNG, JPG, WEBP).");
      return;
    }

    setUploading(true);
    setUploadError("");

    // Tạo preview
    const previewObjUrl = URL.createObjectURL(file);
    setPreviewUrl(previewObjUrl);

    try {
      let loadedImg = null;
      try {
        loadedImg = await loadImageFromFile(file);

        // 1. Native BarcodeDetector
        const code1 = await decodeWithBarcodeDetector(loadedImg.img);
        if (code1) {
          handleDecoded(code1);
          return;
        }

        // 2. jsQR (Đa độ phân giải & cân bằng nhị phân)
        const code2 = decodeWithJsQR(loadedImg.img);
        if (code2) {
          handleDecoded(code2);
          return;
        }
      } catch (loadErr) {
        console.warn("Client image load error:", loadErr);
      } finally {
        if (loadedImg?.url) {
          URL.revokeObjectURL(loadedImg.url);
        }
      }

      // 3. Html5Qrcode Scanner File
      try {
        const dummyEl = document.getElementById("qr-hidden-file-decoder");
        if (dummyEl) {
          const html5Qr = new Html5Qrcode("qr-hidden-file-decoder");
          const code3 = await html5Qr.scanFile(file, false);
          html5Qr.clear();
          if (code3) {
            handleDecoded(code3);
            return;
          }
        }
      } catch (e) {
        // ignore
      }

      // 4. Backend OpenCV QR Engine
      const code4 = await decodeWithBackend(file);
      if (code4) {
        handleDecoded(code4);
        return;
      }

      setUploadError(
        "Không tìm thấy mã QR trong bức ảnh này. Vui lòng chụp rõ nét hơn, crop gần mã QR hoặc chọn ảnh khác."
      );
    } catch (err) {
      console.error("Decode error:", err);
      setUploadError("Lỗi trong quá trình giải mã ảnh QR. Vui lòng thử lại.");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  // Lắng nghe sự kiện Paste (Ctrl+V) khi modal đang mở
  useEffect(() => {
    if (!isOpen) return;

    const handlePaste = (e) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type && item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            setActiveTab("upload");
            processImageFile(file);
            break;
          }
        }
      }
    };

    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [isOpen]);

  // Dọn dẹp previewUrl
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  if (!isOpen) return null;

  return (
    <div className="qr-modal-overlay" onClick={onClose}>
      <div className="qr-modal-card" onClick={(e) => e.stopPropagation()}>
        {/* HEADER */}
        <div className="qr-modal-header">
          <div className="qr-modal-title-wrap">
            <span className="qr-modal-badge">SMART TRACEABILITY</span>
            <h2>Quét Mã QR Truy Xuất Nguồn Gốc</h2>
          </div>
          <button
            type="button"
            className="qr-modal-close"
            onClick={onClose}
            title="Đóng modal"
          >
            ✕
          </button>
        </div>

        {/* TAB SWITCHER */}
        <div className="qr-tab-nav">
          <button
            type="button"
            className={`qr-tab-btn ${activeTab === "camera" ? "active" : ""}`}
            onClick={() => {
              setActiveTab("camera");
              setUploadError("");
            }}
          >
            📷 Quét bằng Camera trực tiếp
          </button>
          <button
            type="button"
            className={`qr-tab-btn ${activeTab === "upload" ? "active" : ""}`}
            onClick={() => {
              setActiveTab("upload");
              stopCamera();
            }}
          >
            🖼️ Tải ảnh tem QR từ máy
          </button>
        </div>

        {/* TAB 1: CAMERA */}
        {activeTab === "camera" && (
          <div className="qr-camera-section">
            {cameras.length > 1 && (
              <div className="qr-camera-selector">
                <label>Chọn Camera:</label>
                <select value={selectedCameraId} onChange={handleCameraChange}>
                  {cameras.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label || `Camera ${c.id.slice(0, 8)}`}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Viewport luôn được giữ trong DOM để Html5Qrcode có thể bind lại khi Thử lại */}
            <div
              className="qr-viewport-wrapper"
              style={{ display: cameraError ? "none" : "block" }}
            >
              <div id="qr-camera-viewport" className="qr-camera-viewport" />
              <div className="qr-scan-guide-overlay">
                <div className="qr-laser-line" />
                <div className="qr-corner top-left" />
                <div className="qr-corner top-right" />
                <div className="qr-corner bottom-left" />
                <div className="qr-corner bottom-right" />
              </div>
            </div>

            {/* Vùng hiển thị lỗi Camera */}
            {cameraError && (
              <div className="qr-error-box" style={{ width: "100%", flexDirection: "column", alignItems: "flex-start" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", width: "100%" }}>
                  <span className="qr-error-icon">⚠️</span>
                  <span style={{ fontWeight: 600 }}>Không thể mở Camera</span>
                  <button
                    type="button"
                    className="qr-retry-btn"
                    onClick={() => startCamera(selectedCameraId)}
                  >
                    Thử lại
                  </button>
                </div>
                <p style={{ margin: "6px 0 0", fontSize: "12px", color: "#7f1d1d" }}>
                  {cameraError}
                </p>

                {permissionDenied && (
                  <div className="qr-permission-guide">
                    <strong>💡 Hướng dẫn cấp quyền Camera:</strong>
                    <ol style={{ margin: "4px 0 0", paddingLeft: "18px", fontSize: "11.5px", lineHeight: "1.6" }}>
                      <li>Bấm biểu tượng <strong>🔒 (hoặc 📷 gạch chéo)</strong> ở thanh địa chỉ URL trình duyệt.</li>
                      <li>Chuyển mục <strong>Camera</strong> sang <strong>Cho phép (Allow)</strong>.</li>
                      <li>Bấm nút <strong>"Thử lại"</strong> hoặc chuyển sang tab <strong>"Tải ảnh tem QR"</strong>.</li>
                    </ol>
                  </div>
                )}

                <button
                  type="button"
                  style={{
                    marginTop: "10px",
                    padding: "6px 14px",
                    background: "#065f46",
                    color: "#fff",
                    border: "none",
                    borderRadius: "6px",
                    fontSize: "12px",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                  onClick={() => setActiveTab("upload")}
                >
                  🖼️ Chuyển sang Tải ảnh tem QR
                </button>
              </div>
            )}

            {!cameraError && (
              <p className="qr-viewport-hint">
                Hướng camera về phía mã QR trên tem nhãn bao bì sản phẩm nông sản sạch để tự động nhận diện.
              </p>
            )}
          </div>
        )}

        {/* TAB 2: UPLOAD */}
        {activeTab === "upload" && (
          <div className="qr-upload-section">
            <div
              className={`qr-dropzone ${isDragging ? "dragging" : ""}`}
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const file = e.dataTransfer.files?.[0];
                if (file) processImageFile(file);
              }}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                style={{ display: "none" }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) processImageFile(file);
                }}
              />
              <div className="qr-drop-icon">📤</div>
              <h3>Chọn, kéo thả ảnh hoặc dán ảnh tem QR (Ctrl+V)</h3>
              <p className="muted" style={{ fontSize: "12px", color: "#64748b" }}>
                Hỗ trợ ảnh chụp nhãn dán, file PNG, JPG, WEBP, ảnh chụp màn hình
              </p>

              {previewUrl && (
                <div className="qr-preview-box">
                  <img src={previewUrl} alt="Preview" className="qr-preview-thumb" />
                  <span style={{ fontSize: "12px", color: "#334155", fontWeight: 600 }}>
                    {uploading ? "Đang quét mã QR bằng AI & OpenCV..." : "Đã chọn ảnh"}
                  </span>
                </div>
              )}

              <button
                type="button"
                className="qr-browse-btn"
                disabled={uploading}
                onClick={(e) => {
                  e.stopPropagation();
                  fileInputRef.current?.click();
                }}
              >
                {uploading ? "⏳ Đang giải mã QR..." : "📁 Chọn ảnh từ thiết bị"}
              </button>
            </div>

            {uploadError && (
              <div className="qr-error-box">
                <span className="qr-error-icon">⚠️</span>
                <p>{uploadError}</p>
              </div>
            )}

            <div id="qr-hidden-file-decoder" style={{ width: "1px", height: "1px", opacity: 0, pointerEvents: "none" }} />
          </div>
        )}

        {/* CHIPS THỬ NGHIỆM NHANH DÀNH CHO TESTER / NGƯỜI DÙNG */}
        <div style={{ padding: "0 24px 16px" }}>
          <div className="qr-sample-section">
            <span className="qr-sample-label">
              🧪 Thử nghiệm nhanh với mã nông sản mẫu:
            </span>
            <div className="qr-sample-chips">
              <button
                type="button"
                className="qr-sample-chip"
                onClick={() => handleDecoded("BATCH-CUA-2026-001")}
                title="Dưa leo baby VietGAP - Lô 2026-001"
              >
                🥒 BATCH-CUA-2026-001
              </button>
              <button
                type="button"
                className="qr-sample-chip"
                onClick={() => handleDecoded("BATCH-DUA-2026-002")}
                title="Dưa lưới hoàng kim - Lô 2026-002"
              >
                🍈 BATCH-DUA-2026-002
              </button>
              <button
                type="button"
                className="qr-sample-chip"
                onClick={() => handleDecoded("BATCH-DAUTAY-2026-003")}
                title="Dâu tây giống Nhật - Lô 2026-003"
              >
                🍓 BATCH-DAUTAY-2026-003
              </button>
            </div>
          </div>
        </div>

        {/* MODAL FOOTER */}
        <div className="qr-modal-footer">
          <span className="qr-footer-security">
            🔒 Bảo chứng mã hóa SHA-256 & Smart Contract Blockchain
          </span>
          <button type="button" className="qr-btn-cancel" onClick={onClose}>
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
}
