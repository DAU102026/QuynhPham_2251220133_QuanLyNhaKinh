import { createContext, useContext, useState, useEffect, useCallback } from "react";
import api from "../api/client";

const AuthContext = createContext({
  user: null,
  role: "user",
  loading: true,
  isAuthenticated: false,
  login: async () => {},
  logout: () => {},
  updateUser: () => {},
  refreshUser: async () => {},
  hasRole: () => false,
  can: () => false,
});

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchCurrentUser = useCallback(async () => {
    const token =
      localStorage.getItem("accessToken") ||
      sessionStorage.getItem("accessToken");
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }

    try {
      const res = await api.get("/user/profile");
      if (res.data?.success && res.data?.user) {
        setUser(res.data.user);
      } else if (res.data?.user) {
        setUser(res.data.user);
      }
    } catch (err) {
      console.warn("Lỗi khi tải thông tin người dùng:", err);
      if (err.response?.status === 401 || err.response?.status === 403) {
        localStorage.removeItem("accessToken");
        localStorage.removeItem("user");
        sessionStorage.removeItem("accessToken");
        sessionStorage.removeItem("user");
        setUser(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCurrentUser();

    const handleAuthChange = () => {
      fetchCurrentUser();
    };

    const handleProfileUpdate = (e) => {
      if (e.detail) {
        setUser(e.detail);
      } else {
        fetchCurrentUser();
      }
    };

    window.addEventListener("auth-change", handleAuthChange);
    window.addEventListener("user-profile-updated", handleProfileUpdate);

    return () => {
      window.removeEventListener("auth-change", handleAuthChange);
      window.removeEventListener("user-profile-updated", handleProfileUpdate);
    };
  }, [fetchCurrentUser]);

  const login = async (email, password) => {
    const res = await api.post("/user/login", { email, password });
    if (res.data?.accessToken) {
      localStorage.setItem("accessToken", res.data.accessToken);
      if (res.data.user) {
        setUser(res.data.user);
      }
      window.dispatchEvent(new Event("auth-change"));
    }
    return res.data;
  };

  const logout = () => {
    localStorage.removeItem("accessToken");
    localStorage.removeItem("user");
    sessionStorage.removeItem("accessToken");
    sessionStorage.removeItem("user");
    setUser(null);
    window.dispatchEvent(new Event("auth-change"));
    window.location.href = "/login";
  };

  const refreshUser = async () => {
    await fetchCurrentUser();
  };

  const updateUser = (updatedData) => {
    if (!updatedData) return;
    setUser(updatedData);
    try {
      if (localStorage.getItem("user")) {
        localStorage.setItem("user", JSON.stringify(updatedData));
      } else if (sessionStorage.getItem("user")) {
        sessionStorage.setItem("user", JSON.stringify(updatedData));
      }
    } catch (e) {
      // ignore
    }
  };

  const role = user?.role || "user";
  const isAuthenticated = Boolean(
    user && (localStorage.getItem("accessToken") || sessionStorage.getItem("accessToken"))
  );

  const hasRole = (targetRole) => {
    if (!user) return false;
    if (Array.isArray(targetRole)) {
      return targetRole.includes(user.role);
    }
    return user.role === targetRole;
  };

  const can = (allowedRoles) => {
    if (!allowedRoles || allowedRoles.length === 0) return true;
    if (!user) return false;
    return allowedRoles.includes(user.role);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        role,
        loading,
        isAuthenticated,
        login,
        logout,
        updateUser,
        refreshUser,
        hasRole,
        can,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
