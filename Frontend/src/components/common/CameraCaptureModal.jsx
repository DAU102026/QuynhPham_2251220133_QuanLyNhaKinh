import React, { useState, useEffect, useRef } from "react";
import "./CameraCaptureModal.css";

export default function CameraCaptureModal({ isOpen, onClose, onCapture }) {
  const [stream, setStream] = useState(null);
  const [devices, setDevices] = useState([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState("");
  const [facingMode, setFacingMode] = useState("environment"); // "environment" (sau) hoặc "user" (trước)
  const [error, setError] = useState("");
  const [snapshotUrl, setSnapshotUrl] = useState(null);
  const [snapshotBlob, setSnapshotBlob] = useState(null);
  const [flashOn, setFlashOn] = useState(false);

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const fallbackInputRef = useRef(null);

  // Khởi động Camera khi modal mở
  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      setSnapshotUrl(null);
      setSnapshotBlob(null);
      setError("");
      return;
    }

    startCamera();

    return () => {
      stopCamera();
    };
  }, [isOpen, selectedDeviceId, facingMode]);

  // Lắng nghe phím ESC để đóng
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape" && isOpen) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  const stopCamera = () => {
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      setStream(null);
    }
  };

  const startCamera = async () => {
    stopCamera();
    setError("");

    try {
      // Liệt kê các camera có sẵn
      if (navigator.mediaDevices?.enumerateDevices) {
        const allDevices = await navigator.mediaDevices.enumerateDevices();
        const videoInputs = allDevices.filter((d) => d.kind === "videoinput");
        setDevices(videoInputs);
      }

      const constraints = {
        video: selectedDeviceId
          ? { deviceId: { exact: selectedDeviceId } }
          : {
              facingMode: { ideal: facingMode },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
        audio: false,
      };

      const mediaStream = await navigator.mediaDevices.getUserMedia(constraints);
      setStream(mediaStream);

      if (videoRef.current) {
        videoRef.current.srcObject = mediaStream;
        videoRef.current.play().catch((e) => console.warn("Video play error:", e));
      }
    } catch (err) {
      console.warn("Lỗi truy cập camera:", err);
      if (err.name === "NotAllowedError" || err.name === "PermissionDeniedError") {
        setError("Trình duyệt chưa được cấp quyền truy cập Camera. Vui lòng cho phép quyền trong cài đặt trình duyệt hoặc sử dụng nút chụp bên dưới.");
      } else if (err.name === "NotFoundError" || err.name === "DevicesNotFoundError") {
        setError("Không tìm thấy thiết bị Camera trên máy này.");
      } else {
        setError("Không thể khởi động camera trực tiếp. Bạn có thể sử dụng camera gốc của máy.");
      }
    }
  };

  // Đổi chiều camera (trước / sau)
  const toggleFacingMode = () => {
    setSelectedDeviceId("");
    setFacingMode((prev) => (prev === "environment" ? "user" : "environment"));
  };

  // Chụp ảnh từ khung hình video
  const takeSnapshot = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;

    // Flash effect
    setFlashOn(true);
    setTimeout(() => setFlashOn(false), 150);

    const w = video.videoWidth || 640;
    const h = video.videoHeight || 480;

    canvas.width = w;
    canvas.height = h;

    const ctx = canvas.getContext("2d");
    ctx.drawImage(video, 0, 0, w, h);

    canvas.toBlob(
      (blob) => {
        if (blob) {
          setSnapshotBlob(blob);
          const preview = URL.createObjectURL(blob);
          setSnapshotUrl(preview);
        }
      },
      "image/jpeg",
      0.92
    );
  };

  // Chụp lại
  const retakeSnapshot = () => {
    if (snapshotUrl) {
      URL.revokeObjectURL(snapshotUrl);
    }
    setSnapshotUrl(null);
    setSnapshotBlob(null);
  };

  // Xác nhận dùng ảnh đã chụp
  const confirmSnapshot = () => {
    if (!snapshotBlob) return;
    const file = new File(
      [snapshotBlob],
      `crop_photo_${Date.now()}.jpg`,
      { type: "image/jpeg" }
    );
    onCapture(file);
    onClose();
  };

  // Fallback chọn ảnh/chụp từ input native camera
  const handleFallbackNative = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      onCapture(file);
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <div className="camera-modal-overlay" onClick={onClose}>
      <div
        className="camera-modal-container"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        {/* Header */}
        <div className="camera-modal-header">
          <div className="camera-header-info">
            <span className="camera-header-badge">LIVE CAMERA</span>
            <h3>Chụp Ảnh Thực Địa Cây Trồng</h3>
          </div>
          <button
            type="button"
            className="camera-modal-close"
            onClick={onClose}
            title="Đóng (Esc)"
          >
            ✕
          </button>
        </div>

        {/* Viewport */}
        <div className="camera-viewport-wrap">
          {flashOn && <div className="camera-flash-overlay" />}

          {/* Khi chưa chụp: Hiện Video stream */}
          {!snapshotUrl && (
            <>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`camera-video-stream ${facingMode === "user" ? "mirror-video" : ""}`}
              />

              {/* Khung hướng ngắm chụp */}
              <div className="camera-target-crosshairs">
                <div className="crosshair-corner top-left" />
                <div className="crosshair-corner top-right" />
                <div className="crosshair-corner bottom-left" />
                <div className="crosshair-corner bottom-right" />
                <span className="camera-target-hint">Hướng camera về tán lá hoặc ổ dịch bệnh</span>
              </div>
            </>
          )}

          {/* Khi đã chụp: Hiện ảnh tĩnh để người dùng xem lại */}
          {snapshotUrl && (
            <div className="camera-snapshot-preview">
              <img src={snapshotUrl} alt="Ảnh chụp thực địa" className="snapshot-img" />
              <div className="snapshot-badge">✓ Đã chụp thành công</div>
            </div>
          )}

          {/* Thông báo lỗi nếu camera bị chặn */}
          {error && !snapshotUrl && (
            <div className="camera-error-banner">
              <div className="error-icon">📷⚠️</div>
              <p>{error}</p>
              <button
                type="button"
                className="btn-use-native-camera"
                onClick={() => fallbackInputRef.current?.click()}
              >
                📸 Mở Camera Thiết Bị / Thư Viện
              </button>
            </div>
          )}

          {/* Canvas ẩn để trích xuất ảnh */}
          <canvas ref={canvasRef} style={{ display: "none" }} />

          {/* Input native fallback cho điện thoại */}
          <input
            type="file"
            ref={fallbackInputRef}
            accept="image/*"
            capture="environment"
            style={{ display: "none" }}
            onChange={handleFallbackNative}
          />
        </div>

        {/* Footer Controls */}
        <div className="camera-modal-footer">
          {!snapshotUrl ? (
            <div className="camera-live-controls">
              {devices.length > 1 && (
                <button
                  type="button"
                  className="btn-switch-camera"
                  onClick={toggleFacingMode}
                  title="Đổi camera trước / sau"
                >
                  🔄 Đổi Camera
                </button>
              )}

              <button
                type="button"
                className="btn-shutter"
                onClick={takeSnapshot}
                title="Bấm để chụp ảnh"
              >
                <div className="shutter-inner" />
              </button>

              <button
                type="button"
                className="btn-native-shutter-opt"
                onClick={() => fallbackInputRef.current?.click()}
                title="Chụp bằng ứng dụng máy ảnh gốc của máy"
              >
                📱 Máy ảnh gốc
              </button>
            </div>
          ) : (
            <div className="camera-review-controls">
              <button
                type="button"
                className="btn-retake"
                onClick={retakeSnapshot}
              >
                🔄 Chụp lại
              </button>
              <button
                type="button"
                className="btn-confirm-snapshot"
                onClick={confirmSnapshot}
              >
                ✓ Sử dụng ảnh này để AI phân tích
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
