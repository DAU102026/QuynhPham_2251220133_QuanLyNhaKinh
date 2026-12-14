import { useState, useMemo, useEffect } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import api from "../api/client";
import PasswordInput from "../components/common/PasswordInput";

export default function LoginPage({ initialMode = "login" }) {
  const navigate = useNavigate();
  const location = useLocation();

  // Kiểm tra mode từ prop hoặc query param ?mode=register
  const queryMode = new URLSearchParams(location.search).get("mode");
  const [mode, setMode] = useState(
    queryMode === "register" || initialMode === "register" ? "register" : "login"
  );

  // Form Đăng nhập
  const [loginForm, setLoginForm] = useState({ email: "", password: "" });
  const [rememberMe, setRememberMe] = useState(true);
  const [loginEmailTouched, setLoginEmailTouched] = useState(false);
  const [showForgotModal, setShowForgotModal] = useState(false);

  // Form Đăng ký
  const [registerForm, setRegisterForm] = useState({
    name: "",
    email: "",
    phone: "",
    password: "",
    confirmPassword: "",
  });

  // Trạng thái thông báo & loading
  const [message, setMessage] = useState("");
  const [isSuccess, setIsSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Kiểm tra các tiêu chuẩn mật khẩu theo thời gian thực
  const pwdRules = useMemo(() => {
    const pwd = registerForm.password;
    return {
      minLength: pwd.length >= 8,
      hasLetter: /[a-zA-Z]/.test(pwd),
      hasNumber: /[0-9]/.test(pwd),
      hasSpecial: /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?~\\`]/.test(pwd),
      matchConfirm: pwd.length > 0 && pwd === registerForm.confirmPassword,
    };
  }, [registerForm.password, registerForm.confirmPassword]);

  const isPasswordValid =
    pwdRules.minLength &&
    pwdRules.hasLetter &&
    pwdRules.hasNumber &&
    pwdRules.hasSpecial;

  // Xử lý đổi input đăng nhập
  const handleLoginChange = (e) => {
    setLoginForm({ ...loginForm, [e.target.name]: e.target.value });
  };

  // Xử lý đổi input đăng ký
  const handleRegisterChange = (e) => {
    setRegisterForm({ ...registerForm, [e.target.name]: e.target.value });
  };

  // Chuyển đổi tab
  const switchTab = (targetMode) => {
    setMode(targetMode);
    setMessage("");
  };

  // Regex kiểm tra định dạng email chuẩn
  const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const isLoginEmailValid = EMAIL_REGEX.test(loginForm.email.trim());
  const showLoginEmailError = loginEmailTouched && loginForm.email.trim().length > 0 && !isLoginEmailValid;

  // Đánh thức trước máy chủ Backend (Pre-warm Render Cold Start) ngay khi người dùng mở trang login
  useEffect(() => {
    let isCancelled = false;
    const wakeUpServer = async () => {
      try {
        await api.get("/health", { silent: true, timeout: 60000 });
      } catch (err) {
        if (!isCancelled) {
          try {
            await api.get("/api/health", { silent: true, timeout: 60000 });
          } catch (_) {}
        }
      }
    };
    wakeUpServer();
    return () => {
      isCancelled = true;
    };
  }, []);

  // Submit Đăng nhập
  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setMessage("");

    const emailTrimmed = (loginForm.email || "").trim();
    if (!emailTrimmed || !EMAIL_REGEX.test(emailTrimmed)) {
      setLoginEmailTouched(true);
      return;
    }

    setSubmitting(true);
    try {
      const MAX_RETRIES = 2;
    let attempt = 0;
    let lastError = null;

    while (attempt <= MAX_RETRIES) {
      try {
        if (attempt > 0) {
          setMessage(`Máy chủ đang thức dậy từ chế độ ngủ (Render Cold Start), đang tự động kết nối lại (lần ${attempt}/${MAX_RETRIES})...`);
        }
        const payload = {
          email: emailTrimmed,
          password: loginForm.password,
          rememberMe: Boolean(rememberMe),
        };
        const res = await api.post("/user/login", payload, { timeout: 60000 });
        const token = res.data.accessToken || "";
        const userData = res.data.user;

        if (rememberMe) {
          localStorage.setItem("accessToken", token);
          if (userData) {
            localStorage.setItem("user", JSON.stringify(userData));
          }
          sessionStorage.removeItem("accessToken");
          sessionStorage.removeItem("user");
        } else {
          sessionStorage.setItem("accessToken", token);
          if (userData) {
            sessionStorage.setItem("user", JSON.stringify(userData));
          }
          localStorage.removeItem("accessToken");
          localStorage.removeItem("user");
        }
        window.dispatchEvent(new Event("auth-change"));
        setIsSuccess(true);

        const userRole = res.data?.user?.role || "user";
        const ROLE_LABELS = {
          admin: "Quản trị viên (Admin)",
          manager: "Quản lý nông trại (Manager)",
          staff: "Kỹ thuật viên (Staff)",
          user: "Khách hàng (User)",
        };

        let redirectTarget = location.state?.from?.pathname;
        if (!redirectTarget || redirectTarget === "/login" || redirectTarget === "/admin" || redirectTarget === "/dashboard") {
          if (userRole === "user") {
            redirectTarget = "/"; // Cổng Mua Sắm & Khách Hàng
          } else {
            redirectTarget = "/workspace"; // Trang Tổng quan (Dashboard) phân hệ Quản trị
          }
        }

        if (userRole === "user") {
          setMessage("Đăng nhập thành công! Đang chuyển đến Cổng Nông Sản & Khách Hàng...");
        } else {
          setMessage(`Đăng nhập thành công với vai trò ${ROLE_LABELS[userRole] || userRole}! Đang chuyển đến Trang Tổng quan (Dashboard)...`);
        }
        setTimeout(() => navigate(redirectTarget, { replace: true }), 450);
        return;
      } catch (error) {
        lastError = error;
        const isNetworkOrTimeout = !error.response || error.code === 'ERR_NETWORK' || error.code === 'ECONNABORTED';
        const status = error.response?.status;

        // Nếu là lỗi nghiệp vụ xác thực (sai mật khẩu 401, khóa 403, giới hạn 429, sai định dạng 400) -> DỪNG NGAY
        if (status === 401 || status === 403 || status === 429 || status === 400) {
          break;
        }

        // Nếu là lỗi mạng, timeout hoặc 502/503/504 (Server Render đang thức dậy) -> Tự động thử lại
        if (attempt < MAX_RETRIES && (isNetworkOrTimeout || status === 502 || status === 503 || status === 504)) {
          attempt++;
          setMessage(`Máy chủ Backend đang khởi động lại từ chế độ ngủ (Render Free Tier). Đang tự động thử lại (lần ${attempt}/${MAX_RETRIES})...`);
          await new Promise((resolve) => setTimeout(resolve, 3500));
          continue;
        }

        break;
      }
    }

    setIsSuccess(false);
    const error = lastError;
    const isNetworkOrTimeout = !error?.response || error?.code === 'ERR_NETWORK' || error?.code === 'ECONNABORTED';
    const status = error?.response?.status;
    const serverMsg = error?.response?.data?.message;

    if (isNetworkOrTimeout || status === 502 || status === 503 || status === 504) {
      setMessage("Máy chủ Backend đang hoàn tất khởi động lại từ chế độ ngủ (Render Free Tier cần 30–50 giây). Vui lòng nhấn 'Vào workspace' lại ngay bây giờ.");
    } else if (status === 403) {
      setMessage(serverMsg || "Tài khoản của bạn đã bị vô hiệu hóa hoặc tạm khóa. Vui lòng liên hệ Quản trị viên.");
    // Tạm tắt thông báo khóa tạm thời do nhập sai mật khẩu quá 5 lần (429)
    // } else if (status === 429) {
    //   setMessage(serverMsg || "Tài khoản tạm thời bị khóa do nhập sai mật khẩu quá 5 lần. Vui lòng thử lại sau 15 phút.");
    } else if (status === 401) {
      setMessage("Email hoặc mật khẩu không đúng.");
    } else if (status === 400 && serverMsg && serverMsg.toLowerCase().includes("email")) {
      setLoginEmailTouched(true);
      setMessage("Định dạng email không hợp lệ (ví dụ: user@example.com)");
    } else if (status >= 500) {
      setMessage("Máy chủ đang xử lý yêu cầu hoặc gặp sự cố tạm thời. Vui lòng thử lại trong giây lát.");
    } else {
      setMessage(serverMsg || "Email hoặc mật khẩu không đúng.");
    }
  } catch (outerErr) {
    setIsSuccess(false);
    setMessage("Không thể kết nối tới máy chủ. Vui lòng kiểm tra kết nối mạng.");
  } finally {
    setSubmitting(false);
  }
};

  // Submit Đăng ký
  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    setMessage("");

    if (!registerForm.name.trim() || !registerForm.email.trim() || !registerForm.phone.trim()) {
      setIsSuccess(false);
      setMessage("Vui lòng điền đầy đủ các trường thông tin bắt buộc (*).");
      return;
    }

    if (!/^(0\d{9,10})$/.test(registerForm.phone.trim())) {
      setIsSuccess(false);
      setMessage("Số điện thoại không hợp lệ (phải bắt đầu bằng 0 và có 10–11 chữ số).");
      return;
    }

    if (!isPasswordValid) {
      setIsSuccess(false);
      setMessage("Mật khẩu chưa đạt tiêu chuẩn (cần tối thiểu 8 ký tự, có đủ chữ cái, chữ số và ký tự đặc biệt).");
      return;
    }

    if (registerForm.password !== registerForm.confirmPassword) {
      setIsSuccess(false);
      setMessage("Mật khẩu xác nhận không trùng khớp.");
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        name: registerForm.name.trim(),
        email: registerForm.email.trim().toLowerCase(),
        phone: registerForm.phone.trim(),
        password: registerForm.password,
        role: "user",
      };

      await api.post("/user/register", payload);

      setIsSuccess(true);
      setMessage("Đăng ký tài khoản thành công! Đang tự động kết nối...");

      // Tự động đăng nhập
      try {
        const loginRes = await api.post("/user/login", {
          email: payload.email,
          password: payload.password,
        });
        localStorage.setItem("accessToken", loginRes.data.accessToken || "");
        window.dispatchEvent(new Event("auth-change"));
        setTimeout(() => navigate("/"), 500);
      } catch (loginErr) {
        setTimeout(() => {
          setMode("login");
          setLoginForm({ email: payload.email, password: "" });
          setMessage("Đăng ký thành công! Vui lòng nhập mật khẩu để đăng nhập.");
        }, 1200);
      }
    } catch (error) {
      setIsSuccess(false);
      setMessage(error?.response?.data?.message || "Đăng ký thất bại. Email hoặc số điện thoại có thể đã tồn tại.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-split-page">
      {/* ── CỘT TRÁI: GIỚI THIỆU KHÔNG GIAN NÔNG NGHIỆP HIỆN ĐẠI ── */}
      <div className="auth-hero-side">
        <div className="auth-hero-pattern" />
        <div className="auth-hero-glow" />

        <div className="auth-hero-header">
          <div className="auth-hero-badge">
            <span style={{ fontSize: "14px" }}>🌱</span>
            <span>GREENHOUSE WORKSPACE</span>
          </div>
        </div>

        <div className="auth-hero-body">
          <h1>
            Mỗi mùa vụ,
            <br />
            <em>một câu chuyện.</em>
          </h1>
          <p>
            Hệ thống điều hành nông nghiệp thông minh: Quản lý nhà kính khép kín, tự động hóa quy trình chăm sóc IPM, chẩn đoán sâu bệnh AI và truy xuất nguồn gốc minh bạch.
          </p>
        </div>

        <div className="auth-hero-stats">
          <div className="auth-stat-pill">
            <strong>24/7</strong>
            <span>Chẩn đoán bệnh AI</span>
          </div>
          <div className="auth-stat-pill">
            <strong>98%</strong>
            <span>Chuẩn hóa vụ mùa</span>
          </div>
          <div className="auth-stat-pill">
            <strong>100%</strong>
            <span>Minh bạch xuất xứ</span>
          </div>
        </div>
      </div>

      {/* ── CỘT PHẢI: FORM ĐĂNG NHẬP / ĐĂNG KÝ TRUNG TÂM ── */}
      <div className="auth-form-side">
        <div className="auth-card-container">
          {/* SEGMENTED PILL TAB */}
          <div className="auth-segmented-pill">
            <button
              type="button"
              className={`auth-pill-btn ${mode === "login" ? "active" : ""}`}
              onClick={() => switchTab("login")}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
              <span>Đăng nhập</span>
            </button>
            <button
              type="button"
              className={`auth-pill-btn ${mode === "register" ? "active" : ""}`}
              onClick={() => switchTab("register")}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                <circle cx="8.5" cy="7" r="4" />
                <line x1="20" y1="8" x2="20" y2="14" />
                <line x1="23" y1="11" x2="17" y2="11" />
              </svg>
              <span>Đăng ký tài khoản</span>
            </button>
          </div>

          {/* HEADER FORM */}
          <div style={{ marginBottom: "20px" }}>
            <div className="auth-header-badge">
              <span>{mode === "login" ? "🌿 Chào mừng trở lại" : "🌱 Khởi tạo tài khoản"}</span>
            </div>
            <h2 className="auth-header-title">
              {mode === "login" ? "Đăng nhập hệ thống" : "Đăng ký thành viên"}
            </h2>
            <p className="auth-header-desc">
              {mode === "login"
                ? "Nhập thông tin tài khoản của bạn để truy cập không gian điều hành."
                : "Tạo tài khoản để tra cứu nguồn gốc và theo dõi quy trình canh tác."}
            </p>
          </div>

          {/* ── FORM 1: ĐĂNG NHẬP ── */}
          {mode === "login" ? (
            <form key="login-form" onSubmit={handleLoginSubmit} className="auth-form-fields" noValidate>
              <div className="auth-field">
                <label>
                  <span>Email đăng nhập</span>
                  <span className="auth-req-star">*</span>
                </label>
                <div className="auth-input-control">
                  <input
                    type="email"
                    name="email"
                    placeholder="name@greenhouse.com"
                    value={loginForm.email}
                    onChange={(e) => {
                      handleLoginChange(e);
                      if (loginEmailTouched) {
                        // Tiếp tục validate realtime sau khi đã chạm
                      }
                    }}
                    onBlur={() => setLoginEmailTouched(true)}
                    required
                    autoComplete="username"
                    style={showLoginEmailError ? { borderColor: "#ef4444", backgroundColor: "#fff5f5" } : {}}
                  />
                </div>
                {showLoginEmailError && (
                  <div
                    style={{
                      color: "#dc2626",
                      fontSize: "12.5px",
                      marginTop: "5px",
                      fontWeight: 600,
                      display: "flex",
                      alignItems: "center",
                      gap: "5px",
                    }}
                  >
                    <span>⚠️</span>
                    <span>Định dạng email không hợp lệ (ví dụ: user@example.com)</span>
                  </div>
                )}
              </div>

              <div className="auth-field">
                <label>
                  <span>Mật khẩu</span>
                  <span className="auth-req-star">*</span>
                </label>
                <PasswordInput
                  name="password"
                  placeholder="Nhập mật khẩu của bạn..."
                  value={loginForm.password}
                  onChange={handleLoginChange}
                  required
                  autoComplete="current-password"
                />
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "13px", marginTop: "2px" }}>
                <label style={{ display: "inline-flex", alignItems: "center", gap: "7px", cursor: "pointer", color: "#475569", margin: 0, fontWeight: 500 }}>
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    style={{ accentColor: "#1b4332", width: "15px", height: "15px" }}
                  />
                  <span>Ghi nhớ đăng nhập</span>
                </label>
                <a
                  href="#forgot"
                  onClick={(e) => {
                    e.preventDefault();
                    setShowForgotModal(true);
                  }}
                  style={{ color: "#1b4332", fontWeight: 600, textDecoration: "none" }}
                >
                  Quên mật khẩu?
                </a>
              </div>

              <button
                type="submit"
                className="auth-btn-primary"
                disabled={submitting}
              >
                {submitting ? (
                  <>
                    <svg className="spin-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <path d="M21 12a9 9 0 1 1-6.219-8.56" />
                    </svg>
                    <span>Đang kết nối...</span>
                  </>
                ) : (
                  <>
                    <span>Vào workspace</span>
                    <span className="auth-btn-arrow">→</span>
                  </>
                )}
              </button>

              <div className="auth-switch-footer">
                Bạn chưa có tài khoản?{" "}
                <button
                  type="button"
                  className="auth-switch-link"
                  onClick={() => switchTab("register")}
                >
                  Đăng ký tài khoản mới
                </button>
              </div>
            </form>
          ) : (
            /* ── FORM 2: ĐĂNG KÝ ── */
            <form key="register-form" onSubmit={handleRegisterSubmit} className="auth-form-fields" noValidate>
              <div className="auth-field">
                <label>
                  <span>Họ và tên</span>
                  <span className="auth-req-star">*</span>
                </label>
                <div className="auth-input-control">
                  <input
                    type="text"
                    name="name"
                    placeholder="VD: Nguyễn Văn An"
                    value={registerForm.name}
                    onChange={handleRegisterChange}
                    required
                    autoComplete="name"
                  />
                </div>
              </div>

              <div className="auth-field">
                <label>
                  <span>Email đăng nhập</span>
                  <span className="auth-req-star">*</span>
                </label>
                <div className="auth-input-control">
                  <input
                    type="email"
                    name="email"
                    placeholder="name@example.com"
                    value={registerForm.email}
                    onChange={handleRegisterChange}
                    required
                    autoComplete="email"
                  />
                </div>
              </div>

              <div className="auth-field">
                <label>
                  <span>Số điện thoại</span>
                  <span className="auth-req-star">*</span>
                </label>
                <div className="auth-input-control">
                  <input
                    type="tel"
                    name="phone"
                    placeholder="VD: 0912345678"
                    value={registerForm.phone}
                    onChange={handleRegisterChange}
                    required
                    autoComplete="tel"
                  />
                </div>
              </div>

              <div className="auth-field">
                <label>
                  <span>Mật khẩu</span>
                  <span className="auth-req-star">*</span>
                </label>
                <PasswordInput
                  name="password"
                  placeholder="Tối thiểu 8 ký tự..."
                  value={registerForm.password}
                  onChange={handleRegisterChange}
                  required
                  autoComplete="new-password"
                />

                {/* DANH SÁCH TIÊU CHUẨN MẬT KHẨU GỌN GÀNG GRID 2 CỘT */}
                {registerForm.password && (
                  <div className="auth-pwd-checklist">
                    <div className={`auth-rule-row ${pwdRules.minLength ? "valid" : ""}`}>
                      <span className="auth-rule-icon">{pwdRules.minLength ? "✓" : "○"}</span>
                      <span>Tối thiểu 8 ký tự</span>
                    </div>
                    <div className={`auth-rule-row ${pwdRules.hasLetter ? "valid" : ""}`}>
                      <span className="auth-rule-icon">{pwdRules.hasLetter ? "✓" : "○"}</span>
                      <span>Có chữ cái (a-z, A-Z)</span>
                    </div>
                    <div className={`auth-rule-row ${pwdRules.hasNumber ? "valid" : ""}`}>
                      <span className="auth-rule-icon">{pwdRules.hasNumber ? "✓" : "○"}</span>
                      <span>Có chữ số (0–9)</span>
                    </div>
                    <div className={`auth-rule-row ${pwdRules.hasSpecial ? "valid" : ""}`}>
                      <span className="auth-rule-icon">{pwdRules.hasSpecial ? "✓" : "○"}</span>
                      <span>Ký tự đặc biệt (!@#$)</span>
                    </div>
                  </div>
                )}
              </div>

              <div className="auth-field">
                <label>
                  <span>Xác nhận mật khẩu</span>
                  <span className="auth-req-star">*</span>
                </label>
                <PasswordInput
                  name="confirmPassword"
                  placeholder="Nhập lại mật khẩu..."
                  value={registerForm.confirmPassword}
                  onChange={handleRegisterChange}
                  required
                  autoComplete="new-password"
                />
                {registerForm.confirmPassword && (
                  <div
                    style={{
                      fontSize: "12px",
                      marginTop: "3px",
                      fontWeight: 600,
                      display: "flex",
                      alignItems: "center",
                      gap: "5px",
                      color: pwdRules.matchConfirm ? "#15803d" : "#ef4444",
                    }}
                  >
                    <span>{pwdRules.matchConfirm ? "✓ Mật khẩu xác nhận trùng khớp" : "✕ Mật khẩu chưa trùng khớp"}</span>
                  </div>
                )}
              </div>

              <button
                type="submit"
                className="auth-btn-primary"
                disabled={submitting}
              >
                {submitting ? (
                  <>
                    <svg className="spin-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <path d="M21 12a9 9 0 1 1-6.219-8.56" />
                    </svg>
                    <span>Đang khởi tạo tài khoản...</span>
                  </>
                ) : (
                  <>
                    <span>Tạo tài khoản mới</span>
                    <span className="auth-btn-arrow">→</span>
                  </>
                )}
              </button>

              <div className="auth-switch-footer">
                Bạn đã có tài khoản?{" "}
                <button
                  type="button"
                  className="auth-switch-link"
                  onClick={() => switchTab("login")}
                >
                  Đăng nhập ngay
                </button>
              </div>
            </form>
          )}

          {/* THÔNG BÁO ALERT */}
          {message && (
            <div
              className={`auth-alert-banner auth-toast-bar ${isSuccess ? "success" : "error"}`}
              style={{
                marginTop: "18px",
                padding: "12px 16px",
                borderRadius: "12px",
                fontSize: "13px",
                fontWeight: 600,
                display: "flex",
                alignItems: "center",
                gap: "8px",
                background: isSuccess ? "#ecfdf5" : "#fef2f2",
                color: isSuccess ? "#047857" : "#b91c1c",
                border: `1px solid ${isSuccess ? "#a7f3d0" : "#fecaca"}`,
              }}
            >
              <span>{isSuccess ? "✓" : "⚠"}</span>
              <span>{message}</span>
            </div>
          )}
        </div>
      </div>

      {/* MODAL QUÊN MẬT KHẨU TÙY CHỈNH THAY THẾ ALERT MẶC ĐỊNH */}
      {showForgotModal && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(15, 23, 42, 0.65)",
            backdropFilter: "blur(4px)",
            zIndex: 9999,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
            animation: "fadeIn 0.2s ease-out",
          }}
          onClick={() => setShowForgotModal(false)}
        >
          <div
            style={{
              backgroundColor: "#ffffff",
              borderRadius: "18px",
              boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.25)",
              maxWidth: "460px",
              width: "100%",
              padding: "28px",
              position: "relative",
              border: "1px solid #e2e8f0",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "14px", marginBottom: "16px" }}>
              <div
                style={{
                  width: "46px",
                  height: "46px",
                  borderRadius: "14px",
                  backgroundColor: "#ecfdf5",
                  color: "#059669",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "22px",
                  border: "1px solid #a7f3d0",
                }}
              >
                🔐
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: "18px", fontWeight: 700, color: "#0f172a" }}>
                  Hỗ trợ khôi phục mật khẩu
                </h3>
                <span style={{ fontSize: "12px", color: "#64748b" }}>
                  Hệ thống Quản lý GHGreenhouseFarm
                </span>
              </div>
            </div>

            <p style={{ fontSize: "14px", lineHeight: "1.6", color: "#334155", margin: "0 0 16px 0" }}>
              Vui lòng liên hệ Quản trị viên hệ thống để được hỗ trợ cấp lại mật khẩu.
            </p>

            <div
              style={{
                backgroundColor: "#f8fafc",
                border: "1px solid #e2e8f0",
                borderRadius: "12px",
                padding: "14px 16px",
                fontSize: "13px",
                color: "#1e293b",
                display: "flex",
                flexDirection: "column",
                gap: "10px",
                marginBottom: "20px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <span style={{ color: "#059669" }}>📧</span>
                <span style={{ color: "#64748b", minWidth: "115px" }}>Email Quản trị viên:</span>
                <strong>admin@greenhouse.com</strong>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <span style={{ color: "#059669" }}>📞</span>
                <span style={{ color: "#64748b", minWidth: "115px" }}>Hotline hỗ trợ:</span>
                <strong>0988 123 456 (Ext: 101)</strong>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <span style={{ color: "#059669" }}>🕒</span>
                <span style={{ color: "#64748b", minWidth: "115px" }}>Giờ tiếp nhận:</span>
                <span>Thứ 2 – Thứ 7 (08:00 – 17:30)</span>
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button
                type="button"
                onClick={() => setShowForgotModal(false)}
                style={{
                  padding: "10px 24px",
                  borderRadius: "10px",
                  backgroundColor: "#1b4332",
                  color: "#ffffff",
                  border: "none",
                  fontWeight: 600,
                  fontSize: "14px",
                  cursor: "pointer",
                }}
              >
                Đã hiểu / Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
