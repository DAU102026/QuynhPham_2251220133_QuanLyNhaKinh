import axios from "axios";

// Cơ chế Pub/Sub lắng nghe trạng thái mạng toàn cục cho TopLoadingBar
const loadingListeners = new Set();
const activeRequests = new Set();

function notifyListeners() {
  const isLoading = activeRequests.size > 0;
  loadingListeners.forEach((fn) => {
    try {
      fn(isLoading, activeRequests.size);
    } catch (e) {
      // ignore
    }
  });
}

export function subscribeApiLoading(callback) {
  loadingListeners.add(callback);
  return () => loadingListeners.delete(callback);
}

// ── SWR (Stale-While-Revalidate) In-Memory Cache ──
const getCache = new Map();
const CACHE_FRESH_TTL = 15000; // 15 giây hoàn toàn fresh (0ms latency)
const CACHE_STALE_TTL = 60000; // 60 giây chấp nhận trả dữ liệu cũ và revalidate nền

export function clearApiCache() {
  getCache.clear();
}

function getCacheKey(config) {
  const paramsStr = config.params ? JSON.stringify(config.params) : "";
  return `${config.url}::${paramsStr}`;
}

function isCacheable(config) {
  if (config.method?.toLowerCase() !== "get") return false;
  if (config.noCache || config.headers?.["Cache-Control"] === "no-cache") return false;
  const url = config.url || "";
  // Không cache các endpoint thời gian thực, thông báo động hoặc xác thực blockchain/QR
  if (
    url.includes("/environment/sensor/latest") ||
    url.includes("/notifications/unread") ||
    url.includes("/diagnosis") ||
    url.includes("/user/me") ||
    url.includes("/traceability") ||
    url.includes("/verify-blockchain") ||
    url.includes("/qr/")
  ) {
    return false;
  }
  return true;
}

const defaultAdapter = axios.getAdapter(axios.defaults.adapter);

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || "/api",
  timeout: 60000, // Timeout 60s an toàn cho Render Free Tier khi khởi động lại
  withCredentials: true,
  headers: {
    "Content-Type": "application/json",
  },
  adapter: async (config) => {
    // Kiểm tra cache cho GET request
    if (isCacheable(config)) {
      const cacheKey = getCacheKey(config);
      const cached = getCache.get(cacheKey);
      const now = Date.now();

      if (cached) {
        const age = now - cached.timestamp;
        if (age < CACHE_FRESH_TTL) {
          // Trả về dữ liệu ngay lập tức không cần round-trip mạng
          return {
            data: cached.data,
            status: 200,
            statusText: "OK",
            headers: cached.headers || {},
            config,
            request: {},
          };
        } else if (age < CACHE_STALE_TTL) {
          // Stale-While-Revalidate: Revalidate ngầm ở background
          setTimeout(() => {
            defaultAdapter({ ...config, silent: true, noCache: true })
              .then((res) => {
                if (res.status === 200) {
                  getCache.set(cacheKey, {
                    data: res.data,
                    headers: res.headers,
                    timestamp: Date.now(),
                  });
                }
              })
              .catch(() => {});
          }, 0);

          return {
            data: cached.data,
            status: 200,
            statusText: "OK",
            headers: cached.headers || {},
            config,
            request: {},
          };
        }
      }
    }

    // Thực hiện gọi mạng thông thường
    const response = await defaultAdapter(config);

    // Lưu cache nếu là GET hợp lệ
    if (isCacheable(config) && response.status === 200) {
      const cacheKey = getCacheKey(config);
      getCache.set(cacheKey, {
        data: response.data,
        headers: response.headers,
        timestamp: Date.now(),
      });
    }

    // Xóa cache khi có mutation thành công (POST, PUT, PATCH, DELETE)
    const method = config.method?.toLowerCase();
    if (method && ["post", "put", "patch", "delete"].includes(method)) {
      clearApiCache();
    }

    return response;
  },
});

api.interceptors.request.use(
  (config) => {
    if (typeof FormData !== "undefined" && config.data instanceof FormData) {
      delete config.headers["Content-Type"];
    }
    const token =
      localStorage.getItem("accessToken") ||
      sessionStorage.getItem("accessToken");
    if (token && token !== "null" && token !== "undefined") {
      config.headers.Authorization = `Bearer ${token}`;
    }
    const isSilent = Boolean(config.silent || config.headers?.["X-Silent"]);
    config._isSilent = isSilent;

    if (!isSilent) {
      const reqId = `${Date.now()}_${Math.random()}`;
      config._reqId = reqId;
      activeRequests.add(reqId);
      notifyListeners();

      // Watchdog an toàn: tự động gỡ request sau 6s để tránh treo thanh loading bar
      setTimeout(() => {
        if (activeRequests.has(reqId)) {
          activeRequests.delete(reqId);
          notifyListeners();
        }
      }, 6000);
    }
    return config;
  },
  (error) => {
    if (error.config?._reqId && activeRequests.has(error.config._reqId)) {
      activeRequests.delete(error.config._reqId);
      notifyListeners();
    }
    return Promise.reject(error);
  }
);

let isRefreshing = false;
let failedQueue = [];

const processQueue = (error, token = null) => {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(token);
    }
  });
  failedQueue = [];
};

api.interceptors.response.use(
  (response) => {
    if (response.config?._reqId && activeRequests.has(response.config._reqId)) {
      activeRequests.delete(response.config._reqId);
      notifyListeners();
    }
    return response;
  },
  async (error) => {
    const originalRequest = error.config;
    if (originalRequest?._reqId && activeRequests.has(originalRequest._reqId)) {
      activeRequests.delete(originalRequest._reqId);
      notifyListeners();
    }

    const status = error.response?.status;
    const url = originalRequest?.url || "";

    // Bỏ qua nếu là các endpoint xác thực (login, register, refreshtoken)
    const isAuthRoute =
      url.includes("/user/login") ||
      url.includes("/user/register") ||
      url.includes("/user/refreshtoken");

    if (
      status === 403 &&
      (error.response?.data?.message?.includes("vô hiệu hóa") ||
        error.response?.data?.message?.includes("tạm khóa"))
    ) {
      localStorage.removeItem("accessToken");
      localStorage.removeItem("user");
      sessionStorage.removeItem("accessToken");
      sessionStorage.removeItem("user");
      clearApiCache();
      window.dispatchEvent(new Event("auth-change"));
    }

    if (status === 401 && !originalRequest?._retry && !isAuthRoute) {
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        })
          .then((newToken) => {
            originalRequest.headers.Authorization = `Bearer ${newToken}`;
            return api(originalRequest);
          })
          .catch((err) => Promise.reject(err));
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const refreshRes = await api.post("/user/refreshtoken", {}, { silent: true });
        const newToken = refreshRes.data?.newAccessToken;
        if (newToken) {
          if (sessionStorage.getItem("accessToken")) {
            sessionStorage.setItem("accessToken", newToken);
          } else {
            localStorage.setItem("accessToken", newToken);
          }
          originalRequest.headers.Authorization = `Bearer ${newToken}`;
          processQueue(null, newToken);
          window.dispatchEvent(new Event("auth-change"));
          return api(originalRequest);
        } else {
          throw new Error("Không nhận được token mới.");
        }
      } catch (refreshErr) {
        processQueue(refreshErr, null);
        localStorage.removeItem("accessToken");
        localStorage.removeItem("user");
        sessionStorage.removeItem("accessToken");
        sessionStorage.removeItem("user");
        clearApiCache();
        window.dispatchEvent(new Event("auth-change"));
        return Promise.reject(error);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(error);
  }
);

export default api;
