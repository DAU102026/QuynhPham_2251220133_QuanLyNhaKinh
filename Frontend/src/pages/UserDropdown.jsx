import { useState, useEffect, useRef, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import { User, KeyRound, LogOut } from "lucide-react";
import api from "../api/client";

const ROLE_LABEL = {
  admin: "Quản trị viên",
  manager: "Quản lý",
  staff: "Nhân viên",
  user: "Người dùng",
};

export default function UserDropdown({ onLogout }) {
  const [open, setOpen] = useState(false);
  const [user, setUser] = useState(null);
  const panelRef = useRef(null);
  const navigate = useNavigate();

  const fetchMe = useCallback(async () => {
    try {
      const res = await api.get("/user/profile");
      setUser(res.data.user);
    } catch {
      /* bỏ qua */
    }
  }, []);

  useEffect(() => {
    fetchMe();
    const handleProfileUpdate = (e) => {
      if (e.detail) {
        setUser(e.detail);
      } else {
        fetchMe();
      }
    };
    window.addEventListener("user-profile-updated", handleProfileUpdate);
    return () => window.removeEventListener("user-profile-updated", handleProfileUpdate);
  }, [fetchMe]);

  // Đóng dropdown khi click ngoài
  useEffect(() => {
    const handler = (e) => {
      if (panelRef.current && !panelRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const initial = user?.name?.charAt(0)?.toUpperCase() ?? "U";

  return (
    <div className="user-dropdown-wrapper" ref={panelRef}>
      {/* Avatar button */}
      <button
        type="button"
        className="user-avatar-btn"
        onClick={() => setOpen((v) => !v)}
        title="Hồ sơ cá nhân"
        aria-label="Hồ sơ cá nhân"
      >
        {user?.image ? (
          <img src={user.image} alt={user.name} className="user-avatar-img" />
        ) : (
          <span className="avatar">{initial}</span>
        )}
      </button>

      {/* Dropdown panel */}
      {open && (
        <div className="user-dropdown-panel">
          {/* Header: avatar + info */}
          <div className="udp-header">
            <div className="udp-avatar">
              {user?.image ? (
                <img src={user.image} alt={user.name} className="user-avatar-img udp-avatar-img" />
              ) : (
                <span className="avatar udp-avatar-letter">{initial}</span>
              )}
            </div>
            <div className="udp-info">
              <strong className="udp-name">{user?.name ?? "—"}</strong>
              <span className="udp-email">{user?.email ?? "—"}</span>
              {user?.role && (
                <span className="udp-role-badge">
                  {ROLE_LABEL[user.role] ?? user.role}
                </span>
              )}
            </div>
          </div>

          <div className="udp-divider" />

          {/* Menu items */}
          <nav className="udp-menu">
            <Link
              to="/profile"
              className="udp-menu-item"
              onClick={() => setOpen(false)}
            >
              <User size={16} strokeWidth={2} className="udp-menu-icon" />
              <span>Xem hồ sơ cá nhân</span>
            </Link>
            <Link
              to="/profile?tab=password"
              className="udp-menu-item"
              onClick={() => setOpen(false)}
            >
              <KeyRound size={16} strokeWidth={2} className="udp-menu-icon" />
              <span>Đổi mật khẩu</span>
            </Link>
          </nav>

          <div className="udp-divider" />

          <button
            type="button"
            className="udp-logout-btn"
            onClick={() => {
              setOpen(false);
              onLogout();
            }}
          >
            <LogOut size={16} strokeWidth={2} className="udp-menu-icon" />
            <span>Đăng xuất</span>
          </button>
        </div>
      )}
    </div>
  );
}

