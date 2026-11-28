import { Link } from "react-router-dom";

const ROLE_NAMES = {
  admin: "Quản trị viên (Admin)",
  manager: "Quản lý (Manager)",
  staff: "Kỹ thuật viên / Nhân viên (Staff)",
  user: "Người dùng (User)",
};

export default function ForbiddenPage({ requiredRoles = [], currentRole = "user" }) {
  return (
    <div className="forbidden-container">
      <div className="forbidden-card">
        <div className="forbidden-icon">🚫</div>
        <h1 className="forbidden-title">403 - Quyền truy cập bị từ chối</h1>
        <p className="forbidden-desc">
          Tài khoản của bạn hiện có vai trò:{" "}
          <strong>{ROLE_NAMES[currentRole] || currentRole}</strong>.
          <br />
          Bạn không có đủ thẩm quyền để truy cập trang này.
        </p>

        {requiredRoles.length > 0 && (
          <div className="forbidden-roles-box">
            <span className="forbidden-roles-label">Yêu cầu một trong các quyền:</span>
            <div className="forbidden-roles-tags">
              {requiredRoles.map((r) => (
                <span key={r} className={`badge badge-${r}`}>
                  {ROLE_NAMES[r] || r}
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="forbidden-actions">
          <Link to="/" className="btn-primary">
            ⌂ Trở về Trang chủ
          </Link>
          <Link to="/profile" className="btn-secondary">
            👤 Xem Hồ sơ cá nhân
          </Link>
        </div>
      </div>
    </div>
  );
}
