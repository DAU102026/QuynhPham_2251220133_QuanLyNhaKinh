import { useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { User, KeyRound, LayoutDashboard, LogOut, ArrowRight, QrCode } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import usePermission from "../hooks/usePermission";
import "./CustomerLayout.css";

export default function CustomerNavbar() {
  const { user, isAuthenticated, logout } = useAuth();
  const { isStaffOrHigher, role } = usePermission();
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const handleLogout = () => {
    setUserMenuOpen(false);
    logout();
  };

  // Hiển thị tên gọn gàng nếu user.name là email
  const displayName = (() => {
    if (!user?.name) return "Tài khoản";
    if (user.name.includes("@")) return user.name.split("@")[0];
    return user.name;
  })();

  return (
    <header className="customer-navbar">
      <div className="cust-nav-container">
        {/* Brand Logo & Name */}
        <Link to="/" className="cust-brand" onClick={() => setMobileNavOpen(false)}>
          <div className="cust-brand-logo">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" />
              <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
            </svg>
          </div>
          <div className="cust-brand-text">
            <span className="cust-brand-title">GREENHOUSE</span>
            <span className="cust-brand-subtitle">Nông Sản Sạch Nhà Kính</span>
          </div>
        </Link>

        {/* Mobile Toggle Button */}
        <button
          type="button"
          className="cust-mobile-toggle"
          onClick={() => setMobileNavOpen(!mobileNavOpen)}
          aria-label="Menu"
        >
          {mobileNavOpen ? "✕" : "☰"}
        </button>

        {/* Navigation Links - Single-line, No wrapping */}
        <nav className={`cust-nav-menu ${mobileNavOpen ? "open" : ""}`} onClick={() => setMobileNavOpen(false)}>
          <NavLink end to="/" className={({ isActive }) => `cust-nav-link ${isActive ? "active" : ""}`}>
            Trang Chủ
          </NavLink>
          <NavLink to="/about" className={({ isActive }) => `cust-nav-link ${isActive ? "active" : ""}`}>
            Giới Thiệu
          </NavLink>
          <NavLink to="/traceability" className={({ isActive }) => `cust-nav-link ${isActive ? "active" : ""}`}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}>
              <QrCode size={15} strokeWidth={2.2} />
              <span>Sản Phẩm &amp; Mã QR</span>
            </span>
          </NavLink>
          <NavLink to="/contact" className={({ isActive }) => `cust-nav-link ${isActive ? "active" : ""}`}>
            Liên Hệ
          </NavLink>
          {!isAuthenticated && (
            <NavLink to="/login?mode=register" className="cust-nav-link cust-nav-mobile-only">
              Đăng Ký Tài Khoản
            </NavLink>
          )}
        </nav>

        {/* Right Action Buttons */}
        <div className="cust-nav-actions">
          {/* Nút vào Trang Quản Trị dành cho Admin / Manager / Staff */}
          {isAuthenticated && isStaffOrHigher && (
            <Link to="/workspace" className="cust-btn-workspace" title="Chuyển đến Không gian Quản trị Nhà kính">
              <LayoutDashboard size={14} strokeWidth={2} />
              <span>Quản Trị</span>
              <ArrowRight size={12} strokeWidth={2} />
            </Link>
          )}

          {/* User Auth Section */}
          {isAuthenticated ? (
            <div className="cust-user-dropdown-wrapper">
              <button
                type="button"
                className="cust-user-avatar-btn"
                onClick={() => setUserMenuOpen(!userMenuOpen)}
              >
                {user?.image ? (
                  <img src={user.image} alt={displayName} className="cust-avatar-img" />
                ) : (
                  <span className="cust-avatar-char">{displayName[0]?.toUpperCase() || "U"}</span>
                )}
                <span className="cust-user-name">{displayName}</span>
                <span className="cust-arrow">▾</span>
              </button>

              {userMenuOpen && (
                <div className="cust-user-dropdown-panel" onMouseLeave={() => setUserMenuOpen(false)}>
                  <div className="cust-dropdown-header">
                    <strong>{user?.name || displayName}</strong>
                    <small>{user?.email}</small>
                    <span className="cust-role-tag">
                      {role === "admin" ? "Quản trị viên" : role === "manager" ? "Quản lý" : role === "staff" ? "Kỹ thuật viên" : "Khách hàng"}
                    </span>
                  </div>
                  <div className="cust-dropdown-divider" />
                  <Link to="/profile" className="cust-dropdown-item" onClick={() => setUserMenuOpen(false)}>
                    <User size={15} strokeWidth={2} />
                    <span>Hồ sơ cá nhân</span>
                  </Link>
                  <Link to="/profile?tab=password" className="cust-dropdown-item" onClick={() => setUserMenuOpen(false)}>
                    <KeyRound size={15} strokeWidth={2} />
                    <span>Đổi mật khẩu</span>
                  </Link>
                  {isStaffOrHigher && (
                    <Link to="/workspace" className="cust-dropdown-item cust-item-admin" onClick={() => setUserMenuOpen(false)}>
                      <LayoutDashboard size={15} strokeWidth={2} />
                      <span>Vào Farm Workspace</span>
                    </Link>
                  )}
                  <div className="cust-dropdown-divider" />
                  <button type="button" className="cust-dropdown-item cust-item-logout" onClick={handleLogout}>
                    <LogOut size={15} strokeWidth={2} />
                    <span>Đăng xuất</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="cust-auth-links">
              <Link to="/login" className="cust-btn-login">
                Đăng Nhập
              </Link>
              <Link to="/login?mode=register" className="cust-btn-register">
                Đăng Ký
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
