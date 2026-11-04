import { useState, useEffect } from "react";
import { BrowserRouter, Routes, Route, Link, NavLink, useLocation, Outlet, Navigate } from "react-router-dom";
import {
  LayoutDashboard,
  Warehouse,
  Sprout,
  ShieldAlert,
  ThermometerSun,
  Package,
  QrCode,
  BarChart3,
  Users,
  Store,
  ArrowUpRight,
  ShieldCheck,
} from "lucide-react";
import { AuthProvider, useAuth } from "./context/AuthContext";
// CartProvider (Version 02)
const CartProvider = ({ children }) => <>{children}</>;
import ProtectedRoute from "./components/common/ProtectedRoute";

// Internal Farm Workspace Pages
import HomePage from "./pages/HomePage";
import GreenhousePage from "./pages/GreenhousePage";
import CropCyclePage from "./pages/CropCyclePage";
import CarePage from "./pages/CarePage";
import EnvironmentPage from "./pages/EnvironmentPage";
import ProfilePage from "./pages/ProfilePage";
const Version02Placeholder = ({ title = "Tính năng phiên bản 02" }) => (
  <div style={{ padding: "60px 24px", textAlign: "center", color: "#64748b" }}>
    <div style={{ fontSize: "48px", marginBottom: "16px" }}>🌿</div>
    <h2 style={{ fontSize: "20px", fontWeight: "600", color: "#1e293b", marginBottom: "8px" }}>{title}</h2>
    <p style={{ fontSize: "14px", maxWidth: "500px", margin: "0 auto" }}>Phân hệ này nằm trong lộ trình phát triển của Version 02.</p>
  </div>
);
const ProductPage = () => <Version02Placeholder title="Kho Sản Phẩm (Version 02)" />;
import LoginPage from "./pages/LoginPage";
import NotificationBell from "./pages/NotificationBell";
import UserDropdown from "./pages/UserDropdown";
import UserManagementPage from "./pages/UserManagementPage";
import ForbiddenPage from "./pages/ForbiddenPage";
const TraceabilityPage = () => <Version02Placeholder title="Truy Xuất Nguồn Gốc (Version 02)" />;
const ReportsPage = () => <Version02Placeholder title="Báo Cáo & Thống Kê (Version 02)" />;
import TopLoadingBar from "./components/common/TopLoadingBar";
import ErrorBoundary from "./components/common/ErrorBoundary";

// Customer E-Commerce Layout & Pages
const CustomerLayout = () => <Outlet />;
const CustomerHomePage = () => <Navigate to="/workspace" replace />;
const AboutPage = () => <Version02Placeholder title="Giới Thiệu (Version 02)" />;
const ShopPage = () => <Version02Placeholder title="Cửa Hàng (Version 02)" />;
const ProductDetailPage = () => <Version02Placeholder title="Chi Tiết Sản Phẩm (Version 02)" />;
const ContactPage = () => <Version02Placeholder title="Liên Hệ (Version 02)" />;
const CustomerProfilePage = () => <ProfilePage />;

function LogoutModal({ onConfirm, onCancel }) {
  return (
    <div className="logout-overlay" onClick={onCancel}>
      <div className="logout-modal" onClick={(e) => e.stopPropagation()}>
        <div className="logout-modal-icon">👋</div>
        <h3>Xác nhận đăng xuất</h3>
        <p>Bạn có chắc muốn đăng xuất khỏi hệ thống không?</p>
        <div className="logout-modal-actions">
          <button
            type="button"
            className="logout-modal-cancel"
            onClick={onCancel}
          >
            Hủy
          </button>
          <button
            type="button"
            className="logout-modal-confirm"
            onClick={onConfirm}
          >
            Đăng xuất
          </button>
        </div>
      </div>
    </div>
  );
}

