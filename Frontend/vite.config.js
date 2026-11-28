import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ["react", "react-dom", "react-router-dom"],
          qrscanner: ["html5-qrcode"],
        },
      },
    },
    chunkSizeWarningLimit: 600,
  },
  server: {
    port: 3000,
    strictPort: true,
    host: "0.0.0.0",
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8020",
        changeOrigin: true,
        configure: (proxy, _options) => {
          proxy.on("error", (err, _req, _res) => {
            // Bỏ qua lỗi ngắt kết nối ECONNRESET hoặc khi Backend đang khởi động lại (ECONNREFUSED)
            if (err.code === "ECONNRESET" || err.code === "ECONNREFUSED" || String(err).includes("ECONNREFUSED")) return;
            console.warn("[vite proxy error]", err.message);
          });
        },
      },
      "/socket.io": {
        target: "http://127.0.0.1:8020",
        ws: true,
        changeOrigin: true,
      },
    },
  },
});
