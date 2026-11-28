import React from "react";

/**
 * ErrorBoundary - Bắt mọi lỗi render của React và hiển thị card báo lỗi thân thiện,
 * tuyệt đối ngăn chặn hiện tượng White Screen of Death (màn hình trắng xóa).
 * Tự động phát hiện lỗi tải module chunk cũ sau khi deploy và tự động reload trang.
 */
export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error("[REACT ERROR BOUNDARY CAUGHT ERROR]:", error, errorInfo);
    this.setState({ errorInfo });

    // Kiểm tra nếu lỗi do phiên bản chunk JS/CSS cũ sau khi deploy
    const errorMsg = String(error?.message || error || "");
    const isChunkError =
      errorMsg.includes("Failed to fetch dynamically imported module") ||
      errorMsg.includes("Importing a module script failed") ||
      errorMsg.includes("error loading dynamically imported module") ||
      errorMsg.includes("Unable to preload CSS");

    if (isChunkError) {
      const reloadKey = "chunk_reload_lock";
      if (!sessionStorage.getItem(reloadKey)) {
        sessionStorage.setItem(reloadKey, "true");
        console.warn("[ErrorBoundary] Phát hiện module chunk cũ sau deploy, tự động reload trang ngay...");
        window.location.reload();
      }
    }
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null, errorInfo: null });
    if (this.props.onReset) {
      this.props.onReset();
    }
  };

  handleHardReload = () => {
    sessionStorage.removeItem("chunk_reload_lock");
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback({ error: this.state.error, reset: this.handleReset });
      }

      const errorMsg = String(this.state.error?.message || this.state.error || "");
      const isChunkError =
        errorMsg.includes("Failed to fetch dynamically imported module") ||
        errorMsg.includes("Importing a module script failed") ||
        errorMsg.includes("error loading dynamically imported module");

      return (
        <div
          style={{
            padding: "24px 30px",
            background: isChunkError ? "#eff6ff" : "#fef2f2",
            border: isChunkError ? "2px solid #bfdbfe" : "2px solid #fecaca",
            borderRadius: "14px",
            margin: "24px auto",
            maxWidth: "850px",
            color: isChunkError ? "#1e40af" : "#991b1b",
            boxShadow: isChunkError
              ? "0 10px 25px rgba(59, 130, 246, 0.1)"
              : "0 10px 25px rgba(239, 68, 68, 0.1)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "12px" }}>
            <span style={{ fontSize: "26px" }}>{isChunkError ? "🚀" : "⚠️"}</span>
            <h3 style={{ margin: 0, fontSize: "18px", fontWeight: "700" }}>
              {isChunkError
                ? "Đã có bản cập nhật hệ thống mới!"
                : this.props.title || "Lỗi hiển thị trang phân hệ quản trị"}
            </h3>
          </div>
          <p
            style={{
              margin: "0 0 12px 0",
              fontSize: "14px",
              color: isChunkError ? "#1d4ed8" : "#b91c1c",
              fontWeight: "600",
            }}
          >
            {isChunkError
              ? "Hệ thống vừa phát hành phiên bản mới. Trình duyệt đang giữ bộ nhớ đệm cũ. Vui lòng bấm 'Cập nhật trang web' bên dưới."
              : errorMsg}
          </p>
          {!isChunkError && this.state.error?.stack && (
            <pre
              style={{
                background: "#ffffff",
                padding: "14px",
                borderRadius: "8px",
                border: "1px solid #fee2e2",
                fontSize: "12px",
                overflowX: "auto",
                color: "#334155",
                maxHeight: "220px",
                lineHeight: "1.5",
              }}
            >
              {this.state.error.stack}
            </pre>
          )}
          <div style={{ marginTop: "16px", display: "flex", gap: "12px" }}>
            <button
              type="button"
              onClick={this.handleHardReload}
              style={{
                padding: "10px 20px",
                background: isChunkError ? "#2563eb" : "#dc2626",
                color: "#ffffff",
                border: "none",
                borderRadius: "8px",
                fontWeight: "700",
                fontSize: "13px",
                cursor: "pointer",
                boxShadow: "0 2px 4px rgba(0,0,0,0.1)",
              }}
            >
              🔄 {isChunkError ? "Cập nhật trang web" : "Tải lại trang web"}
            </button>
            {!isChunkError && (
              <button
                type="button"
                onClick={this.handleReset}
                style={{
                  padding: "10px 18px",
                  background: "#ffffff",
                  color: "#475569",
                  border: "1px solid #cbd5e1",
                  borderRadius: "8px",
                  fontWeight: "600",
                  fontSize: "13px",
                  cursor: "pointer",
                }}
              >
                Thử lại
              </button>
            )}
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
