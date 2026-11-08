import { useEffect, useRef, useState } from "react";
import { Html5Qrcode } from "html5-qrcode";
import { X, Camera, RefreshCw } from "lucide-react";

export default function QrScannerModal({ isOpen, onClose, onScanSuccess }) {
  const [errorMsg, setErrorMsg] = useState("");
  const [isScanning, setIsScanning] = useState(false);
  const scannerRef = useRef(null);
  const regionId = "qr-reader-viewport";

  useEffect(() => {
    if (!isOpen) {
      if (scannerRef.current) {
        scannerRef.current
          .stop()
          .catch(() => {})
          .then(() => {
            scannerRef.current = null;
            setIsScanning(false);
          });
      }
      return;
    }

    const timer = setTimeout(() => {
      const html5QrCode = new Html5Qrcode(regionId);
      scannerRef.current = html5QrCode;

      html5QrCode
        .start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 250, height: 250 } },
          (decodedText) => {
            onScanSuccess?.(decodedText);
            onClose();
          },
          () => {}
        )
        .then(() => setIsScanning(true))
        .catch((err) => {
          setErrorMsg("Không thể truy cập camera hoặc quyền bị từ chối.");
        });
    }, 300);

    return () => {
      clearTimeout(timer);
      if (scannerRef.current) {
        scannerRef.current.stop().catch(() => {}).then(() => {
          scannerRef.current = null;
          setIsScanning(false);
        });
      }
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-container qr-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="flex items-center gap-2">
            <Camera className="w-5 h-5 text-emerald-600" />
            <h3 className="text-lg font-semibold text-gray-800">Quét mã QR nông trại</h3>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-gray-100 rounded-full">
            <X className="w-5 h-5 text-gray-500" />
          </button>
        </div>
        <div className="modal-body p-4 flex flex-col items-center">
          <div
            id={regionId}
            style={{ width: "100%", maxWidth: "320px", minHeight: "260px" }}
            className="rounded-lg overflow-hidden border border-gray-200"
          />
          {errorMsg && <p className="text-red-500 text-sm mt-3">{errorMsg}</p>}
          <p className="text-gray-500 text-xs mt-3 text-center">
            Di chuyển camera lại gần mã QR của Luống hoặc Vụ mùa để tra cứu tự động.
          </p>
        </div>
      </div>
    </div>
  );
}
