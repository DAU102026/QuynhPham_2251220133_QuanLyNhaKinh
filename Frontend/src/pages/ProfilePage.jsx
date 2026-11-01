import { useState, useEffect, useRef, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import api from "../api/client";
import PasswordInput from "../components/common/PasswordInput";

/* ── helpers ── */
const GENDER_OPTIONS = [
  { value: "", label: "-- Chọn giới tính --" },
  { value: "male", label: "Nam" },
  { value: "female", label: "Nữ" },
  { value: "other", label: "Khác" },
];

const ROLE_LABEL = {
  admin: "Quản trị viên",
  manager: "Quản lý",
  staff: "Nhân viên",
  user: "Người dùng",
};

function Toast({ message, type, onClose }) {
  useEffect(() => {
    const t = setTimeout(onClose, 3500);
    return () => clearTimeout(t);
  }, [onClose]);
  return (
    <div className={`profile-toast profile-toast--${type}`}>
      <span>{type === "success" ? "✅" : "❌"}</span>
      {message}
    </div>
  );
}

function Spinner() {
  return <div className="profile-spinner" aria-label="Đang tải..." />;
}

/* ── Tab: Thông tin hồ sơ ── */
function ProfileTab({ user, onSaved }) {
  const [form, setForm] = useState({
    name: user.name ?? "",
    phone: user.phone ?? "",
    gender: user.gender ?? "",
    dateOfBirth: user.dateOfBirth ? user.dateOfBirth.slice(0, 10) : "",
  });
  const [avatarFile, setAvatarFile] = useState(null);
  const [avatarPreview, setAvatarPreview] = useState(user.image ?? null);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState(null);
  const fileRef = useRef();

  const validate = () => {
    const errs = {};
    if (!form.name.trim()) errs.name = "Họ tên không được để trống";
    else if (form.name.trim().length < 2) errs.name = "Họ tên phải ít nhất 2 ký tự";
    if (form.phone && !/^0\d{9}$/.test(form.phone))
      errs.phone = "Số điện thoại phải gồm 10 chữ số và bắt đầu bằng 0.";
    if (avatarFile && avatarFile.size > 5 * 1024 * 1024)
      errs.avatar = "Avatar tối đa 5MB";
    if (avatarFile && !["image/jpeg", "image/png", "image/webp"].includes(avatarFile.type))
      errs.avatar = "Chỉ hỗ trợ JPG, PNG hoặc WebP";
    return errs;
  };

  const handleAvatarChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setAvatarFile(file);
    setAvatarPreview(URL.createObjectURL(file));
    setErrors((prev) => ({ ...prev, avatar: undefined }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const errs = validate();
    if (Object.keys(errs).length > 0) { setErrors(errs); return; }

    const hasAvatar = Boolean(avatarFile);
    const hasNameChanged = form.name.trim() !== (user.name ?? "").trim();
    const hasPhoneChanged = form.phone.trim() !== (user.phone ?? "").trim();
    const hasGenderChanged = form.gender !== (user.gender ?? "");
    const hasDobChanged = form.dateOfBirth !== (user.dateOfBirth?.slice(0, 10) ?? "");

    if (!hasAvatar && !hasNameChanged && !hasPhoneChanged && !hasGenderChanged && !hasDobChanged) {
      setToast({ message: "Không có thông tin nào thay đổi", type: "error" });
      return;
    }

    setSaving(true);
    try {
      const fd = new FormData();
      // Luôn gửi name hợp lệ để đảm bảo payload
      fd.append("name", form.name.trim());
      fd.append("phone", form.phone.trim());
      fd.append("gender", form.gender || "");
      fd.append("dateOfBirth", form.dateOfBirth || "");
      if (avatarFile) fd.append("image", avatarFile);

      const res = await api.patch("/user/profile", fd);
      const updatedUser = res.data.user;
      setToast({ message: "Cập nhật hồ sơ thành công!", type: "success" });
      onSaved(updatedUser);
      setAvatarFile(null);
      if (updatedUser.image) {
        setAvatarPreview(updatedUser.image);
      }
      // Bắn event để UserDropdown ở Header cập nhật ngay lập tức
      window.dispatchEvent(
        new CustomEvent("user-profile-updated", { detail: updatedUser })
      );
    } catch (err) {
      const msg = err.response?.data?.message ?? "Có lỗi xảy ra, thử lại sau";
      setToast({ message: msg, type: "error" });
    } finally {
      setSaving(false);
    }
  };

  const initial = user.name?.charAt(0)?.toUpperCase() ?? "U";

  return (
    <form className="profile-form" onSubmit={handleSubmit} noValidate>
      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}

      {/* Avatar */}
      <div className="profile-avatar-section">
        <div className="profile-avatar-wrap">
          {avatarPreview ? (
            <img src={avatarPreview} alt="Avatar" className="profile-avatar-img" />
          ) : (
            <span className="profile-avatar-letter">{initial}</span>
          )}
          <button
            type="button"
            className="profile-avatar-edit-btn"
            onClick={() => fileRef.current?.click()}
            title="Đổi ảnh"
          >
            📷
          </button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={handleAvatarChange}
        />
        {errors.avatar && <p className="field-error">{errors.avatar}</p>}
        <p className="profile-avatar-hint">JPG, PNG, WebP · Tối đa 5MB</p>
      </div>

      {/* Editable fields */}
      <div className="profile-fields">
        <div className="profile-field">
          <label>Họ và tên *</label>
          <input
            type="text"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Nhập họ và tên"
            className={errors.name ? "input-error" : ""}
          />
          {errors.name && <p className="field-error">{errors.name}</p>}
        </div>

        <div className="profile-field">
          <label>Số điện thoại</label>
          <input
            type="tel"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            placeholder="0xxxxxxxxx"
            className={errors.phone ? "input-error" : ""}
          />
          {errors.phone && <p className="field-error">{errors.phone}</p>}
        </div>

        <div className="profile-field">
          <label>Giới tính</label>
          <select
            value={form.gender}
            onChange={(e) => setForm({ ...form, gender: e.target.value })}
          >
            {GENDER_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>

        <div className="profile-field">
          <label>Ngày sinh</label>
          <input
            type="date"
            value={form.dateOfBirth}
            max={new Date().toISOString().slice(0, 10)}
            onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
          />
        </div>
      </div>

      {/* Read-only info */}
      <div className="profile-readonly-section">
        <h4>Thông tin hệ thống</h4>
        <div className="profile-readonly-grid">
          <div className="profile-readonly-item">
            <span className="pro-label">Email</span>
            <span className="pro-value">{user.email}</span>
          </div>
          <div className="profile-readonly-item">
            <span className="pro-label">User ID</span>
            <span className="pro-value pro-mono">{user._id}</span>
          </div>
          <div className="profile-readonly-item">
            <span className="pro-label">Vai trò</span>
            <span className={`pro-value role-badge role-${user.role}`}>
              {ROLE_LABEL[user.role] ?? user.role}
            </span>
          </div>
          <div className="profile-readonly-item">
            <span className="pro-label">Ngày tham gia</span>
            <span className="pro-value">
              {new Date(user.createdAt).toLocaleDateString("vi-VN", {
                day: "2-digit", month: "2-digit", year: "numeric",
              })}
            </span>
          </div>
        </div>
      </div>

      <div className="profile-form-footer">
        <button type="submit" className="submit-button" disabled={saving}>
          {saving ? "Đang lưu..." : "Lưu thay đổi"}
        </button>
      </div>
    </form>
  );
}

/* ── Tab: Đổi mật khẩu ── */
function PasswordTab() {
  const [form, setForm] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState(null);

  // Phân tích chính sách mật khẩu thời gian thực
  const pwdRules = useMemo(() => {
    const pwd = form.newPassword || "";
    return {
      minLength: pwd.length >= 8,
      hasUpper: /[A-Z]/.test(pwd),
      hasLower: /[a-z]/.test(pwd),
      hasDigit: /[0-9]/.test(pwd),
      hasSpecial: /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?~`]/.test(pwd),
      matchConfirm: Boolean(pwd && pwd === form.confirmPassword),
    };
  }, [form.newPassword, form.confirmPassword]);

  const isPolicySatisfied =
    pwdRules.minLength &&
    pwdRules.hasUpper &&
    pwdRules.hasLower &&
    pwdRules.hasDigit &&
    pwdRules.hasSpecial;

  // Thanh đo độ mạnh mật khẩu
  const strength = useMemo(() => {
    const pwd = form.newPassword || "";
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
  }, [form.newPassword]);

  const validate = () => {
    const errs = {};
    if (!form.currentPassword) errs.currentPassword = "Nhập mật khẩu hiện tại";
    if (!form.newPassword) {
      errs.newPassword = "Nhập mật khẩu mới";
    } else if (!isPolicySatisfied) {
      errs.newPassword = "Mật khẩu phải tối thiểu 8 ký tự, có chữ hoa, chữ thường, số và ký tự đặc biệt";
    }
    if (!form.confirmPassword) {
      errs.confirmPassword = "Nhập lại mật khẩu mới";
    } else if (form.newPassword !== form.confirmPassword) {
      errs.confirmPassword = "Mật khẩu xác nhận không khớp";
    }
    return errs;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const errs = validate();
    if (Object.keys(errs).length > 0) { setErrors(errs); return; }
    setSaving(true);
    try {
      await api.patch("/user/change-password", {
        currentPassword: form.currentPassword,
        newPassword: form.newPassword,
      });
      setToast({ message: "Đổi mật khẩu thành công!", type: "success" });
      setForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
      setErrors({});
    } catch (err) {
      const msg = err.response?.data?.message ?? "Có lỗi xảy ra";
      setToast({ message: msg, type: "error" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="profile-form" onSubmit={handleSubmit} noValidate>
      {toast && (
        <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />
      )}
      <div className="profile-fields">
        <div className="profile-field profile-field--full">
          <label>Mật khẩu hiện tại *</label>
          <PasswordInput
            value={form.currentPassword}
            onChange={(e) => {
              setErrors((prev) => ({ ...prev, currentPassword: undefined }));
              setForm({ ...form, currentPassword: e.target.value });
            }}
            placeholder="Nhập mật khẩu hiện tại"
            inputClassName={errors.currentPassword ? "input-error" : ""}
            autoComplete="current-password"
          />
          {errors.currentPassword && <p className="field-error">{errors.currentPassword}</p>}
        </div>

        <div className="profile-field profile-field--full">
          <label>Mật khẩu mới *</label>
          <PasswordInput
            value={form.newPassword}
            onChange={(e) => {
              setErrors((prev) => ({ ...prev, newPassword: undefined }));
              setForm({ ...form, newPassword: e.target.value });
            }}
            placeholder="Tối thiểu 8 ký tự, gồm chữ hoa, thường, số, ký tự đặc biệt"
            inputClassName={errors.newPassword || (form.newPassword && !isPolicySatisfied) ? "input-error" : ""}
            autoComplete="new-password"
          />

          {/* THANH ĐO ĐỘ MẠNH MẬT KHẨU (PASSWORD STRENGTH BAR) */}
          {form.newPassword && (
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

          {/* THÔNG BÁO LỖI MÀU ĐỎ DƯỚI Ô NHẬP MẬT KHẨU MỚI NẾU CHƯA ĐẠT CHÍNH SÁCH */}
          {form.newPassword && !isPolicySatisfied && (
            <p
              style={{
                color: "#dc2626",
                fontSize: "12.5px",
                marginTop: "6px",
                fontWeight: 600,
                display: "flex",
                alignItems: "center",
                gap: "5px",
              }}
            >
              <span>⚠️</span>
              <span>Mật khẩu phải tối thiểu 8 ký tự, có ít nhất 1 chữ hoa, 1 chữ thường, 1 số và 1 ký tự đặc biệt.</span>
            </p>
          )}

          {/* CHECKLIST CHÍNH SÁCH BẢO MẬT */}
          {form.newPassword && (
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

        <div className="profile-field profile-field--full">
          <label>Xác nhận mật khẩu mới *</label>
          <PasswordInput
            value={form.confirmPassword}
            onChange={(e) => {
              setErrors((prev) => ({ ...prev, confirmPassword: undefined }));
              setForm({ ...form, confirmPassword: e.target.value });
            }}
            placeholder="Nhập lại mật khẩu mới"
            inputClassName={errors.confirmPassword ? "input-error" : ""}
            autoComplete="new-password"
          />
          {errors.confirmPassword && <p className="field-error">{errors.confirmPassword}</p>}
          {form.confirmPassword && (
            <p
              style={{
                fontSize: "12px",
                marginTop: "4px",
                fontWeight: 600,
                color: pwdRules.matchConfirm ? "#16a34a" : "#dc2626",
                display: "flex",
                alignItems: "center",
                gap: "4px",
              }}
            >
              <span>{pwdRules.matchConfirm ? "✓ Mật khẩu xác nhận trùng khớp" : "✕ Mật khẩu xác nhận chưa trùng khớp"}</span>
            </p>
          )}
        </div>
      </div>

      <div className="profile-form-footer">
        <button
          type="submit"
          className="submit-button"
          disabled={saving || !isPolicySatisfied || !form.currentPassword || form.newPassword !== form.confirmPassword}
          title={!isPolicySatisfied ? "Vui lòng nhập mật khẩu thỏa mãn chính sách bảo mật" : ""}
          style={(!isPolicySatisfied || !form.currentPassword || form.newPassword !== form.confirmPassword) ? { opacity: 0.5, cursor: "not-allowed" } : {}}
        >
          {saving ? "Đang lưu..." : "Đổi mật khẩu"}
        </button>
      </div>
    </form>
  );
}

/* ── Main ProfilePage ── */
export default function ProfilePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get("tab") === "password" ? "password" : "profile";

  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(null);

  useEffect(() => {
    api.get("/user/profile")
      .then((res) => setUser(res.data.user))
      .catch(() => setFetchError("Không thể tải thông tin hồ sơ"))
      .finally(() => setLoading(false));
  }, []);

  const handleSaved = (updatedUser) => setUser(updatedUser);

  const setTab = (tab) => {
    if (tab === "profile") searchParams.delete("tab");
    else searchParams.set("tab", tab);
    setSearchParams(searchParams);
  };

  return (
    <div className="page-stack">
      <div className="page-heading">
        <div>
          <p className="eyebrow">TÀI KHOẢN</p>
          <h2 style={{ margin: "4px 0 0", fontSize: 22 }}>Hồ sơ cá nhân</h2>
        </div>
      </div>

      <div className="profile-page-layout">
        {/* Tab switcher */}
        <div className="profile-tabs">
          <button
            type="button"
            className={`profile-tab-btn${activeTab === "profile" ? " active" : ""}`}
            onClick={() => setTab("profile")}
          >
            👤 Thông tin cá nhân
          </button>
          <button
            type="button"
            className={`profile-tab-btn${activeTab === "password" ? " active" : ""}`}
            onClick={() => setTab("password")}
          >
            🔑 Đổi mật khẩu
          </button>
        </div>

        {/* Content */}
        <div className="profile-card">
          {loading ? (
            <div className="profile-loading"><Spinner /><p>Đang tải hồ sơ...</p></div>
          ) : fetchError ? (
            <div className="profile-error">{fetchError}</div>
          ) : activeTab === "profile" ? (
            <ProfileTab user={user} onSaved={handleSaved} />
          ) : (
            <PasswordTab />
          )}
        </div>
      </div>
    </div>
  );
}

