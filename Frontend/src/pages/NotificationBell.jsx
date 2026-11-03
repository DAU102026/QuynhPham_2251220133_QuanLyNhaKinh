import { useState, useEffect, useRef, useCallback } from "react";
import { io } from "socket.io-client";
import { Bell } from "lucide-react";
import api from "../api/client";
import NotificationDropdown from "../components/notification/NotificationDropdown";

/**
 * Trích xuất khóa lưu cài đặt âm thanh thông báo theo từng người dùng (TC-NOTIF-AUDIO-004)
 */
const getSoundStorageKey = () => {
  try {
    const u = JSON.parse(localStorage.getItem("user") || "{}");
    const uid = u._id || u.id || u.email || "guest";
    return `gh_notification_sound_enabled_${uid}`;
  } catch {
    return "gh_notification_sound_enabled_default";
  }
};

export default function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [hasNewAlert, setHasNewAlert] = useState(false);
  const [urgentAlarm, setUrgentAlarm] = useState(null);
  const panelRef = useRef(null);
  const audioCtxRef = useRef(null);
  const token = localStorage.getItem("accessToken");

  // Quản lý trạng thái Bật / Tắt âm thanh thông báo (TC-NOTIF-AUDIO-001 -> 007)
  const [soundEnabled, setSoundEnabled] = useState(() => {
    try {
      const key = getSoundStorageKey();
      const val = localStorage.getItem(key);
      if (val === null) return true; // Mặc định hệ thống là BẬT âm thanh
      return val === "true";
    } catch {
      return true;
    }
  });

  // Luôn đồng bộ ref để các event callback Socket.IO nhận được trạng thái mới nhất
  const soundEnabledRef = useRef(soundEnabled);
  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  // Bộ nhớ đệm lưu danh sách ID thông báo đã phát chuông (TC-NOTIF-AUDIO-006, TC-NOTIF-AUDIO-007)
  const playedNotificationIdsRef = useRef(new Set());
  const lastSoundTimeRef = useRef(0);

  // Xử lý bật/tắt âm thanh và lưu trữ dài hạn (TC-NOTIF-AUDIO-004)
  const handleToggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      try {
        const key = getSoundStorageKey();
        localStorage.setItem(key, String(next));
      } catch (e) {
        console.warn("Lưu cài đặt âm thanh thông báo thất bại:", e);
      }
      return next;
    });
  }, []);

  // Mở khóa AudioContext khi người dùng click/chạm vào màn hình lần đầu
  useEffect(() => {
    const unlockAudio = () => {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtx();
      }
      if (audioCtxRef.current.state === "suspended") {
        audioCtxRef.current.resume();
      }
    };
    window.addEventListener("click", unlockAudio, { once: true });
    window.addEventListener("keydown", unlockAudio, { once: true });
    return () => {
      window.removeEventListener("click", unlockAudio);
      window.removeEventListener("keydown", unlockAudio);
    };
  }, []);

  // Phát âm thanh chuông báo động tổng hợp (Web Audio API)
  const playChimeSound = useCallback(() => {
    // TC-NOTIF-AUDIO-002: Khi âm thanh bị tắt, tuyệt đối không phát âm thanh
    if (!soundEnabledRef.current) return;

    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = audioCtxRef.current || new AudioCtx();
      audioCtxRef.current = ctx;

      const playNotes = () => {
        const notes = [659.25, 880, 1108.73, 1318.51]; // Mi -> La -> Đô# -> Mi cao (tiếng chuông rõ, vang)
        const startTime = ctx.currentTime;
        notes.forEach((freq, i) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(freq, startTime + i * 0.15);
          gain.gain.setValueAtTime(0.4, startTime + i * 0.15);
          gain.gain.exponentialRampToValueAtTime(0.001, startTime + i * 0.15 + 0.45);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(startTime + i * 0.15);
          osc.stop(startTime + i * 0.15 + 0.45);
        });
      };

      if (ctx.state === "suspended") {
        ctx.resume().then(playNotes).catch(playNotes);
      } else {
        playNotes();
      }
    } catch (e) {
      console.warn("Chime sound warning:", e);
    }
  }, []);

  // Hàm phát âm thanh thông báo có kiểm tra trạng thái và chống lặp (TC-NOTIF-AUDIO-002, 003, 007)
  const triggerNotificationSound = useCallback((notifId) => {
    // 1. Kiểm tra trạng thái âm thanh
    if (!soundEnabledRef.current) return;

    // 2. Chống phát trùng lặp cho cùng một ID thông báo (TC-NOTIF-AUDIO-007)
    if (notifId) {
      if (playedNotificationIdsRef.current.has(notifId)) {
        return;
      }
      playedNotificationIdsRef.current.add(notifId);
      // Giới hạn tối đa 300 IDs để giải phóng bộ nhớ
      if (playedNotificationIdsRef.current.size > 300) {
        const first = playedNotificationIdsRef.current.values().next().value;
        playedNotificationIdsRef.current.delete(first);
      }
    }

    // 3. Giới hạn tần suất phát (tối đa 1 lần mỗi 800ms)
    const now = Date.now();
    if (now - lastSoundTimeRef.current < 800) return;
    lastSoundTimeRef.current = now;

    // 4. Phát âm thanh
    playChimeSound();
  }, [playChimeSound]);

  // Kích hoạt Desktop Notification nếu trình duyệt cho phép
  const showDesktopNotification = useCallback((title, body) => {
    if (!("Notification" in window)) return;
    if (Notification.permission === "granted") {
      new Notification(title, { body, icon: "/favicon.ico" });
    } else if (Notification.permission !== "denied") {
      Notification.requestPermission().then((perm) => {
        if (perm === "granted") {
          new Notification(title, { body, icon: "/favicon.ico" });
        }
      });
    }
  }, []);

  // Fetch danh sách thông báo & số lượng chưa đọc từ API (chạy ngầm silent)
  const fetchNotifications = useCallback(async (isInitial = false) => {
    const currentToken = localStorage.getItem("accessToken");
    if (!currentToken || currentToken === "null" || currentToken === "undefined") {
      setNotifications([]);
      setUnreadCount(0);
      return;
    }

    // Kiểm tra tính hợp lệ & thời hạn token (exp) trước khi gửi
    try {
      const parts = currentToken.split(".");
      if (parts.length === 3) {
        const payload = JSON.parse(atob(parts[1]));
        if (payload.exp && payload.exp * 1000 < Date.now()) {
          // Token đã hết hạn -> Không gửi request với token hỏng
          return;
        }
      }
    } catch (e) {
      // ignore
    }

    try {
      if (isInitial) setLoading(true);
      const res = await api.get("/notification/my?limit=30", { silent: true });
      const data = res.data?.data || [];
      // Đánh dấu các thông báo đã tồn tại để không bao giờ phát âm thanh hàng loạt cho thông báo cũ (TC-NOTIF-AUDIO-006)
      data.forEach((n) => {
        if (n._id) playedNotificationIdsRef.current.add(n._id);
      });
      setNotifications(data);
      setUnreadCount(typeof res.data?.unreadCount === "number" ? res.data.unreadCount : data.filter((n) => !n.isRead).length);
    } catch {
      // bỏ qua lỗi im lặng
    } finally {
      if (isInitial) setLoading(false);
    }
  }, []);

  // Lắng nghe sự kiện đăng nhập / đăng xuất để đồng bộ danh sách thông báo và cấu hình âm thanh
  useEffect(() => {
    const handleAuthChange = () => {
      fetchNotifications(false);
      try {
        const key = getSoundStorageKey();
        const val = localStorage.getItem(key);
        setSoundEnabled(val === null ? true : val === "true");
      } catch {}
    };
    window.addEventListener("auth-change", handleAuthChange);
    return () => window.removeEventListener("auth-change", handleAuthChange);
  }, [fetchNotifications]);


  // Kết nối Socket.IO Real-time & Polling 60s dự phòng
  useEffect(() => {
    fetchNotifications(true);

    // Xin quyền Desktop Notification sớm
    if ("Notification" in window && Notification.permission === "default") {
      Notification.requestPermission().catch(() => {});
    }

    // 1. Khởi tạo kết nối Socket.IO
    let socket;
    try {
      const socketUrl =
        import.meta.env.VITE_SOCKET_URL ||
        (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
          ? "http://127.0.0.1:8020"
          : window.location.origin);
      socket = io(socketUrl, {
        withCredentials: true,
        transports: ["websocket", "polling"],
      });

      // Lắng nghe sự kiện thông báo mới thông thường
      socket.on("new_notification", (newNotif) => {
        if (!newNotif) return;

        // Kiểm tra đối tượng nhận thông báo (RBAC & Phân quyền theo Nhà kính / Cá nhân)
        const currentUserStr = localStorage.getItem("user");
        if (currentUserStr) {
          try {
            const currentUser = JSON.parse(currentUserStr);
            const myUserId = currentUser._id || currentUser.id;
            const myGhId = currentUser.assignedGreenhouse?._id || currentUser.assignedGreenhouse;

            // 1. Thông báo đích danh cá nhân: Chỉ hiển thị cho đúng người nhận
            if (newNotif.userId && String(newNotif.userId) !== String(myUserId)) {
              return;
            }

            // 2. Nhân viên chỉ phụ trách 1 nhà kính: Chỉ nhận thông báo thuộc nhà kính đó hoặc thông báo toàn hệ thống
            if (
              currentUser.role === "staff" &&
              myGhId &&
              newNotif.greenhouseId &&
              String(newNotif.greenhouseId) !== String(myGhId)
            ) {
              return;
            }
          } catch (e) {
            // fallback
          }
        }

        setNotifications((prev) => [newNotif, ...prev.filter((n) => n._id !== newNotif._id)]);
        setUnreadCount((count) => count + 1);
        setHasNewAlert(true);
        setTimeout(() => setHasNewAlert(false), 3000);

        // Phát âm thanh cảnh báo nếu là khẩn cấp hoặc cảm biến nguy hiểm (TC-NOTIF-AUDIO-002, 003, 007)
        if (newNotif.severity === "danger" || newNotif.type === "sensor_alert") {
          triggerNotificationSound(newNotif._id);
          showDesktopNotification(newNotif.title, newNotif.message);
        }

        // Nếu là thông báo đến giờ thực hiện
        if (newNotif.title?.includes("ĐẾN GIỜ")) {
          triggerNotificationSound(newNotif._id);
          showDesktopNotification(newNotif.title, newNotif.message);
          setUrgentAlarm({
            title: newNotif.title,
            message: newNotif.message,
            dueTime: "Vừa tới hạn",
          });
        }
      });

      // Lắng nghe sự kiện ĐẾN GIỜ CANH TÁC KHẨN CẤP từ Scheduler
      socket.on("care_task_alarm", (alarmData) => {
        if (!alarmData) return;
        triggerNotificationSound(alarmData.task?._id || alarmData.task?.id || `alarm_${alarmData.dueTime}`);
        const alertTitle = `⏰ ĐÃ ĐẾN GIỜ THỰC HIỆN (${alarmData.dueTime})!`;
        const alertBody = `${alarmData.task?.title} tại ${alarmData.task?.greenhouseName} - ${alarmData.task?.bedName}`;
        showDesktopNotification(alertTitle, alertBody);

        setUrgentAlarm({
          title: alarmData.task?.title || "Công việc canh tác",
          message: alertBody,
          dueTime: alarmData.dueTime,
          amount: alarmData.task?.amount,
          unit: alarmData.task?.unit,
        });

        // Rung chuông & tăng số lượng
        setUnreadCount((c) => c + 1);
        setHasNewAlert(true);
        setTimeout(() => setHasNewAlert(false), 4000);
        fetchNotifications();
      });

      // Lắng nghe sự kiện đã đọc tất cả
      socket.on("notifications_all_read", () => {
        setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
        setUnreadCount(0);
      });
    } catch (e) {
      console.warn("Socket.io init warning:", e);
    }

    // 2. Cơ chế Polling dự phòng mỗi 60 giây (chạy ngầm, không ảnh hưởng UI)
    const interval = setInterval(() => fetchNotifications(false), 60000);

    return () => {
      clearInterval(interval);
      if (socket) socket.disconnect();
    };
  }, [fetchNotifications]);

  // Đóng dropdown khi click/chạm ngoài
  useEffect(() => {
    const handler = (e) => {
      if (panelRef.current && !panelRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    document.addEventListener("touchstart", handler);
    return () => {
      document.removeEventListener("mousedown", handler);
      document.removeEventListener("touchstart", handler);
    };
  }, []);

  const handleToggle = () => {
    setOpen((v) => !v);
    if (!open) {
      fetchNotifications();
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await api.patch("/notification/mark-all-read");
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch {}
  };

  const handleMarkOneRead = async (id) => {
    try {
      await api.patch(`/notification/${id}/read`);
      setNotifications((prev) =>
        prev.map((n) => (n._id === id ? { ...n, isRead: true } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {}
  };

  // Tự động đóng banner cảnh báo sau 45 giây (đủ thời gian cho người dùng nhìn thấy)
  useEffect(() => {
    if (urgentAlarm) {
      const timer = setTimeout(() => setUrgentAlarm(null), 45000);
      return () => clearTimeout(timer);
    }
  }, [urgentAlarm]);

  if (!token) return null;

  return (
    <>
      {/* Banner cảnh báo khẩn cấp khi đến giờ thực hiện (Alarm Chime Popup) */}
      {urgentAlarm && (
        <div
          style={{
            position: "fixed",
            top: "24px",
            right: "24px",
            zIndex: 99999,
            backgroundColor: "#064e3b",
            color: "#ffffff",
            padding: "16px 20px",
            borderRadius: "14px",
            boxShadow: "0 10px 30px rgba(0, 0, 0, 0.35), 0 0 25px rgba(16, 185, 129, 0.5)",
            border: "2px solid #10b981",
            maxWidth: "420px",
            display: "flex",
            alignItems: "flex-start",
            gap: "14px",
          }}
        >
          <span style={{ fontSize: "28px", lineHeight: 1 }}>⏰</span>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: "bold", fontSize: "15px", color: "#6ee7b7", marginBottom: "4px" }}>
              ĐÃ ĐẾN GIỜ CANH TÁC! ({urgentAlarm.dueTime})
            </div>
            <div style={{ fontSize: "13px", lineHeight: "1.4", color: "#f3f4f6", fontWeight: 500 }}>
              {urgentAlarm.title}
            </div>
            {urgentAlarm.message && (
              <div style={{ fontSize: "12px", color: "#a7f3d0", marginTop: "4px", lineHeight: "1.3" }}>
                {urgentAlarm.message}
              </div>
            )}
            <div style={{ marginTop: "10px", display: "flex", gap: "8px" }}>
              <button
                type="button"
                onClick={() => {
                  setUrgentAlarm(null);
                  setOpen(true);
                }}
                style={{
                  background: "#10b981",
                  color: "#ffffff",
                  border: "none",
                  padding: "5px 12px",
                  borderRadius: "6px",
                  fontSize: "12px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Xem chi tiết 🔔
              </button>
              <button
                type="button"
                onClick={() => setUrgentAlarm(null)}
                style={{
                  background: "transparent",
                  color: "#d1d5db",
                  border: "1px solid #4b5563",
                  padding: "5px 10px",
                  borderRadius: "6px",
                  fontSize: "12px",
                  cursor: "pointer",
                }}
              >
                Đã hiểu ✕
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="notif-bell-wrapper" ref={panelRef}>
        <button
          type="button"
          className={`notif-bell-btn ${hasNewAlert ? "bell-vibrate" : ""}`}
          onClick={handleToggle}
          title="Trung tâm thông báo thời gian thực"
          aria-label="Thông báo"
        >
          <Bell size={18} strokeWidth={2} className="notif-bell-icon" />
          {unreadCount > 0 && (
            <span className="notif-badge">
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </button>

        {open && (
          <>
            <div
              className="notif-backdrop"
              onClick={() => setOpen(false)}
              aria-hidden="true"
            />
            <NotificationDropdown
              notifications={notifications}
              unreadCount={unreadCount}
              loading={loading}
              soundEnabled={soundEnabled}
              onToggleSound={handleToggleSound}
              onMarkAllRead={handleMarkAllRead}
              onMarkOneRead={handleMarkOneRead}
              onClose={() => setOpen(false)}
            />
          </>
        )}
      </div>
    </>
  );
}
