import axios from "axios";

// Cơ chế Pub/Sub lắng nghe trạng thái mạng toàn cục cho TopLoadingBar
const loadingListeners = new Set();
let activeCount = 0;

function notifyListeners() {
  const isLoading = activeCount > 0;
  loadingListeners.forEach((fn) => {
    try {
      fn(isLoading, activeCount);
    } catch (e) {
      // ignore
    }
  });
}

export function subscribeApiLoading(callback) {
  loadingListeners.add(callback);
  return () => loadingListeners.delete(callback);
}

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || "/api",
  withCredentials: true,
  headers: {
    "Content-Type": "application/json",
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
      activeCount++;
      notifyListeners();
    }
    return config;
  },
  (error) => {
    if (!error.config?._isSilent) {
      activeCount = Math.max(0, activeCount - 1);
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
    if (!response.config?._isSilent) {
      activeCount = Math.max(0, activeCount - 1);
      notifyListeners();
    }
    return response;
  },
  async (error) => {
    const originalRequest = error.config;
    if (!originalRequest?._isSilent) {
      activeCount = Math.max(0, activeCount - 1);
      notifyListeners();
    }

    const status = error.response?.status;
    const url = originalRequest?.url || "";

    // Bỏ qua nếu là các endpoint xác thực (login, register, refreshtoken)
    const isAuthRoute =
      url.includes("/user/login") ||
      url.includes("/user/register") ||
      url.includes("/user/refreshtoken");

    if (status === 403 && (error.response?.data?.message?.includes("vô hiệu hóa") || error.response?.data?.message?.includes("tạm khóa"))) {
      localStorage.removeItem("accessToken");
      localStorage.removeItem("user");
      sessionStorage.removeItem("accessToken");
      sessionStorage.removeItem("user");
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
