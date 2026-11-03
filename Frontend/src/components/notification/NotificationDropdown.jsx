import React, { useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { CheckCheck, AlertTriangle, Sprout, X, Volume2, VolumeX } from "lucide-react";

const TYPE_CONFIG = {
  care: {
    icon: "💧",
    label: "Chăm sóc",
    color: "#2563eb",
    bg: "#eff6ff",
    borderColor: "#bfdbfe",
    path: "/care",
  },
  crop_cycle: {
    icon: "🌱",
    label: "Vụ mùa & Giống",
    color: "#059669",
    bg: "#ecfdf5",
    borderColor: "#a7f3d0",
    path: "/crop-cycles",
  },
  seed_batch: {
    icon: "🌾",
    label: "Lô hạt giống",
    color: "#16a34a",
    bg: "#f0fdf4",
    borderColor: "#bbf7d0",
    path: "/crop-cycles",
  },
  greenhouse: {
    icon: "🏡",
    label: "Nhà kính & Luống",
    color: "#0d9488",
    bg: "#f0fdfa",
    borderColor: "#99f6e4",
    path: "/greenhouses",
  },
  pest: {
    icon: "🚨",
    label: "Sâu bệnh",
    color: "#dc2626",
    bg: "#fef2f2",
    borderColor: "#fecaca",
    path: "/care",
  },
  sensor_alert: {
    icon: "♨️",
    label: "Cảnh báo IoT",
    color: "#ea580c",
    bg: "#fff7ed",
    borderColor: "#fed7aa",
    path: "/environment",
  },
  harvest: {
    icon: "📦",
    label: "Thu hoạch & Kho",
    color: "#d97706",
    bg: "#fffbeb",
    borderColor: "#fde68a",
    path: "/products",
  },
  user_role: {
    icon: "👥",
    label: "Phân quyền",
    color: "#7c3aed",
    bg: "#faf5ff",
    borderColor: "#e9d5ff",
    path: "/users",
  },
  system: {
    icon: "📌",
    label: "Hệ thống",
    color: "#475569",
    bg: "#f8fafc",
    borderColor: "#e2e8f0",
    path: "/",
  },
};

const CARE_TASK_CONFIG = {
  phun_thuoc: {
    icon: "🧴",
    label: "Phun thuốc / Vi sinh",
    color: "#7e22ce",
    bg: "#faf5ff",
    borderColor: "#e9d5ff",
    path: "/care",
  },
  bon_phan: {
    icon: "🧪",
    label: "Bón phân / Dinh dưỡng",
    color: "#b45309",
    bg: "#fffbeb",
    borderColor: "#fde68a",
    path: "/care",
  },
  tuoi_nuoc: {
    icon: "💧",
    label: "Tưới nước",
    color: "#2563eb",
    bg: "#eff6ff",
    borderColor: "#bfdbfe",
    path: "/care",
  },
  tia_canh: {
    icon: "✂️",
    label: "Tỉa cành / chồi",
    color: "#e11d48",
    bg: "#fff1f2",
    borderColor: "#fecdd3",
    path: "/care",
  },
  lam_gian: {
    icon: "🎋",
    label: "Làm giàn leo",
    color: "#16a34a",
    bg: "#f0fdf4",
    borderColor: "#bbf7d0",
    path: "/care",
  },
  ve_sinh: {
    icon: "🧹",
    label: "Vệ sinh & Chuẩn bị luống",
    color: "#0d9488",
    bg: "#f0fdfa",
    borderColor: "#99f6e4",
    path: "/care",
  },
  kiem_tra: {
    icon: "🔍",
    label: "Kiểm tra sinh trưởng",
    color: "#0284c7",
    bg: "#f0f9ff",
    borderColor: "#bae6fd",
    path: "/care",
  },
  khac: {
    icon: "⚙️",
    label: "Hoạt động canh tác",
    color: "#475569",
    bg: "#f1f5f9",
    borderColor: "#cbd5e1",
    path: "/care",
  },
};

export function getNotificationStyle(n) {
  if (!n) return TYPE_CONFIG.system;

  if (n.type === "care") {
    if (n.taskType && CARE_TASK_CONFIG[n.taskType] && n.taskType !== "khac") {
      return CARE_TASK_CONFIG[n.taskType];
    }
    const text = `${n.title || ""} ${n.message || ""}`.toLowerCase();
    if (/phun|thuốc|diệt nấm|trừ sâu|sinh học|neem|trichoderma|bvtv|bảo vệ thực vật/.test(text)) {
      return CARE_TASK_CONFIG.phun_thuoc;
    }
    if (/bón|phân|dinh dưỡng|fertigation|npk|vi lượng|canxi/.test(text)) {
      return CARE_TASK_CONFIG.bon_phan;
    }
    if (/tỉa|cắt|chồi|nhánh|lá già/.test(text)) {
      return CARE_TASK_CONFIG.tia_canh;
    }
    if (/giàn|quấn|cố định|kẹp/.test(text)) {
      return CARE_TASK_CONFIG.lam_gian;
    }
    if (/vệ sinh|khởi tạo|chuẩn bị|làm đất|giá thể|dọn/.test(text)) {
      return CARE_TASK_CONFIG.ve_sinh;
    }
    if (/kiểm tra|soi|đo|ph|ec|giám sát/.test(text)) {
      return CARE_TASK_CONFIG.kiem_tra;
    }
    if (/tưới|nước|ẩm|drip/.test(text)) {
      return CARE_TASK_CONFIG.tuoi_nuoc;
    }
    return CARE_TASK_CONFIG.khac;
  }

  return TYPE_CONFIG[n.type] || TYPE_CONFIG.system;
}

export function formatRelativeTime(dateStr) {
  if (!dateStr) return "Vừa xong";
  let parseStr = dateStr;
  if (typeof dateStr === "string" && dateStr.includes("T") && !dateStr.endsWith("Z") && !/[+-]\d{2}:\d{2}$/.test(dateStr)) {
    parseStr = dateStr + "Z";
  }
  const now = Date.now();
  const date = new Date(parseStr).getTime();
  const diffSec = Math.floor((now - date) / 1000);

  if (diffSec < 45 || diffSec < 0) return "Vừa xong";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} phút trước`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} giờ trước`;
  if (diffSec < 172800) {
    const d = new Date(parseStr);
    const time = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    return `Hôm qua lúc ${time}`;
  }
  const d = new Date(parseStr);
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
}

