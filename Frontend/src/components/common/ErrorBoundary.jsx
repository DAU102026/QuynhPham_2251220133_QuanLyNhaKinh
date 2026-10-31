import React from "react";

/**
 * ErrorBoundary - Bắt mọi lỗi render của React và hiển thị card báo lỗi thân thiện,
 * tuyệt đối ngăn chặn hiện tượng White Screen of Death (màn hình trắng xóa).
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
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null, errorInfo: null });
    if (this.props.onReset) {
      this.props.onReset();
    }
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback({ error: this.state.error, reset: this.handleReset });
      }

      return (
        <div
          style={{
            padding: "24px 30px",
            background: "#fef2f2",
            border: "2px solid #fecaca",
            borderRadius: "14px",
            margin: "24px auto",
            maxWidth: "850px",
            color: "#991b1b",
            boxShadow: "0 10px 25px rgba(239, 68, 68, 0.1)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "12px" }}>
            <span style={{ fontSize: "26px" }}>⚠️</span>
            <h3 style={{ margin: 0, fontSize: "18px", fontWeight: "700" }}>
              {this.props.title || "Đã xảy ra lỗi khi hiển thị phân hệ báo cáo"}
            </h3>
          </div>
          <p style={{ margin: "0 0 12px 0", fontSize: "14px", color: "#b91c1c", fontWeight: "600" }}>
            {String(this.state.error?.message || this.state.error)}
          </p>
          {this.state.error?.stack && (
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
              onClick={this.handleReset}
              style={{
                padding: "10px 18px",
                background: "#dc2626",
                color: "#ffffff",
                border: "none",
                borderRadius: "8px",
                fontWeight: "700",
                fontSize: "13px",
                cursor: "pointer",
              }}
            >
              🔄 Thử lại
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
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
              Tải lại trang web
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
