import { useEffect, useRef } from "react";
import { io } from "socket.io-client";

// Singleton Socket.IO instance để tối ưu tài nguyên và tránh duplicate connection
let sharedSocket = null;

function getSharedSocket() {
  if (!sharedSocket) {
    try {
      const socketUrl =
        import.meta.env.VITE_SOCKET_URL ||
        (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
          ? "http://127.0.0.1:8020"
          : window.location.origin);

      sharedSocket = io(socketUrl, {
        withCredentials: true,
        transports: ["websocket", "polling"],
        reconnectionAttempts: 10,
        reconnectionDelay: 1000,
      });

      sharedSocket.on("connect", () => {
        console.log("[useRealtime] Socket.IO kết nối thành công:", sharedSocket.id);
      });

      sharedSocket.on("connect_error", (err) => {
        console.warn("[useRealtime] Socket connection error:", err.message);
      });
    } catch (e) {
      console.warn("[useRealtime] Không thể tạo Socket.IO client:", e);
    }
  }
  return sharedSocket;
}

export default function useRealtime(onChange, eventFilter = null) {
  const callbackRef = useRef(onChange);
  callbackRef.current = onChange;

  // Giữ ref cho eventFilter để tránh re-subscribe không cần thiết nếu mảng được tạo inline
  const filterRef = useRef(eventFilter);
  filterRef.current = eventFilter;

  useEffect(() => {
    let debounceTimer = null;

    const trigger = (data) => {
      // Debounce 300ms để gom nhóm các sự kiện phát đồng thời, tránh fetch trùng lặp
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        try {
          if (typeof callbackRef.current === "function") {
            callbackRef.current(data);
          }
        } catch (err) {
          console.error("[useRealtime] Lỗi thực thi callback:", err);
        }
      }, 300);
    };

    // 1. Kết nối qua Socket.IO (kênh chính với tốc độ < 10ms)
    const socket = getSharedSocket();
    const allSocketEvents = [
      "data_updated",
      "care_task_created",
      "care_task_updated",
      "care_task_deleted",
      "care_task_alarm",
      "crop_cycle_created",
      "crop_cycle_updated",
      "crop_cycle_deleted",
      "crop_created",
      "crop_updated",
      "crop_deleted",
      "seed_batch_created",
      "seed_batch_updated",
      "seed_batch_deleted",
      "product_created",
      "product_updated",
      "product_deleted",
      "new_ecommerce_order",
      "order_status_updated",
      "greenhouse_created",
      "greenhouse_updated",
      "greenhouse_deleted",
      "cage_created",
      "cage_updated",
      "cage_deleted",
      "bed_created",
      "bed_updated",
      "bed_deleted",
      "sensor_data",
      "sensor_reading_created",
      "new_alert",
      "pest_created",
      "pest_updated",
      "pest_deleted",
      "pest_observation_created",
      "pest_observation_updated",
      "pest_observation_deleted",
      "new_notification",
      "notification_deleted",
      "notifications_all_read",
    ];

    // Lọc các sự kiện quan tâm nếu có truyền eventFilter
    const targetEvents = allSocketEvents.filter((ev) => {
      const curFilter = filterRef.current;
      if (!curFilter || (Array.isArray(curFilter) && curFilter.length === 0)) return true;
      const filters = Array.isArray(curFilter) ? curFilter : [curFilter];
      return filters.some((f) => ev.toLowerCase().includes(f.toLowerCase()));
    });

    if (socket) {
      targetEvents.forEach((ev) => socket.on(ev, trigger));
    }

    // 2. Kênh Server-Sent Events (SSE) dự phòng
    let source = null;
    try {
      source = new EventSource("/api/realtime/events");
      source.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data);
          if (message.event !== "connected") {
            const evName = message.event || "";
            const curFilter = filterRef.current;
            const isMatch = !curFilter || (Array.isArray(curFilter) && curFilter.length === 0) ||
              (Array.isArray(curFilter) ? curFilter : [curFilter]).some((f) => evName.toLowerCase().includes(f.toLowerCase()));
            if (isMatch) {
              trigger(message);
            }
          }
        } catch (error) {
          // Bỏ qua lỗi parse heartbeat
        }
      };
    } catch (sseErr) {
      // Fallback silent
    }

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      if (socket) {
        targetEvents.forEach((ev) => socket.off(ev, trigger));
      }
      if (source) {
        source.close();
      }
    };
  }, []);
}