export default function NotificationDropdown({
  notifications = [],
  unreadCount = 0,
  loading = false,
  soundEnabled = true,
  onToggleSound,
  onMarkAllRead,
  onMarkOneRead,
  onClose,
}) {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState("all");

  // Lọc thông báo theo Tab
  const filteredNotifications = useMemo(() => {
    if (activeTab === "unread") {
      return notifications.filter((n) => !n.isRead);
    }
    if (activeTab === "alert") {
      return notifications.filter((n) => n.type === "sensor_alert" || n.type === "pest");
    }
    if (activeTab === "farming") {
      return notifications.filter(
        (n) =>
          n.type === "care" ||
          n.type === "crop_cycle" ||
          n.type === "harvest" ||
          n.type === "seed_batch" ||
          n.type === "greenhouse"
      );
    }
    return notifications;
  }, [notifications, activeTab]);

  const handleItemClick = (n) => {
    // 1. Đánh dấu đã đọc nếu chưa đọc
    if (!n.isRead && onMarkOneRead) {
      onMarkOneRead(n._id);
    }

    // 2. Đóng dropdown
    if (onClose) onClose();

    // 3. Tự động điều hướng đến đúng trang nghiệp vụ
    const typeCfg = TYPE_CONFIG[n.type] || TYPE_CONFIG.system;
    navigate(typeCfg.path);
  };

  return (
    <div className="notif-dropdown-card">
      {/* ── HEADER ── */}
      <div className="notif-card-header">
        <div style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: 0, flex: 1 }}>
          <strong className="notif-card-title">Thông báo hệ thống</strong>
          {unreadCount > 0 && (
            <span className="notif-header-unread-badge">
              {unreadCount} mới
            </span>
          )}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 }}>
          {/* NÚT BẬT / TẮT ÂM THANH THÔNG BÁO (TC-NOTIF-AUDIO-001) */}
          <button
            type="button"
            className={`notif-sound-toggle-btn ${soundEnabled ? "sound-on" : "sound-off"}`}
            onClick={onToggleSound}
            title={soundEnabled ? "Tắt âm thanh thông báo" : "Bật âm thanh thông báo"}
            aria-label={soundEnabled ? "Tắt âm thanh thông báo" : "Bật âm thanh thông báo"}
            style={{ display: "inline-flex", alignItems: "center", justifyContent: "center" }}
          >
            {soundEnabled ? (
              <Volume2 size={15} strokeWidth={2} />
            ) : (
              <VolumeX size={15} strokeWidth={2} />
            )}
          </button>

          {unreadCount > 0 && (
            <button
              type="button"
              className="notif-header-mark-all"
              onClick={onMarkAllRead}
              title="Đánh dấu tất cả là đã đọc"
              style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}
            >
              <CheckCheck size={14} strokeWidth={2} />
              <span>Đã đọc</span>
            </button>
          )}
          <button
            type="button"
            className="notif-close-btn"
            onClick={onClose}
            title="Đóng thông báo"
            aria-label="Đóng"
            style={{ display: "inline-flex", alignItems: "center", justifyContent: "center" }}
          >
            <X size={15} strokeWidth={2} />
          </button>
        </div>
      </div>

      {/* ── TABS BỘ LỌC ── */}
      <div className="notif-filter-tabs">
        <button
          type="button"
          className={`notif-tab-btn ${activeTab === "all" ? "active" : ""}`}
          onClick={() => setActiveTab("all")}
        >
          Tất cả
        </button>
        <button
          type="button"
          className={`notif-tab-btn ${activeTab === "unread" ? "active" : ""}`}
          onClick={() => setActiveTab("unread")}
        >
          Chưa đọc ({unreadCount})
        </button>
        <button
          type="button"
          className={`notif-tab-btn ${activeTab === "alert" ? "active" : ""}`}
          onClick={() => setActiveTab("alert")}
          style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}
        >
          <AlertTriangle size={13} strokeWidth={2} />
          <span>Cảnh báo</span>
        </button>
        <button
          type="button"
          className={`notif-tab-btn ${activeTab === "farming" ? "active" : ""}`}
          onClick={() => setActiveTab("farming")}
          style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}
        >
          <Sprout size={13} strokeWidth={2} />
          <span>Canh tác</span>
        </button>
      </div>

      {/* ── DANH SÁCH MỤC THÔNG BÁO ── */}
      <div className="notif-scroll-list">
        {loading && notifications.length === 0 ? (
          <div className="notif-empty-state">
            <span className="loader-ring" style={{ width: "22px", height: "22px" }} />
            <p>Đang đồng bộ thông báo...</p>
          </div>
        ) : filteredNotifications.length === 0 ? (
          <div className="notif-empty-state">
            <span style={{ fontSize: "28px" }}>🔕</span>
            <p>Không có thông báo nào trong mục này</p>
          </div>
        ) : (
          filteredNotifications.map((n) => {
            const cfg = getNotificationStyle(n);
            const isUnread = !n.isRead;

            return (
              <div
                key={n._id}
                className={`notif-item-row ${isUnread ? "unread" : ""}`}
                onClick={() => handleItemClick(n)}
              >
                {/* Icon phân loại theo màu */}
                <div
                  className="notif-icon-box"
                  style={{
                    backgroundColor: cfg.bg,
                    color: cfg.color,
                    borderColor: cfg.borderColor,
                  }}
                >
                  {cfg.icon}
                </div>

                {/* Nội dung thông báo */}
                <div className="notif-content-box">
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px" }}>
                    <span className="notif-item-title">{n.title || cfg.label}</span>
                    <span className="notif-item-time">{formatRelativeTime(n.createdAt)}</span>
                  </div>
                  <p className="notif-item-message">{n.message}</p>
                </div>

                {/* Chấm tròn xanh báo chưa đọc */}
                {isUnread && <span className="notif-unread-dot" title="Chưa đọc" />}
              </div>
            );
          })
        )}
      </div>

      {/* ── FOOTER ── */}
      <div className="notif-card-footer">
        <button
          type="button"
          className="notif-footer-link"
          onClick={() => {
            if (onClose) onClose();
            if (activeTab === "alert") {
              navigate("/environment");
            } else {
              navigate("/care");
            }
          }}
        >
          {activeTab === "alert"
            ? "Xem lịch sử cảnh báo vi khí hậu & IoT →"
            : "Xem toàn bộ nhật ký chăm sóc & hoạt động canh tác →"}
        </button>
      </div>
    </div>
  );
}
