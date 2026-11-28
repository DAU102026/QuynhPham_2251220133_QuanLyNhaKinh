import { useState, useEffect, useMemo, useRef } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Package, User, KeyRound, LayoutDashboard, ArrowRight, Camera, Check, X } from "lucide-react";
import api from "../../api/client";
import { useAuth } from "../../context/AuthContext";
import usePermission from "../../hooks/usePermission";
import LoadingButton from "../../components/common/LoadingButton";
import PasswordInput from "../../components/common/PasswordInput";
import "./CustomerProfilePage.css";

export default function CustomerProfilePage() {
  const { user, updateUser } = useAuth();
  const { role, isStaffOrHigher } = usePermission();
  const [searchParams] = useSearchParams();

  const activeTabFromUrl = searchParams.get("tab") || "orders";
  const [activeTab, setActiveTab] = useState(activeTabFromUrl);

  const [orders, setOrders] = useState([]);
  const [loadingOrders, setLoadingOrders] = useState(true);

  // Profile Form
  const [profileForm, setProfileForm] = useState({
    name: user?.name || "",
    phone: user?.phone || "",
    address: user?.address || "",
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSuccess, setProfileSuccess] = useState("");

  // Avatar Management State
  const [avatarFile, setAvatarFile] = useState(null);
  const [avatarPreview, setAvatarPreview] = useState(null);
  const [avatarError, setAvatarError] = useState("");
  const [avatarSuccess, setAvatarSuccess] = useState("");
  const [savingAvatar, setSavingAvatar] = useState(false);
  const avatarInputRef = useRef(null);

  const handleAvatarSelect = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setAvatarError("");
    setAvatarSuccess("");

    // Kiểm tra định dạng ảnh (JPG, JPEG, PNG, WebP)
    const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
    const fileExt = file.name.split(".").pop()?.toLowerCase();
    const isAllowedExt = ["jpg", "jpeg", "png", "webp"].includes(fileExt);

    if (!allowedTypes.includes(file.type) && !isAllowedExt) {
      setAvatarError("Chỉ chấp nhận định dạng ảnh JPG, JPEG, PNG hoặc WebP.");
      if (avatarInputRef.current) avatarInputRef.current.value = "";
      return;
    }

    // Kiểm tra dung lượng (tối đa 5 MB)
    const MAX_SIZE = 5 * 1024 * 1024;
    if (file.size > MAX_SIZE) {
      setAvatarError("Dung lượng ảnh vượt quá giới hạn cho phép (tối đa 5 MB).");
      if (avatarInputRef.current) avatarInputRef.current.value = "";
      return;
    }

    setAvatarFile(file);
    setAvatarPreview(URL.createObjectURL(file));
  };

  const handleCancelAvatar = () => {
    if (avatarPreview) {
      URL.revokeObjectURL(avatarPreview);
    }
    setAvatarFile(null);
    setAvatarPreview(null);
    setAvatarError("");
    if (avatarInputRef.current) avatarInputRef.current.value = "";
  };

  const handleSaveAvatar = async () => {
    if (!avatarFile) return;
    setSavingAvatar(true);
    setAvatarError("");
    setAvatarSuccess("");

    try {
      const fd = new FormData();
      fd.append("image", avatarFile);
      // Gửi kèm name hiện tại để backend validate đầy đủ
      if (user?.name) fd.append("name", user.name);

      const res = await api.patch("/user/profile", fd);
      const updatedUser = res.data?.user || res.data?.data;

      if (updatedUser) {
        if (updateUser) updateUser(updatedUser);
        setAvatarSuccess("Cập nhật ảnh đại diện mới thành công!");
        setAvatarFile(null);
        setAvatarPreview(null);
        if (avatarInputRef.current) avatarInputRef.current.value = "";

        // Thông báo toàn cục cho Header, Navbar, Dropdown
        window.dispatchEvent(
          new CustomEvent("user-profile-updated", { detail: updatedUser })
        );
        window.dispatchEvent(new Event("auth-change"));
      } else {
        throw new Error("Không nhận được dữ liệu phản hồi.");
      }
    } catch (err) {
      console.error("Lỗi cập nhật ảnh đại diện:", err);
      setAvatarError(err.response?.data?.message || "Không thể tải lên ảnh đại diện. Vui lòng thử lại sau.");
    } finally {
      setSavingAvatar(false);
    }
  };

  // Password Form
  const [pwdForm, setPwdForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [savingPwd, setSavingPwd] = useState(false);
  const [pwdError, setPwdError] = useState("");
  const [pwdSuccess, setPwdSuccess] = useState("");

  // Phân tích chính sách mật khẩu thời gian thực
  const pwdRules = useMemo(() => {
    const pwd = pwdForm.newPassword || "";
    return {
      minLength: pwd.length >= 8,
      hasUpper: /[A-Z]/.test(pwd),
      hasLower: /[a-z]/.test(pwd),
      hasDigit: /[0-9]/.test(pwd),
      hasSpecial: /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?~`]/.test(pwd),
      matchConfirm: Boolean(pwd && pwd === pwdForm.confirmPassword),
    };
  }, [pwdForm.newPassword, pwdForm.confirmPassword]);

  const isPolicySatisfied =
    pwdRules.minLength &&
    pwdRules.hasUpper &&
    pwdRules.hasLower &&
    pwdRules.hasDigit &&
    pwdRules.hasSpecial;

  // Thanh đo độ mạnh mật khẩu (Password Strength Bar)
  const strength = useMemo(() => {
    const pwd = pwdForm.newPassword || "";
    if (!pwd) return { score: 0, label: "", color: "#cbd5e1", percent: 0 };
    let passed = 0;
    if (pwd.length >= 8) passed++;
    if (pwd.length >= 12) passed++;
    if (/[A-Z]/.test(pwd)) passed++;
    if (/[a-z]/.test(pwd)) passed++;
    if (/[0-9]/.test(pwd)) passed++;
    if (/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?~`]/.test(pwd)) passed++;

    if (passed <= 2) return { score: 1, label: "Yếu", color: "#ef4444", percent: 25 };
    if (passed <= 4) return { score: 2, label: "Trung bình", color: "#f59e0b", percent: 50 };
    if (passed === 5) return { score: 3, label: "Khá", color: "#3b82f6", percent: 75 };
    return { score: 4, label: "Mạnh", color: "#10b981", percent: 100 };
  }, [pwdForm.newPassword]);

  useEffect(() => {
    const fetchOrders = async () => {
      setLoadingOrders(true);
      try {
        const res = await api.get("/public/orders/my-orders");
        if (res.data?.success) {
          setOrders(res.data.data);
        }
      } catch (err) {
        console.error("Failed to load user orders", err);
      } finally {
        setLoadingOrders(false);
      }
    };
    fetchOrders();
  }, []);

  const handleProfileSubmit = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileSuccess("");
    try {
      const res = await api.put("/auth/profile", profileForm);
      if (res.data?.success) {
        if (updateUser) updateUser(res.data.data);
        setProfileSuccess("Cập nhật thông tin tài khoản thành công!");
      }
    } catch (err) {
      console.error("Profile update error", err);
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    setPwdError("");
    setPwdSuccess("");

    if (!pwdForm.currentPassword) {
      setPwdError("Vui lòng nhập mật khẩu hiện tại.");
      return;
    }
    if (!isPolicySatisfied) {
      setPwdError("Mật khẩu mới phải có tối thiểu 8 ký tự, có ít nhất 1 chữ hoa, 1 chữ thường, 1 số và 1 ký tự đặc biệt.");
      return;
    }
    if (pwdForm.newPassword !== pwdForm.confirmPassword) {
      setPwdError("Mật khẩu xác nhận không trùng khớp.");
      return;
    }

    setSavingPwd(true);
    try {
      const res = await api.post("/user/change-password", {
        currentPassword: pwdForm.currentPassword,
        newPassword: pwdForm.newPassword,
      });
      if (res.data?.success) {
        setPwdSuccess("Đổi mật khẩu thành công! Hãy ghi nhớ mật khẩu mới của bạn.");
        setPwdForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
      }
    } catch (err) {
      setPwdError(err?.response?.data?.message || "Đổi mật khẩu thất bại. Vui lòng kiểm tra mật khẩu hiện tại.");
    } finally {
      setSavingPwd(false);
    }
  };

  const formatPrice = (val) =>
    new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(val || 0);

  const getStatusBadge = (status) => {
    switch ((status || "").toUpperCase()) {
      case "PENDING":
        return <span className="order-badge pending">⏳ Chờ xác nhận</span>;
      case "PROCESSING":
        return <span className="order-badge processing">🌾 Đang chuẩn bị & Thu hoạch</span>;
      case "SHIPPING":
        return <span className="order-badge shipping">🚚 Đang giao hàng</span>;
      case "COMPLETED":
        return <span className="order-badge completed">✓ Đã giao thành công</span>;
      case "CANCELLED":
        return <span className="order-badge cancelled">✕ Đã hủy</span>;
      default:
        return <span className="order-badge">{status}</span>;
    }
  };

  return (
    <div className="cust-profile-page">
      <div className="profile-container">
        {/* Profile Header Banner */}
        <div className="profile-header-card">
          <div className="profile-avatar-outer">
            <div className={`profile-avatar-box ${avatarPreview ? "has-preview" : ""}`}>
              {avatarPreview ? (
                <img src={avatarPreview} alt="Xem trước ảnh đại diện" />
              ) : user?.image ? (
                <img src={user.image} alt={user.name} />
              ) : (
                <span>{user?.name?.[0]?.toUpperCase() || "U"}</span>
              )}
            </div>

            <input
              ref={avatarInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              style={{ display: "none" }}
              onChange={handleAvatarSelect}
            />

            {!avatarPreview ? (
              <button
                type="button"
                className="btn-change-avatar"
                onClick={() => avatarInputRef.current?.click()}
                title="Chọn ảnh từ thiết bị (JPG, PNG, WebP tối đa 5MB)"
              >
                <Camera size={14} />
                <span>Thay đổi ảnh đại diện</span>
              </button>
            ) : (
              <div className="avatar-preview-actions">
                <span className="avatar-preview-badge">📷 Ảnh xem trước</span>
                <div className="avatar-btn-group">
                  <button
                    type="button"
                    className="btn-save-avatar"
                    onClick={handleSaveAvatar}
                    disabled={savingAvatar}
                  >
                    <Check size={13} />
                    <span>{savingAvatar ? "Đang lưu..." : "Lưu ảnh"}</span>
                  </button>
                  <button
                    type="button"
                    className="btn-cancel-avatar"
                    onClick={handleCancelAvatar}
                    disabled={savingAvatar}
                  >
                    <X size={13} />
                    <span>Hủy</span>
                  </button>
                </div>
              </div>
            )}

            {avatarError && <p className="avatar-error-text">⚠️ {avatarError}</p>}
            {avatarSuccess && <p className="avatar-success-text">✓ {avatarSuccess}</p>}
          </div>

          <div className="profile-header-info">
            <h2>{user?.name || "Khách Hàng Nông Trại"}</h2>
            <p>{user?.email}</p>
            <div className="profile-tags-row">
              <span className="profile-role-badge">
                {role === "admin"
                  ? "🛡️ Quản trị viên (Admin)"
                  : role === "manager"
                  ? "👔 Quản lý (Manager)"
                  : role === "staff"
                  ? "👨‍🌾 Nhân viên kỹ thuật"
                  : "🌱 Thành viên Thân Thiết"}
              </span>
              {isStaffOrHigher && (
                <Link to="/workspace" className="btn-goto-workspace">
                  <LayoutDashboard size={14} strokeWidth={2} />
                  <span>Vào Trang Quản Trị</span>
                  <ArrowRight size={12} strokeWidth={2} />
                </Link>
              )}
            </div>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="profile-tabs">
          <button
            type="button"
            className={`profile-tab-btn ${activeTab === "orders" ? "active" : ""}`}
            onClick={() => setActiveTab("orders")}
          >
            <Package size={16} strokeWidth={2} />
            <span>Đơn Hàng Của Tôi ({orders.length})</span>
          </button>
          <button
            type="button"
            className={`profile-tab-btn ${activeTab === "info" ? "active" : ""}`}
            onClick={() => setActiveTab("info")}
          >
            <User size={16} strokeWidth={2} />
            <span>Thông Tin Cá Nhân</span>
          </button>
          <button
            type="button"
            className={`profile-tab-btn ${activeTab === "password" ? "active" : ""}`}
            onClick={() => setActiveTab("password")}
          >
            <KeyRound size={16} strokeWidth={2} />
            <span>Đổi Mật Khẩu</span>
          </button>
        </div>

        {/* Tab Contents */}
        <div className="profile-tab-content">
          {/* TAB 1: ORDERS */}
          {activeTab === "orders" && (
            <div className="profile-orders-section">
              {loadingOrders ? (
                <div className="orders-loading">
                  <div className="cust-spinner" />
                  <p>Đang tải danh sách đơn hàng...</p>
                </div>
              ) : orders.length === 0 ? (
                <div className="orders-empty-box">
                  <span className="empty-icon">🔍</span>
                  <h3>Chưa có dữ liệu đơn hàng</h3>
                  <p>Bạn có thể tra cứu nguồn gốc và thông tin lô nông sản sạch tại mục Truy xuất QR.</p>
                  <Link to="/traceability" className="btn-shop-now">
                    Tra cứu Truy xuất nguồn gốc
                  </Link>
                </div>
              ) : (
                <div className="orders-list">
                  {orders.map((o) => (
                    <div key={o._id} className="order-card">
                      <div className="order-card-header">
                        <div>
                          <strong className="order-code">Đơn hàng #{o.orderCode}</strong>
                          <span className="order-date">
                            Đặt lúc:{" "}
                            {new Date(o.createdAt).toLocaleString("vi-VN", {
                              day: "2-digit",
                              month: "2-digit",
                              year: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                        <div>{getStatusBadge(o.status)}</div>
                      </div>

                      {/* Items */}
                      <div className="order-items-list">
                        {o.items?.map((item, idx) => (
                          <div key={idx} className="order-item-row">
                            <div className="order-item-thumb">
                              {item.image ? (
                                <img src={item.image} alt={item.name} />
                              ) : (
                                <span>🥬</span>
                              )}
                            </div>
                            <div className="order-item-name-box">
                              <strong>{item.name}</strong>
                              <small>
                                Số lượng: {item.quantity} {item.unit} × {formatPrice(item.price)}
                              </small>
                            </div>
                            <div className="order-item-trace-col">
                              {item.batchCode && (
                                <Link
                                  to={`/traceability?code=${item.batchCode}`}
                                  className="btn-item-trace"
                                  title="Xem chứng thư nguồn gốc"
                                >
                                  🔍 Phả hệ: {item.batchCode}
                                </Link>
                              )}
                            </div>
                            <div className="order-item-subtotal">
                              <strong>{formatPrice(item.price * item.quantity)}</strong>
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Footer */}
                      <div className="order-card-footer">
                        <div className="order-shipping-summary">
                          <span>📍 Giao tới: {o.shippingAddress}</span>
                          {o.customerPhone && <span>📞 {o.customerPhone}</span>}
                        </div>
                        <div className="order-total-box">
                          <span>Tổng tiền:</span>
                          <strong className="order-total-val">{formatPrice(o.totalAmount)}</strong>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: EDIT PROFILE */}
          {activeTab === "info" && (
            <div className="profile-form-box">
              <h3>Thông Tin Tài Khoản</h3>
              <p>Cập nhật số điện thoại và địa chỉ nhận rau để hệ thống điền tự động khi đặt hàng.</p>

              {profileSuccess && (
                <div className="profile-alert success">
                  <span>✓</span> {profileSuccess}
                </div>
              )}

              <form onSubmit={handleProfileSubmit} className="profile-form">
                <div className="form-group">
                  <label>Họ và tên</label>
                  <input
                    type="text"
                    value={profileForm.name}
                    onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
                    required
                  />
                </div>

                <div className="form-group">
                  <label>Email (Không thể thay đổi)</label>
                  <input type="email" value={user?.email || ""} disabled />
                </div>

                <div className="form-group">
                  <label>Số điện thoại nhận hàng</label>
                  <input
                    type="tel"
                    value={profileForm.phone}
                    onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                    placeholder="0988 123 456"
                  />
                </div>

                <div className="form-group">
                  <label>Địa chỉ nhận rau sạch mặc định</label>
                  <input
                    type="text"
                    value={profileForm.address}
                    onChange={(e) => setProfileForm({ ...profileForm, address: e.target.value })}
                    placeholder="Số nhà, đường, phường/xã, quận/huyện..."
                  />
                </div>

                <LoadingButton
                  type="submit"
                  loading={savingProfile}
                  loadingText="Đang lưu..."
                  variant="primary"
                >
                  Lưu Thay Đổi
                </LoadingButton>
              </form>
            </div>
          )}

          {/* TAB 3: PASSWORD */}
          {activeTab === "password" && (
            <div className="profile-form-box">
              <h3>Đổi Mật Khẩu Đăng Nhập</h3>
              <p>Để bảo mật tài khoản, vui lòng đặt mật khẩu có ít nhất 6 ký tự.</p>

              {pwdError && (
                <div className="profile-alert error">
                  <span>⚠️</span> {pwdError}
                </div>
              )}
              {pwdSuccess && (
                <div className="profile-alert success">
                  <span>✓</span> {pwdSuccess}
                </div>
              )}

              <form onSubmit={handlePasswordSubmit} className="profile-form">
                <div className="form-group">
                  <label>Mật khẩu hiện tại *</label>
                  <PasswordInput
                    name="currentPassword"
                    value={pwdForm.currentPassword}
                    onChange={(e) => {
                      setPwdError("");
                      setPwdForm({ ...pwdForm, currentPassword: e.target.value });
                    }}
                    placeholder="Nhập mật khẩu hiện tại của bạn"
                    required
                    autoComplete="current-password"
                  />
                </div>

                <div className="form-group">
                  <label>Mật khẩu mới *</label>
                  <PasswordInput
                    name="newPassword"
                    value={pwdForm.newPassword}
                    onChange={(e) => {
                      setPwdError("");
                      setPwdForm({ ...pwdForm, newPassword: e.target.value });
                    }}
                    placeholder="Tối thiểu 8 ký tự, có chữ hoa, thường, số, ký tự đặc biệt"
                    required
                    autoComplete="new-password"
                  />

                  {/* THANH ĐO ĐỘ MẠNH MẬT KHẨU (PASSWORD STRENGTH BAR) */}
                  {pwdForm.newPassword && (
                    <div style={{ marginTop: "8px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "4px" }}>
                        <span style={{ fontSize: "12px", color: "#64748b" }}>Độ mạnh mật khẩu:</span>
                        <span style={{ fontSize: "12px", fontWeight: 700, color: strength.color }}>
                          {strength.label}
                        </span>
                      </div>
                      <div
                        style={{
                          height: "6px",
                          width: "100%",
                          backgroundColor: "#e2e8f0",
                          borderRadius: "999px",
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            height: "100%",
                            width: `${strength.percent}%`,
                            backgroundColor: strength.color,
                            transition: "all 0.3s ease",
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {/* THÔNG BÁO LỖI MÀU ĐỎ DƯỚI Ô NHẬP NẾU CHƯA ĐẠT CHÍNH SÁCH */}
                  {pwdForm.newPassword && !isPolicySatisfied && (
                    <small
                      style={{
                        fontSize: "12.5px",
                        color: "#dc2626",
                        marginTop: "6px",
                        display: "flex",
                        alignItems: "center",
                        gap: "5px",
                        fontWeight: 600,
                      }}
                    >
                      <span>⚠️</span>
                      <span>Mật khẩu phải tối thiểu 8 ký tự, có ít nhất 1 chữ hoa, 1 chữ thường, 1 số và 1 ký tự đặc biệt.</span>
                    </small>
                  )}

                  {/* CHECKLIST TIÊU CHUẨN MẬT KHẨU */}
                  {pwdForm.newPassword && (
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                        gap: "6px",
                        marginTop: "8px",
                        padding: "8px 12px",
                        backgroundColor: "#f8fafc",
                        borderRadius: "8px",
                        border: "1px solid #e2e8f0",
                        fontSize: "12px",
                      }}
                    >
                      <div style={{ color: pwdRules.minLength ? "#16a34a" : "#64748b", display: "flex", alignItems: "center", gap: "5px" }}>
                        <span>{pwdRules.minLength ? "✓" : "○"}</span>
                        <span>Tối thiểu 8 ký tự</span>
                      </div>
                      <div style={{ color: pwdRules.hasUpper ? "#16a34a" : "#64748b", display: "flex", alignItems: "center", gap: "5px" }}>
                        <span>{pwdRules.hasUpper ? "✓" : "○"}</span>
                        <span>Chữ in hoa (A-Z)</span>
                      </div>
                      <div style={{ color: pwdRules.hasLower ? "#16a34a" : "#64748b", display: "flex", alignItems: "center", gap: "5px" }}>
                        <span>{pwdRules.hasLower ? "✓" : "○"}</span>
                        <span>Chữ thường (a-z)</span>
                      </div>
                      <div style={{ color: pwdRules.hasDigit ? "#16a34a" : "#64748b", display: "flex", alignItems: "center", gap: "5px" }}>
                        <span>{pwdRules.hasDigit ? "✓" : "○"}</span>
                        <span>Chữ số (0–9)</span>
                      </div>
                      <div style={{ color: pwdRules.hasSpecial ? "#16a34a" : "#64748b", display: "flex", alignItems: "center", gap: "5px" }}>
                        <span>{pwdRules.hasSpecial ? "✓" : "○"}</span>
                        <span>Ký tự đặc biệt (!@#$...)</span>
                      </div>
                    </div>
                  )}
                </div>

                <div className="form-group">
                  <label>Xác nhận lại mật khẩu mới *</label>
                  <PasswordInput
                    name="confirmPassword"
                    value={pwdForm.confirmPassword}
                    onChange={(e) => {
                      setPwdError("");
                      setPwdForm({ ...pwdForm, confirmPassword: e.target.value });
                    }}
                    placeholder="Nhập lại mật khẩu mới"
                    required
                    autoComplete="new-password"
                  />
                  {pwdForm.confirmPassword && (
                    <small
                      style={{
                        fontSize: "12px",
                        color:
                          pwdRules.matchConfirm
                            ? "#16a34a"
                            : "#dc2626",
                        marginTop: "4px",
                        display: "flex",
                        alignItems: "center",
                        gap: "4px",
                        fontWeight: 600,
                      }}
                    >
                      {pwdRules.matchConfirm
                        ? "✓ Mật khẩu xác nhận trùng khớp"
                        : "✕ Mật khẩu xác nhận chưa trùng khớp"}
                    </small>
                  )}
                </div>

                <LoadingButton
                  type="submit"
                  loading={savingPwd}
                  disabled={!isPolicySatisfied || savingPwd || !pwdForm.currentPassword || pwdForm.newPassword !== pwdForm.confirmPassword}
                  loadingText="Đang đổi..."
                  variant="primary"
                >
                  Cập Nhật Mật Khẩu
                </LoadingButton>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
