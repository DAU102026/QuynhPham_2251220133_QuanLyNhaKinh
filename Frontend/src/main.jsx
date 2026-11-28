import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./style.css";

// ── BẮT LỖI TẢI MODULE ĐỘNG KHI CÓ BẢN DEPLOY MỚI (VITE CHUNK RELOAD) ──
window.addEventListener("vite:preloadError", (event) => {
  console.warn(
    "[Vite Preload Error] Phát hiện phiên bản mới của ứng dụng, tự động tải lại trang để nạp assets mới...",
    event,
  );
  const reloadKey = "chunk_reload_lock";
  if (!sessionStorage.getItem(reloadKey)) {
    sessionStorage.setItem(reloadKey, "true");
    window.location.reload();
  }
});

// Xóa cờ reload khi trang đã tải ổn định sau 5 giây để sẵn sàng cho lần deploy tiếp theo
setTimeout(() => {
  sessionStorage.removeItem("chunk_reload_lock");
}, 5000);

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