function AppShell() {
  const { user, role, logout } = useAuth();
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();
  const token = localStorage.getItem("accessToken");
  const isTokenExpired = () => {
    if (!token || token === "null" || token === "undefined") return true;
    try {
      const parts = token.split(".");
      if (parts.length === 3) {
        const payload = JSON.parse(atob(parts[1]));
        if (payload.exp && payload.exp * 1000 < Date.now()) return true;
      }
      return false;
    } catch {
      return true;
    }
  };
  const loggedIn = Boolean(token && !isTokenExpired());

  // Tự động đóng menu khi chuyển trang
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  const confirmLogout = () => {
    setShowLogoutModal(false);
    logout();
  };

  const isAdmin = role === "admin";
  const isManagerOrHigher = role === "admin" || role === "manager";
  const isStaffOrHigher = role === "admin" || role === "manager" || role === "staff";

  return (
    <div className="app-shell">
      <TopLoadingBar />
      {/* ── MODAL XÁC NHẬN ĐĂNG XUẤT ── */}
      {showLogoutModal && (
        <LogoutModal
          onConfirm={confirmLogout}
          onCancel={() => setShowLogoutModal(false)}
        />
      )}

      {/* ── MOBILE BACKDROP OVERLAY ── */}
      {mobileMenuOpen && (
        <div
          className="sidebar-backdrop"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* ── SIDEBAR ── */}
      <aside className={`sidebar ${mobileMenuOpen ? "sidebar-mobile-open" : ""}`}>
        <div className="sidebar-header-row">
          <Link to="/workspace" className="brand" onClick={() => setMobileMenuOpen(false)}>
            <span className="brand-mark">GH</span>
            <span>
              <strong>Greenhouse</strong>
              <small>Farm workspace</small>
            </span>
          </Link>
          <button
            type="button"
            className="sidebar-close-btn"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Đóng menu"
            title="Đóng menu"
          >
            ✕
          </button>
        </div>

        {/* Thông tin vai trò tài khoản hiện tại trên Sidebar */}
        {loggedIn && user && (
          <div className="sidebar-user-badge">
            <span className="user-badge-label">VAI TRÒ TÀI KHOẢN</span>
            <div className="user-badge-role">
              <ShieldCheck size={14} className="user-badge-icon" />
              <span>
                {role === "admin"
                  ? "Quản trị viên (Admin)"
                  : role === "manager"
                  ? "Quản lý (Manager)"
                  : role === "staff"
                  ? "Nhân viên (Staff)"
                  : "Khách hàng (Customer)"}
              </span>
            </div>
          </div>
        )}

        {/* ── NÚT CHUYỂN ĐỔI GIAO DIỆN DUY NHẤT TRÊN SIDEBAR ── */}
        <div className="sidebar-switch-section">
          <span className="nav-label">Chuyển đổi giao diện</span>
          <Link
            to="/"
            className="sidebar-store-switch-btn"
            title="Chuyển sang Cửa Hàng Khách Hàng (E-Commerce)"
            onClick={() => setMobileMenuOpen(false)}
          >
            <div className="store-switch-icon-wrap">
              <Store size={18} strokeWidth={2} />
            </div>
            <div className="store-switch-text">
              <span className="store-switch-title">Cửa Hàng</span>
              {/* <span className="store-switch-sub">Trang mua sắm & QR ➔</span> */}
            </div>
            <ArrowUpRight size={15} strokeWidth={2} className="store-switch-arrow" />
          </Link>
        </div>

        <p className="nav-label">Quy trình vận hành</p>
        <nav className="nav-links" onClick={() => setMobileMenuOpen(false)}>
          {/* Tổng quan vận hành */}
          <NavLink to="/workspace">
            <LayoutDashboard size={18} strokeWidth={2} className="nav-icon" />
            <span className="nav-text">Tổng quan vận hành</span>
          </NavLink>

          {/* Cơ sở nhà kính - Admin, Manager, Staff */}
          {loggedIn && isStaffOrHigher && (
            <NavLink to="/greenhouses">
              <Warehouse size={18} strokeWidth={2} className="nav-icon" />
              <span className="nav-text">Cơ sở nhà kính</span>
            </NavLink>
          )}

          {/* Vụ trồng & Giống - Admin, Manager, Staff */}
          {loggedIn && isStaffOrHigher && (
            <NavLink to="/crop-cycles">
              <Sprout size={18} strokeWidth={2} className="nav-icon" />
              <span className="nav-text">Vụ trồng & Giống</span>
            </NavLink>
          )}

          {/* Chăm sóc & IPM - Admin, Manager, Staff */}
          {loggedIn && isStaffOrHigher && (
            <NavLink to="/care">
              <ShieldAlert size={18} strokeWidth={2} className="nav-icon" />
              <span className="nav-text">Chăm sóc & IPM</span>
            </NavLink>
          )}

          {/* Môi trường & Cảnh báo - Admin, Manager, Staff */}
          {loggedIn && isStaffOrHigher && (
            <NavLink to="/environment">
              <ThermometerSun size={18} strokeWidth={2} className="nav-icon" />
              <span className="nav-text">Môi trường & Cảnh báo</span>
            </NavLink>
          )}

          {/* Kho sản phẩm - Admin & Manager */}
          {loggedIn && isManagerOrHigher && (
            <NavLink to="/products">
              <Package size={18} strokeWidth={2} className="nav-icon" />
              <span className="nav-text">Kho sản phẩm</span>
            </NavLink>
          )}

          {/* Truy xuất nguồn gốc - Admin, Manager, Staff */}
          <NavLink to="/workspace/traceability">
            <QrCode size={18} strokeWidth={2} className="nav-icon" />
            <span className="nav-text">Truy xuất nguồn gốc</span>
          </NavLink>

          {/* Báo cáo & Thống kê - Admin, Manager, Staff */}
          {loggedIn && isStaffOrHigher && (
            <NavLink to="/reports">
              <BarChart3 size={18} strokeWidth={2} className="nav-icon" />
              <span className="nav-text">Báo cáo & Thống kê</span>
            </NavLink>
          )}

          {/* Quản lý người dùng & Phân quyền - CHỈ ADMIN & MANAGER */}
          {loggedIn && isManagerOrHigher && (
            <>
              <p className="nav-label" style={{ marginTop: "1.25rem" }}>
                Quản trị & Phân quyền
              </p>
              <NavLink to="/users">
                <Users size={18} strokeWidth={2} className="nav-icon" />
                <span className="nav-text">Quản lý người dùng</span>
              </NavLink>
            </>
          )}
        </nav>

        <div className="sidebar-bottom">
          <div className="status-dot">
            <span /> Hệ thống đang hoạt động
          </div>
        </div>
      </aside>

      {/* ── MAIN CONTENT OUTLET ── */}
      <main className="main-content">
        {/* TOP HEADER BAR */}
        <header className="top-bar">
          {/* Nút mở Menu trên Mobile & Tablet */}
          <button
            type="button"
            className="mobile-menu-btn"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            aria-label={mobileMenuOpen ? "Đóng menu điều hướng" : "Mở menu điều hướng"}
            title="Menu điều hướng"
          >
            <span className="hamburger-icon">
              <span />
              <span />
              <span />
            </span>
          </button>

          {/* Logo - chỉ hiện trên mobile */}
          <Link to="/workspace" className="top-bar-brand">
            <span className="brand-mark">GH</span>
            <strong>Greenhouse</strong>
          </Link>

          {/* Tiêu đề - desktop */}
          <span className="top-bar-title">🌿 Không gian Quản trị Nhà kính Thông minh</span>

          {/* Bên phải: chuông + user dropdown */}
          <div className="top-bar-actions">
            {loggedIn ? (
              <>
                <NotificationBell />
                <UserDropdown onLogout={() => setShowLogoutModal(true)} />
              </>
            ) : (
              <NavLink to="/login" className="top-bar-login">
                Đăng nhập
              </NavLink>
            )}
          </div>
        </header>

        {/* Nội dung trang quản trị con */}
        <ErrorBoundary title="Lỗi hiển thị trang phân hệ quản trị">
          <Outlet />
        </ErrorBoundary>
      </main>

    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <CartProvider>
          <Routes>
            {/* ── 1. CỔNG THƯƠNG MẠI ĐIỆN TỬ & KHÁCH HÀNG (CUSTOMER PORTAL) ── */}
            <Route element={<CustomerLayout />}>
              <Route path="/" element={<CustomerHomePage />} />
              <Route path="/about" element={<AboutPage />} />
              <Route path="/shop" element={<ShopPage />} />
              <Route path="/shop/:id" element={<ProductDetailPage />} />
              <Route path="/product/:id" element={<ProductDetailPage />} />
              <Route path="/contact" element={<ContactPage />} />
              <Route path="/traceability" element={<TraceabilityPage />} />
              <Route path="/trace/:pid" element={<TraceabilityPage />} />
              <Route
                path="/profile"
                element={
                  <ProtectedRoute>
                    <CustomerProfilePage />
                  </ProtectedRoute>
                }
              />
            </Route>

            {/* ── 2. XÁC THỰC & BẢO MẬT ── */}
            <Route path="/login" element={<LoginPage />} />
            <Route path="/403" element={<ForbiddenPage />} />

            {/* ── 3. KHÔNG GIAN QUẢN TRỊ NỘI BỘ (FARM WORKSPACE - CHỈ ADMIN / MANAGER / STAFF) ── */}
            <Route
              element={
                <ProtectedRoute allowedRoles={["admin", "manager", "staff"]}>
                  <AppShell />
                </ProtectedRoute>
              }
            >
              <Route path="/workspace" element={<HomePage />} />
              <Route path="/greenhouses" element={<GreenhousePage />} />
              <Route path="/crop-cycles" element={<CropCyclePage />} />
              <Route path="/care" element={<CarePage />} />
              <Route path="/environment" element={<EnvironmentPage />} />
              <Route
                path="/products"
                element={
                  <ProtectedRoute allowedRoles={["admin", "manager"]}>
                    <ProductPage />
                  </ProtectedRoute>
                }
              />
              <Route path="/reports" element={<ReportsPage />} />
              <Route path="/workspace/traceability" element={<TraceabilityPage isWorkspace={true} />} />
              <Route
                path="/users"
                element={
                  <ProtectedRoute allowedRoles={["admin", "manager"]}>
                    <UserManagementPage />
                  </ProtectedRoute>
                }
              />
            </Route>

            {/* Chuyển hướng các đường dẫn không xác định về Trang chủ Cửa hàng */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </CartProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}