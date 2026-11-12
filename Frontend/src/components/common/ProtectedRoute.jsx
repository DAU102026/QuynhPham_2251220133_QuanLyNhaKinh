import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import ForbiddenPage from "../../pages/ForbiddenPage";

export default function ProtectedRoute({ allowedRoles, children }) {
  const { user, role, loading } = useAuth();
  const token =
    localStorage.getItem("accessToken") ||
    sessionStorage.getItem("accessToken");
  const location = useLocation();

  if (!token) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (loading) {
    return (
      <div className="loading-state" style={{ minHeight: "60vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div className="spinner"></div>
        <p style={{ marginTop: "1rem", color: "#64748b" }}>Đang kiểm tra quyền truy cập...</p>
      </div>
    );
  }

  if (allowedRoles && allowedRoles.length > 0) {
    const isAllowed = allowedRoles.includes(role);
    if (!isAllowed) {
      return <ForbiddenPage requiredRoles={allowedRoles} currentRole={role} />;
    }
  }

  return children;
}
