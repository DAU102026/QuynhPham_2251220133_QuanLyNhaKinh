import React from "react";

export const ROLE_CONFIG = {
  admin: {
    label: "Quản trị viên (Admin)",
    shortLabel: "Admin",
    icon: "🛡️",
    desc: "Toàn quyền quản trị hệ thống, nhà kính và tài khoản",
    color: "#dc2626",
    bg: "#fee2e2",
    borderColor: "#fca5a5",
  },
  manager: {
    label: "Quản lý (Manager)",
    shortLabel: "Manager",
    icon: "👔",
    desc: "Lập kế hoạch mùa vụ, duyệt thu hoạch, điều phối",
    color: "#2563eb",
    bg: "#dbeafe",
    borderColor: "#93c5fd",
  },
  staff: {
    label: "Nhân viên (Staff)",
    shortLabel: "Staff",
    icon: "👨‍🌾",
    desc: "Ghi nhật ký chăm sóc, bón tưới, sâu bệnh & IoT",
    color: "#059669",
    bg: "#d1fae5",
    borderColor: "#6ee7b7",
  },
  user: {
    label: "Người dùng (User)",
    shortLabel: "User",
    icon: "👤",
    desc: "Tra cứu nguồn gốc nông sản và xem thông tin cá nhân",
    color: "#475569",
    bg: "#f1f5f9",
    borderColor: "#cbd5e1",
  },
};

/**
 * Component Dropdown Vai trò & Phân quyền hợp nhất (Single Field & Dropdown)
 * Thay thế cấu trúc cũ (1 static badge + 1 select) thành 1 dropdown badge duy nhất.
 */
export default function RoleSelectDropdown({
  value = "user",
  onChange,
  isMe = false,
  disabled = false,
  className = "",
  style = {},
}) {
  const currentRole = ROLE_CONFIG[value] || ROLE_CONFIG.user;
  const isReadOnly = disabled || isMe;

  // Nếu là chính tài khoản đang đăng nhập hoặc bị disable: Hiển thị badge tĩnh
  if (isReadOnly) {
    return (
      <div
        className={`role-badge-container ${className}`}
        style={{ display: "inline-flex", alignItems: "center", gap: "6px", ...style }}
      >
        <span
          className="role-badge-static"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "5px",
            fontSize: "12px",
            fontWeight: 600,
            padding: "4px 10px",
            borderRadius: "9999px",
            background: currentRole.bg,
            color: currentRole.color,
            border: `1px solid ${currentRole.borderColor}`,
            userSelect: "none",
          }}
          title={isMe ? "Tài khoản của bạn (không thể tự đổi vai trò)" : currentRole.desc}
        >
          <span>{currentRole.icon}</span>
          <span>{currentRole.shortLabel}</span>
        </span>
        {isMe && (
          <span
            style={{
              fontSize: "10px",
              fontWeight: 700,
              background: "#dcfce7",
              color: "#166534",
              padding: "1px 6px",
              borderRadius: "10px",
            }}
          >
            Bạn
          </span>
        )}
      </div>
    );
  }

  // Dropdown Badge tương tác: Hiển thị giá trị trực tiếp tại cùng 1 field
  return (
    <div
      className={`role-select-wrapper ${className}`}
      style={{
        position: "relative",
        display: "inline-flex",
        alignItems: "center",
        ...style,
      }}
      title="Nhấp để thay đổi vai trò phân quyền"
    >
      <select
        value={value}
        onChange={(e) => onChange && onChange(e.target.value)}
        className="role-select-pill"
        style={{
          display: "inline-flex",
          alignItems: "center",
          appearance: "none",
          WebkitAppearance: "none",
          MozAppearance: "none",
          background: currentRole.bg,
          color: currentRole.color,
          border: `1.5px solid ${currentRole.borderColor}`,
          padding: "4px 26px 4px 10px",
          borderRadius: "9999px",
          fontSize: "12px",
          fontWeight: 600,
          cursor: "pointer",
          outline: "none",
          transition: "all 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
          fontFamily: "inherit",
          lineHeight: "1.4",
        }}
      >
        <option value="admin">🛡️ Admin (Quản trị viên)</option>
        <option value="manager">👔 Manager (Quản lý)</option>
        <option value="staff">👨‍🌾 Staff (Nhân viên)</option>
        <option value="user">👤 User (Người dùng)</option>
      </select>

      {/* Chevron Icon nhỏ gọn ở mép phải */}
      <span
        className="role-select-chevron"
        style={{
          position: "absolute",
          right: "8px",
          pointerEvents: "none",
          display: "flex",
          alignItems: "center",
          color: currentRole.color,
          opacity: 0.85,
        }}
      >
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </span>
    </div>
  );
}
