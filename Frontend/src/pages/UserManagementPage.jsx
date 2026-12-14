import { useState, useEffect, useMemo, useCallback } from "react";
import { Navigate } from "react-router-dom";
import { RotateCcw } from "lucide-react";
import * as XLSX from "xlsx";
import api from "../api/client";
import { useAuth } from "../context/AuthContext";
import RoleSelectDropdown from "../components/common/RoleSelectDropdown";
import PasswordInput from "../components/common/PasswordInput";
import LoadingButton from "../components/common/LoadingButton";
import ActionConfirmModal from "../components/common/ActionConfirmModal";
import "./UserManagementPage.css";

const ROLE_CONFIG = {
  admin: {
    label: "Quản trị viên (Admin)",
    shortLabel: "Admin",
    icon: "🛡️",
    desc: "Toàn quyền quản trị hệ thống, nhà kính và tài khoản",
    color: "#dc2626",
    bg: "#fee2e2",
    borderColor: "#fca5a5",
  },
  manager: {
    label: "Quản lý (Manager)",
    shortLabel: "Manager",
    icon: "👔",
    desc: "Lập kế hoạch mùa vụ, duyệt thu hoạch, điều phối",
    color: "#2563eb",
    bg: "#dbeafe",
    borderColor: "#93c5fd",
  },
  staff: {
    label: "Nhân viên (Staff)",
    shortLabel: "Staff",
    icon: "👨‍🌾",
    desc: "Ghi nhật ký chăm sóc, bón tưới, sâu bệnh & IoT",
    color: "#059669",
    bg: "#d1fae5",
    borderColor: "#6ee7b7",
  },
  user: {
    label: "Người dùng (User)",
    shortLabel: "User",
    icon: "👤",
    desc: "Tra cứu nguồn gốc nông sản và xem thông tin cá nhân",
    color: "#475569",
    bg: "#f1f5f9",
    borderColor: "#cbd5e1",
  },
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VIETNAM_PHONE_REGEX = /^0\d{9}$/;
const PAGE_SIZE = 10;

const formatDateTime = (dateStr) => {
  if (!dateStr) return "—";
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return "—";
    const pad = (n) => String(n).padStart(2, "0");
    const day = pad(d.getDate());
    const month = pad(d.getMonth() + 1);
    const year = d.getFullYear();
    const hours = pad(d.getHours());
    const mins = pad(d.getMinutes());
    return `${day}/${month}/${year} ${hours}:${mins}`;
  } catch {
    return "—";
  }
};

const initialFormData = {
  name: "",
  email: "",
  phone: "",
  password: "",
  role: "staff",
  greenhouse: "",
  isVerified: true,
};

export default function UserManagementPage() {
  const { user: currentUser } = useAuth();
  const isAdmin = currentUser?.role === "admin";
  if (!isAdmin) {
    return <Navigate to="/403" replace />;
  }
  const [users, setUsers] = useState([]);
  const [greenhouses, setGreenhouses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");

  const [createCopied, setCreateCopied] = useState(false);
  const [roleFilter, setRoleFilter] = useState("all");
  const [greenhouseFilter, setGreenhouseFilter] = useState("all");

  const [toast, setToast] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [formData, setFormData] = useState(initialFormData);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});

  // Phân trang & Sắp xếp
  const [currentPage, setCurrentPage] = useState(1);
  const [sortConfig, setSortConfig] = useState({ field: "createdAt", direction: "desc" });

  // Modal xác nhận xóa
  const [deleteModal, setDeleteModal] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Ảnh đại diện
  const [avatarFile, setAvatarFile] = useState(null);
  const [avatarPreview, setAvatarPreview] = useState(null);
  const [removeAvatar, setRemoveAvatar] = useState(false);

  const showToast = (message, type = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  };

  const fetchData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);

    try {
      const [usersRes, ghRes] = await Promise.all([
        api.get("/user?limit=1000"),
        api.get("/greenhouse").catch(() => ({ data: { data: [] } })),
      ]);

      const rawUsers =
        usersRes.data?.users ||
        usersRes.data?.data ||
        (Array.isArray(usersRes.data) ? usersRes.data : []);
      setUsers(rawUsers);

      const rawGreenhouses =
        ghRes.data?.data ||
        ghRes.data?.greenhouses ||
        (Array.isArray(ghRes.data) ? ghRes.data : []);
      setGreenhouses(rawGreenhouses);

      if (isRefresh) {
        showToast("Đã đồng bộ dữ liệu người dùng thành công");
      }
    } catch (err) {
      console.error("Lỗi tải danh sách người dùng:", err);
      showToast(
        err.response?.data?.message || "Không thể tải danh sách người dùng",
        "error"
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Bộ lọc tìm kiếm
  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      const q = search.trim().toLowerCase();
      const matchSearch =
        q === "" ||
        u.name?.toLowerCase().includes(q) ||
        u.email?.toLowerCase().includes(q) ||
        u.phone?.includes(q);

      const matchRole = roleFilter === "all" || u.role === roleFilter;

      const userGhId =
        typeof u.greenhouse === "object" ? u.greenhouse?._id : u.greenhouse;
      const matchGh =
        greenhouseFilter === "all" ||
        (greenhouseFilter === "none" && !userGhId) ||
        userGhId === greenhouseFilter;

      return matchSearch && matchRole && matchGh;
    });
  }, [users, search, roleFilter, greenhouseFilter]);

  // Reset về trang 1 khi thay đổi điều kiện lọc hoặc tìm kiếm
  useEffect(() => {
    setCurrentPage(1);
  }, [search, roleFilter, greenhouseFilter]);

  // Xử lý chuyển đổi sắp xếp cột
  const handleSort = (field) => {
    setSortConfig((prev) => {
      if (prev.field === field) {
        return {
          field,
          direction: prev.direction === "asc" ? "desc" : "asc",
        };
      }
      return { field, direction: "asc" };
    });
    setCurrentPage(1);
  };

  // Danh sách người dùng sau khi lọc và sắp xếp
  const sortedUsers = useMemo(() => {
    const list = [...filteredUsers];
    if (!sortConfig.field) return list;

    return list.sort((a, b) => {
      let comparison = 0;
      if (sortConfig.field === "name") {
        comparison = (a.name || "").localeCompare(b.name || "", "vi", { sensitivity: "base" });
      } else if (sortConfig.field === "email") {
        comparison = (a.email || "").localeCompare(b.email || "", "vi", { sensitivity: "base" });
      } else if (sortConfig.field === "phone") {
        comparison = (a.phone || "").localeCompare(b.phone || "");
      } else if (sortConfig.field === "role") {
        const roleOrder = { admin: 4, manager: 3, staff: 2, user: 1 };
        comparison = (roleOrder[a.role] || 0) - (roleOrder[b.role] || 0);
        if (comparison === 0) {
          comparison = (a.role || "").localeCompare(b.role || "");
        }
      } else if (sortConfig.field === "greenhouse") {
        const getGhName = (u) => {
          if (typeof u.greenhouse === "object") return u.greenhouse?.name || u.greenhouse?.code || "";
          return greenhouses.find((g) => g._id === u.greenhouse)?.name || "Toàn trang trại";
        };
        comparison = getGhName(a).localeCompare(getGhName(b), "vi", { sensitivity: "base" });
      } else if (sortConfig.field === "status") {
        const aActive = a.isVerified !== false && a.isActive !== false && a.is_active !== false;
        const bActive = b.isVerified !== false && b.isActive !== false && b.is_active !== false;
        comparison = aActive === bActive ? 0 : aActive ? -1 : 1;
      } else if (sortConfig.field === "createdAt") {
        const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        comparison = timeA - timeB;
      }
      return sortConfig.direction === "asc" ? comparison : -comparison;
    });
  }, [filteredUsers, sortConfig]);

  // Tổng số trang phân trang
  const totalPages = Math.ceil(sortedUsers.length / PAGE_SIZE) || 1;

  // Điều chỉnh lại trang hợp lệ nếu danh sách co lại
  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [totalPages, currentPage]);

  // Dữ liệu phân trang hiển thị trên trang hiện tại (tối đa 10 người dùng)
  const paginatedUsers = useMemo(() => {
    const startIndex = (currentPage - 1) * PAGE_SIZE;
    return sortedUsers.slice(startIndex, startIndex + PAGE_SIZE);
  }, [sortedUsers, currentPage]);

  // Xuất danh sách người dùng ra tệp Excel (.xlsx) chuẩn nghiệp vụ
  const handleExportExcel = () => {
    if (!sortedUsers || sortedUsers.length === 0) {
      showToast("Không có dữ liệu người dùng để xuất Excel", "error");
      return;
    }

    try {
      const exportTime = new Date().toLocaleString("vi-VN", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });

      const headerTitle = [["DANH SÁCH NGƯỜI DÙNG"]];
      const headerSubtitle = [[`Thời điểm xuất báo cáo: ${exportTime}`]];
      const headerContext = [[
        `Ngữ cảnh lọc: Vai trò = ${roleFilter === "all" ? "Tất cả" : (ROLE_CONFIG[roleFilter]?.label || roleFilter)} | Cơ sở = ${greenhouseFilter === "all" ? "Tất cả" : (greenhouses.find((g) => g._id === greenhouseFilter)?.name || greenhouseFilter)} | Tìm kiếm = "${search || 'Tất cả'}"`
      ]];
      const emptyRow = [[]];

      const columns = [
        "STT",
        "Họ và tên",
        "Email",
        "Số điện thoại",
        "Vai trò",
        "Cơ sở nhà kính",
        "Trạng thái tài khoản",
        "Ngày tạo"
      ];

      const rows = sortedUsers.map((u, idx) => {
        const ghName =
          typeof u.greenhouse === "object"
            ? u.greenhouse?.name || u.greenhouse?.code || "—"
            : (greenhouses.find((g) => g._id === u.greenhouse)?.name || "Toàn trang trại");
        const isActive = u.isVerified !== false && u.isActive !== false && u.is_active !== false;

        return [
          idx + 1,
          u.name || "—",
          u.email || "—",
          u.phone || "—",
          ROLE_CONFIG[u.role]?.label || u.role,
          ghName,
          isActive ? "Hoạt động" : "Tạm khóa",
          formatDateTime(u.createdAt)
        ];
      });

      const sheetData = [
        ...headerTitle,
        ...headerSubtitle,
        ...headerContext,
        ...emptyRow,
        columns,
        ...rows
      ];

      const ws = XLSX.utils.aoa_to_sheet(sheetData);

      // Căn chỉnh độ rộng cột tối ưu cho từng trường dữ liệu
      ws["!cols"] = [
        { wch: 6 },  // STT
        { wch: 25 }, // Họ tên
        { wch: 30 }, // Email
        { wch: 16 }, // SĐT
        { wch: 28 }, // Vai trò
        { wch: 26 }, // Cơ sở
        { wch: 18 }, // Trạng thái
        { wch: 22 }, // Ngày tạo
      ];

      // Bật Autofilter cho hàng tiêu đề cột (hàng thứ 5, index 4)
      const lastRow = sheetData.length;
      ws["!autofilter"] = { ref: `A5:H${lastRow}` };

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "DanhSachNguoiDung");

      const todayStr = new Date().toISOString().slice(0, 10);
      const filename = `Danh_sach_nguoi_dung_${todayStr}.xlsx`;
      XLSX.writeFile(wb, filename);

      showToast(`Đã xuất ${sortedUsers.length} tài khoản sang "${filename}" thành công!`);
    } catch (err) {
      console.error("Lỗi xuất Excel:", err);
      showToast("Không thể tạo file Excel. Vui lòng thử lại sau.", "error");
    }
  };

  // Thống kê đếm số lượng từng vai trò
  const stats = useMemo(() => {
    const counts = { total: users.length, admin: 0, manager: 0, staff: 0, user: 0 };
    users.forEach((u) => {
      if (counts[u.role] !== undefined) {
        counts[u.role]++;
      }
    });
    return counts;
  }, [users]);

  // Bắt đầu chỉnh sửa người dùng
  const handleStartEdit = (user) => {
    setEditingUser(user);
    const active = user.isVerified !== false && user.isActive !== false && user.is_active !== false;
    setFormData({
      name: user.name || "",
      email: user.email || "",
      phone: user.phone || "",
      password: "",
      role: user.role || "user",
      greenhouse:
        typeof user.greenhouse === "object"
          ? user.greenhouse?._id || user.greenhouse?.id || ""
          : user.greenhouse || "",
      isVerified: active,
      isActive: active,
      is_active: active,
    });
    setAvatarFile(null);
    setAvatarPreview(user.image || null);
    setRemoveAvatar(false);
    setFormError("");
    setFieldErrors({});
    setShowForm(true);
  };

  // Đóng modal bằng phím Escape
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape" && showForm) {
        handleCloseForm();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showForm]);

  const handleGenerateRandomPasswordForCreate = () => {
    const chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%&*";
    let pwd = "";
    pwd += "ABCDEFGHJKLMNPQRSTUVWXYZ"[Math.floor(Math.random() * 24)];
    pwd += "abcdefghjkmnpqrstuvwxyz"[Math.floor(Math.random() * 23)];
    pwd += "23456789"[Math.floor(Math.random() * 8)];
    pwd += "!@#$%&*"[Math.floor(Math.random() * 7)];
    for (let i = 0; i < 6; i++) {
      pwd += chars[Math.floor(Math.random() * chars.length)];
    }
    setFormData((prev) => ({ ...prev, password: pwd }));
    setCreateCopied(false);
  };

  const handleCopyCreatePassword = () => {
    if (!formData.password) return;
    navigator.clipboard.writeText(formData.password);
    setCreateCopied(true);
    setTimeout(() => setCreateCopied(false), 2200);
  };

  // Mở form tạo mới
  const handleStartCreate = () => {
    if (showForm && !editingUser) {
      setShowForm(false);
      return;
    }
    setEditingUser(null);
    setFormData(initialFormData);
    setAvatarFile(null);
    setAvatarPreview(null);
    setRemoveAvatar(false);
    setFormError("");
    setFieldErrors({});
    setShowForm(true);
  };

  // Đóng form
  const handleCloseForm = () => {
    setShowForm(false);
    setEditingUser(null);
    setFormData(initialFormData);
    setAvatarFile(null);
    setAvatarPreview(null);
    setRemoveAvatar(false);
    setFormError("");
    setFieldErrors({});
  };

  // Kiểm tra tính hợp lệ của từng trường dữ liệu form
  const validateForm = () => {
    const errs = {};
    const trimmedName = (formData.name || "").trim();
    const trimmedEmail = (formData.email || "").trim();
    const trimmedPhone = (formData.phone || "").trim();

    // 1. Họ và tên
    if (!trimmedName) {
      errs.name = "Họ và tên là bắt buộc.";
    }

    // 2. Email (chỉ validate khi tạo mới vì khi sửa email bị disable)
    if (!editingUser) {
      if (!trimmedEmail) {
        errs.email = "Email là bắt buộc.";
      } else if (!EMAIL_REGEX.test(trimmedEmail)) {
        errs.email = "Định dạng email không hợp lệ (ví dụ: user@example.com).";
      }
    }

    // 3. Số điện thoại chuẩn Việt Nam: đúng 10 số, bắt đầu bằng 0
    if (!trimmedPhone) {
      errs.phone = "Số điện thoại là bắt buộc.";
    } else if (!VIETNAM_PHONE_REGEX.test(trimmedPhone)) {
      errs.phone = "Số điện thoại phải gồm 10 chữ số và bắt đầu bằng 0.";
    }

    // 4. Mật khẩu
    if (!editingUser) {
      if (!formData.password) {
        errs.password = "Mật khẩu là bắt buộc.";
      } else if (formData.password.length < 6) {
        errs.password = "Mật khẩu phải có tối thiểu 6 ký tự.";
      }
    } else if (formData.password && formData.password.trim()) {
      if (formData.password.trim().length < 6) {
        errs.password = "Mật khẩu mới phải có tối thiểu 6 ký tự.";
      }
    }

    return errs;
  };

  // Cập nhật giá trị và tự động xóa lỗi khi người dùng nhập hợp lệ
  const handleNameChange = (e) => {
    const val = e.target.value;
    setFormData((prev) => ({ ...prev, name: val }));
    if (fieldErrors.name && val.trim()) {
      setFieldErrors((prev) => ({ ...prev, name: "" }));
    }
  };

  const handleEmailChange = (e) => {
    const val = e.target.value;
    setFormData((prev) => ({ ...prev, email: val }));
    if (fieldErrors.email && EMAIL_REGEX.test(val.trim())) {
      setFieldErrors((prev) => ({ ...prev, email: "" }));
    }
  };

  const handlePhoneChange = (e) => {
    // Chỉ cho phép nhập chữ số 0-9 và tối đa đúng 10 ký tự
    const raw = e.target.value;
    const cleaned = raw.replace(/\D/g, "").slice(0, 10);
    setFormData((prev) => ({ ...prev, phone: cleaned }));

    if (fieldErrors.phone && VIETNAM_PHONE_REGEX.test(cleaned)) {
      setFieldErrors((prev) => ({ ...prev, phone: "" }));
    }
  };

  const handlePhonePaste = (e) => {
    e.preventDefault();
    const pasteText = e.clipboardData.getData("text") || "";
    const cleaned = pasteText.replace(/\D/g, "").slice(0, 10);
    setFormData((prev) => ({ ...prev, phone: cleaned }));

    if (fieldErrors.phone && VIETNAM_PHONE_REGEX.test(cleaned)) {
      setFieldErrors((prev) => ({ ...prev, phone: "" }));
    }
  };

  const handlePasswordChange = (e) => {
    const val = e.target.value;
    setFormData((prev) => ({ ...prev, password: val }));
    if (fieldErrors.password && (!val || val.length >= 6)) {
      setFieldErrors((prev) => ({ ...prev, password: "" }));
    }
  };

  // Xử lý gửi Form (Tạo mới hoặc Sửa)
  const handleSubmitForm = async (e) => {
    e.preventDefault();
    setFormError("");

    const errs = validateForm();
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }

    setSubmitting(true);
    try {
      if (editingUser) {
        // Cập nhật người dùng hiện có
        let res;
        const activeStatus = Boolean(formData.isActive !== false && formData.isVerified !== false && formData.is_active !== false);
        const targetUserId = editingUser._id || editingUser.id;

        // Chỉ kiểm tra password nếu Admin thực sự nhập mật khẩu mới
        if (formData.password && formData.password.trim()) {
          if (formData.password.trim().length < 6) {
            setFieldErrors((prev) => ({ ...prev, password: "Mật khẩu mới phải có tối thiểu 6 ký tự." }));
            setSubmitting(false);
            return;
          }
        }

        if (avatarFile) {
          const formPayload = new FormData();
          formPayload.append("name", formData.name.trim());
          formPayload.append("phone", formData.phone.trim());
          formPayload.append("role", formData.role);
          formPayload.append("greenhouse", formData.greenhouse || "");
          formPayload.append("isVerified", activeStatus ? "true" : "false");
          formPayload.append("isActive", activeStatus ? "true" : "false");
          formPayload.append("is_active", activeStatus ? "true" : "false");
          formPayload.append("status", activeStatus ? "active" : "inactive");
          if (formData.password && formData.password.trim()) {
            formPayload.append("password", formData.password.trim());
          }
          formPayload.append("image", avatarFile);
          res = await api.put(`/user/${targetUserId}`, formPayload);
        } else {
          const jsonPayload = {
            name: formData.name.trim(),
            phone: formData.phone.trim(),
            role: formData.role,
            greenhouse: formData.greenhouse || null,
            isVerified: activeStatus,
            isActive: activeStatus,
            is_active: activeStatus,
            status: activeStatus ? "active" : "inactive",
            removeImage: Boolean(removeAvatar),
          };
          if (formData.password && formData.password.trim()) {
            jsonPayload.password = formData.password.trim();
          }
          res = await api.put(`/user/${targetUserId}`, jsonPayload);
        }

        const updated = res.data?.user || res.data?.data || editingUser;
        setUsers((prev) => prev.map((u) => ((u._id === targetUserId || u.id === targetUserId) ? updated : u)));
        showToast(`Đã cập nhật tài khoản "${updated.name}" thành công!`);
      } else {
        // Tạo người dùng mới
        const payload = {
          name: formData.name.trim(),
          email: formData.email.trim(),
          phone: formData.phone.trim(),
          password: formData.password,
          role: formData.role,
          greenhouse: formData.greenhouse || null,
        };
        const res = await api.post("/user/register", payload);
        const newUser = res.data?.newUser || res.data?.user || payload;
        setUsers((prev) => [newUser, ...prev]);
        showToast(`Đã tạo tài khoản mới cho "${newUser.name}" thành công!`);
      }
      handleCloseForm();
      fetchData();
    } catch (err) {
      console.error(err);
      setFormError(
        err.response?.data?.message ||
          "Không thể thực hiện thao tác. Vui lòng kiểm tra lại dữ liệu nhập."
      );
    } finally {
      setSubmitting(false);
    }
  };

  // Đổi vai trò nhanh từ bảng
  const handleQuickRoleChange = async (userId, newRole) => {
    try {
      await api.put(`/user/${userId}`, { role: newRole });
      setUsers((prev) =>
        prev.map((u) => (u._id === userId ? { ...u, role: newRole } : u))
      );
      showToast(`Đã chuyển vai trò sang: ${ROLE_CONFIG[newRole]?.shortLabel || newRole}`);
    } catch (err) {
      showToast(err.response?.data?.message || "Cập nhật vai trò thất bại", "error");
    }
  };

  // Khóa / Mở khóa tài khoản
  const handleToggleStatus = async (user) => {
    const isCurrentlyActive = user.isVerified !== false && user.isActive !== false && user.is_active !== false;
    const newStatus = !isCurrentlyActive;
    const targetUserId = user._id || user.id;
    try {
      await api.put(`/user/${targetUserId}`, {
        isVerified: newStatus,
        isActive: newStatus,
        is_active: newStatus,
      });
      setUsers((prev) =>
        prev.map((u) =>
          (u._id === targetUserId || u.id === targetUserId)
            ? { ...u, isVerified: newStatus, isActive: newStatus, is_active: newStatus }
            : u
        )
      );
      showToast(
        newStatus
          ? `Đã kích hoạt tài khoản "${user.name}"`
          : `Đã tạm khóa tài khoản "${user.name}"`
      );
    } catch (err) {
      showToast(err.response?.data?.message || "Cập nhật trạng thái thất bại", "error");
    }
  };

  // Xác nhận xóa tài khoản (Admin)
  const handleConfirmDelete = async () => {
    if (!deleteModal) return;
    setDeleting(true);
    try {
      await api.delete(`/user/${deleteModal._id}`);
      setUsers((prev) => prev.filter((u) => u._id !== deleteModal._id));
      showToast(`Đã xóa tài khoản "${deleteModal.name}" thành công!`);
      setDeleteModal(null);
    } catch (err) {
      showToast(err.response?.data?.message || "Không thể xóa tài khoản này", "error");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="user-page-container">
      {/* ── 1. HEADER BANNER HIỆN ĐẠI ── */}
      <div className="user-header-banner">
        <div className="user-banner-left">
          <div className="user-eyebrow">
            <span className="pulse-dot" />
            <span>HỆ THỐNG & PHÂN QUYỀN TOÀN TRANG TRẠI</span>
          </div>
          <h1 className="user-banner-title">Quản lý người dùng & Phân quyền</h1>
          <p className="user-banner-desc">
            Cấu hình phân quyền 4 vai trò (Admin, Manager, Staff, User), gán cơ sở nhà kính phụ trách và giám sát bảo mật tài khoản.
          </p>
        </div>
        <div className="user-banner-actions">
          <button
            type="button"
            className="user-btn-ghost"
            onClick={() => fetchData(true)}
            disabled={refreshing}
            title="Làm mới dữ liệu từ máy chủ"
          >
            {refreshing ? "🔄 Đang đồng bộ..." : "🔄 Làm mới dữ liệu"}
          </button>
          <button
            type="button"
            className="user-btn-excel"
            onClick={handleExportExcel}
            title="Xuất danh sách người dùng ra tệp Excel (.xlsx)"
          >
            📊 Xuất Excel
          </button>
          <span className="user-badge-count">{users.length} tài khoản</span>
          <button
            className="user-btn-primary"
            type="button"
            onClick={handleStartCreate}
          >
            + Thêm tài khoản mới
          </button>
        </div>
      </div>

      {/* Thông báo Toast */}
      {toast && (
        <div
          style={{
            padding: "14px 18px",
            borderRadius: "12px",
            background: toast.type === "error" ? "#fee2e2" : "#ecfdf5",
            color: toast.type === "error" ? "#991b1b" : "#065f46",
            border: `1px solid ${toast.type === "error" ? "#fca5a5" : "#a7f3d0"}`,
            fontWeight: 700,
            fontSize: "13.5px",
            display: "flex",
            alignItems: "center",
            gap: "10px",
            boxShadow: "0 4px 12px rgba(0,0,0,0.05)",
          }}
        >
          <span>{toast.type === "error" ? "⚠️" : "✅"}</span>
          <span>{toast.message}</span>
        </div>
      )}

      {/* ── 2. THẺ THỐNG KÊ KPI ROLE CARDS (INTERACTIVE) ── */}
      <section className="user-kpi-grid">
        <div
          className={`user-kpi-card ${roleFilter === "all" ? "active" : ""}`}
          onClick={() => setRoleFilter("all")}
          title="Xem tất cả tài khoản"
        >
          <div className="user-kpi-icon all">👥</div>
          <div className="user-kpi-body">
            <span className="user-kpi-label">Tất cả tài khoản</span>
            <span className="user-kpi-value">{stats.total}</span>
            <span className="user-kpi-sub">Toàn hệ thống trang trại</span>
          </div>
        </div>

        <div
          className={`user-kpi-card ${roleFilter === "admin" ? "active" : ""}`}
          onClick={() => setRoleFilter(roleFilter === "admin" ? "all" : "admin")}
          title="Lọc tài khoản Quản trị viên"
        >
          <div className="user-kpi-icon admin">🛡️</div>
          <div className="user-kpi-body">
            <span className="user-kpi-label">Quản trị viên (Admin)</span>
            <span className="user-kpi-value" style={{ color: "#dc2626" }}>{stats.admin}</span>
            <span className="user-kpi-sub">Toàn quyền hệ thống</span>
          </div>
        </div>

        <div
          className={`user-kpi-card ${roleFilter === "manager" ? "active" : ""}`}
          onClick={() => setRoleFilter(roleFilter === "manager" ? "all" : "manager")}
          title="Lọc tài khoản Quản lý"
        >
          <div className="user-kpi-icon manager">👔</div>
          <div className="user-kpi-body">
            <span className="user-kpi-label">Quản lý (Manager)</span>
            <span className="user-kpi-value" style={{ color: "#2563eb" }}>{stats.manager}</span>
            <span className="user-kpi-sub">Kế hoạch vụ & thu hoạch</span>
          </div>
        </div>

        <div
          className={`user-kpi-card ${roleFilter === "staff" ? "active" : ""}`}
          onClick={() => setRoleFilter(roleFilter === "staff" ? "all" : "staff")}
          title="Lọc tài khoản Nhân viên"
        >
          <div className="user-kpi-icon staff">👨‍🌾</div>
          <div className="user-kpi-body">
            <span className="user-kpi-label">Nhân viên (Staff)</span>
            <span className="user-kpi-value" style={{ color: "#059669" }}>{stats.staff}</span>
            <span className="user-kpi-sub">Chăm sóc & IoT thực địa</span>
          </div>
        </div>

        <div
          className={`user-kpi-card ${roleFilter === "user" ? "active" : ""}`}
          onClick={() => setRoleFilter(roleFilter === "user" ? "all" : "user")}
          title="Lọc tài khoản Người dùng"
        >
          <div className="user-kpi-icon user">👤</div>
          <div className="user-kpi-body">
            <span className="user-kpi-label">Người dùng (User)</span>
            <span className="user-kpi-value" style={{ color: "#475569" }}>{stats.user}</span>
            <span className="user-kpi-sub">Tra cứu công khai</span>
          </div>
        </div>
      </section>

      {/* ── 3. MODAL DIALOG TẠO / SỬA TÀI KHOẢN NGƯỜI DÙNG ── */}
      {showForm && (
        <div
          className="user-form-modal-overlay"
          onClick={handleCloseForm}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="user-form-modal-container"
            onClick={(e) => e.stopPropagation()}
          >
            <form className="user-form-card modal-variant" onSubmit={handleSubmitForm} noValidate>
          <div className="user-form-header">
            <div>
              <div className="user-eyebrow" style={{ color: "#059669", marginBottom: "4px" }}>
                <span>{editingUser ? "CẬP NHẬT TÀI KHOẢN" : "CẤP TÀI KHOẢN MỚI"}</span>
              </div>
              <h2 className="user-form-header-title">
                {editingUser ? `Chỉnh sửa: ${editingUser.name}` : "Thêm người dùng & Cấp quyền truy cập"}
              </h2>
              <p className="user-form-header-sub">
                {editingUser
                  ? "Điều chỉnh vai trò phân quyền, cơ sở nhà kính phụ trách hoặc cấp lại mật khẩu đăng nhập."
                  : "Tạo tài khoản mới và thiết lập vai trò truy cập tương ứng trong hệ thống."}
              </p>
            </div>
            <button
              type="button"
              className="user-form-close-btn"
              onClick={handleCloseForm}
              title="Đóng biểu mẫu"
            >
              ✕
            </button>
          </div>

          {formError && (
            <div className="user-form-error-banner">
              <span>⚠️</span>
              <span>{formError}</span>
            </div>
          )}

          <div className="user-form-grid">
            {/* Họ và tên */}
            <div className="user-field-group">
              <label className="user-field-label">
                <span>Họ và tên</span>
                <span className="req">*</span>
              </label>
              <input
                type="text"
                className={`user-field-input ${fieldErrors.name ? "error-border" : ""}`}
                placeholder="VD: Nguyễn Văn An"
                value={formData.name}
                onChange={handleNameChange}
              />
              {fieldErrors.name && (
                <span className="user-field-error-text">⚠️ {fieldErrors.name}</span>
              )}
            </div>

            {/* Số điện thoại */}
            <div className="user-field-group">
              <label className="user-field-label">
                <span>Số điện thoại</span>
                <span className="req">*</span>
              </label>
              <input
                type="tel"
                className={`user-field-input ${fieldErrors.phone ? "error-border" : ""}`}
                placeholder="VD: 0912345678"
                value={formData.phone}
                onChange={handlePhoneChange}
                onPaste={handlePhonePaste}
                maxLength={10}
              />
              {fieldErrors.phone && (
                <span className="user-field-error-text">⚠️ {fieldErrors.phone}</span>
              )}
            </div>

            {/* Email */}
            <div className="user-field-group">
              <label className="user-field-label">
                <span>Email đăng nhập</span>
                <span className="req">*</span>
              </label>
              <input
                type="email"
                className={`user-field-input ${fieldErrors.email ? "error-border" : ""}`}
                placeholder="VD: user@greenhouse.com"
                value={formData.email}
                disabled={Boolean(editingUser)}
                onChange={handleEmailChange}
              />
              {fieldErrors.email && (
                <span className="user-field-error-text">⚠️ {fieldErrors.email}</span>
              )}
            </div>

            {/* Vai trò */}
            <div className="user-field-group">
              <label className="user-field-label">
                <span>Vai trò phân quyền</span>
                <span className="req">*</span>
              </label>
              <select
                className="user-field-select"
                value={formData.role}
                onChange={(e) => setFormData({ ...formData, role: e.target.value })}
              >
                <option value="staff">👨‍🌾 Nhân viên (Staff) - Ghi nhật ký & IoT</option>
                <option value="manager">👔 Quản lý (Manager) - Lập kế hoạch vụ & lô hàng</option>
                <option value="admin">🛡️ Quản trị viên (Admin) - Toàn quyền quản trị</option>
                <option value="user">👤 Người dùng (User) - Tra cứu công khai</option>
              </select>
            </div>

            {/* Cơ sở nhà kính */}
            <div className="user-field-group">
              <label className="user-field-label">
                <span>Cơ sở nhà kính phụ trách</span>
              </label>
              <select
                className="user-field-select"
                value={formData.greenhouse}
                onChange={(e) => setFormData({ ...formData, greenhouse: e.target.value })}
              >
                <option value="">-- Toàn bộ trang trại / Không cố định --</option>
                {greenhouses.map((gh) => (
                  <option key={gh._id} value={gh._id}>
                    🌿 {gh.name || `Nhà kính ${gh.code || gh._id}`}
                  </option>
                ))}
              </select>
            </div>

            {/* Mật khẩu */}
            <div className="user-field-group">
              <label className="user-field-label">
                <span>{editingUser ? "Mật khẩu mới (Tùy chọn)" : "Mật khẩu ban đầu"}</span>
                {!editingUser && <span className="req">*</span>}
              </label>
              <PasswordInput
                name="password"
                placeholder={editingUser ? "Để trống nếu không muốn đổi..." : "Tối thiểu 6 ký tự"}
                value={formData.password}
                onChange={handlePasswordChange}
                className={fieldErrors.password ? "error-border" : ""}
              />
              {fieldErrors.password && (
                <span className="user-field-error-text">⚠️ {fieldErrors.password}</span>
              )}
              <div className="user-pwd-helper-row">
                <p className="user-pwd-hint">
                  {editingUser
                    ? "💡 Chỉ nhập khi cần cấp lại mật khẩu cho người dùng."
                    : "Khuyến nghị sinh mật khẩu ngẫu nhiên để đảm bảo bảo mật."}
                </p>
                <div className="user-pwd-actions">
                  <button
                    type="button"
                    onClick={handleGenerateRandomPasswordForCreate}
                    className="user-btn-mini"
                    title="Sinh chuỗi mật khẩu mạnh"
                  >
                    🎲 Sinh mật khẩu
                  </button>
                  {formData.password && (
                    <button
                      type="button"
                      onClick={handleCopyCreatePassword}
                      className={`user-btn-mini ${createCopied ? "copied" : ""}`}
                    >
                      {createCopied ? "✓ Đã sao chép!" : "📋 Sao chép"}
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Trạng thái kích hoạt (Chỉ hiển thị khi sửa) */}
            {editingUser && (
              <div className="user-field-group full-width">
                <label
                  className="user-toggle-box"
                  style={{ cursor: "pointer", userSelect: "none", display: "flex", justifyContent: "space-between", alignItems: "center" }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    <span style={{ fontSize: "20px" }}>
                      {formData.isActive !== false && formData.isVerified !== false && formData.is_active !== false ? "✅" : "🔒"}
                    </span>
                    <div>
                      <strong style={{ fontSize: "13.5px", color: "#1e293b", display: "block" }}>
                        Kích hoạt tài khoản đăng nhập
                      </strong>
                      <span style={{ fontSize: "12.5px", color: "#64748b" }}>
                        {formData.isActive !== false && formData.isVerified !== false && formData.is_active !== false
                          ? "Tài khoản đang được phép đăng nhập vào hệ thống bình thường."
                          : "Tài khoản bị tạm khóa, không thể đăng nhập cho đến khi được kích hoạt lại."}
                      </span>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(formData.isActive !== false && formData.isVerified !== false && formData.is_active !== false)}
                    onChange={(e) => {
                      const nextVal = e.target.checked;
                      setFormData((prev) => ({
                        ...prev,
                        isVerified: nextVal,
                        isActive: nextVal,
                        is_active: nextVal,
                      }));
                    }}
                    style={{ width: "20px", height: "20px", cursor: "pointer" }}
                  />
                </label>
              </div>
            )}

            {/* Ảnh đại diện (Avatar) */}
            <div className="user-field-group full-width">
              <label className="user-field-label">
                <span>Ảnh đại diện (Avatar)</span>
                <span style={{ fontSize: "11.5px", fontWeight: 400, color: "#64748b" }}>
                  (Tùy chọn tải ảnh chân dung JPG, PNG hoặc gỡ bỏ ảnh hiện tại)
                </span>
              </label>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "16px",
                  background: "#f8fafc",
                  padding: "12px 16px",
                  borderRadius: "12px",
                  border: "1px solid #e2e8f0",
                }}
              >
                <div
                  className="user-avatar-wrap"
                  style={{ width: "52px", height: "52px", minWidth: "52px" }}
                >
                  {avatarPreview && !removeAvatar ? (
                    <img
                      src={avatarPreview}
                      alt="Avatar Preview"
                      style={{
                        width: "52px",
                        height: "52px",
                        objectFit: "cover",
                        borderRadius: "12px",
                      }}
                    />
                  ) : (
                    <div
                      className="user-avatar-placeholder"
                      style={{
                        width: "52px",
                        height: "52px",
                        background: ROLE_CONFIG[formData.role]?.color || "#059669",
                        fontSize: "18px",
                      }}
                    >
                      {formData.name?.charAt(0)?.toUpperCase() || "U"}
                    </div>
                  )}
                </div>
                <div
                  style={{
                    display: "flex",
                    gap: "10px",
                    alignItems: "center",
                    flexWrap: "wrap",
                  }}
                >
                  <label
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "6px",
                      padding: "8px 14px",
                      background: "#ffffff",
                      border: "1px solid #cbd5e1",
                      borderRadius: "8px",
                      cursor: "pointer",
                      fontSize: "12.5px",
                      fontWeight: 600,
                      color: "#334155",
                    }}
                  >
                    📷 {avatarPreview && !removeAvatar ? "Thay đổi ảnh đại diện..." : "Tải ảnh lên..."}
                    <input
                      type="file"
                      accept="image/png, image/jpeg, image/webp"
                      style={{ display: "none" }}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          setAvatarFile(file);
                          setAvatarPreview(URL.createObjectURL(file));
                          setRemoveAvatar(false);
                        }
                      }}
                    />
                  </label>
                  {(avatarPreview || editingUser?.image) && !removeAvatar && (
                    <button
                      type="button"
                      onClick={() => {
                        setAvatarFile(null);
                        setAvatarPreview(null);
                        setRemoveAvatar(true);
                      }}
                      style={{
                        padding: "8px 14px",
                        background: "#fee2e2",
                        border: "1px solid #fca5a5",
                        borderRadius: "8px",
                        color: "#dc2626",
                        fontSize: "12.5px",
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      🗑️ Gỡ bỏ ảnh này
                    </button>
                  )}
                  {removeAvatar && (
                    <span style={{ fontSize: "12px", color: "#dc2626", fontWeight: 600 }}>
                      ⚠️ Ảnh hiện tại sẽ được gỡ bỏ khi bạn bấm "Lưu thay đổi".
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="user-form-actions">
            <LoadingButton
              type="submit"
              variant="primary"
              loading={submitting}
              loadingText="Đang lưu..."
              icon="✓"
              style={{ minWidth: "160px" }}
            >
              {editingUser ? "Lưu thay đổi" : "Cấp tài khoản mới"}
            </LoadingButton>
            <button
              type="button"
              className="user-action-btn edit"
              onClick={handleCloseForm}
            >
              Hủy bỏ
            </button>
          </div>
        </form>
          </div>
        </div>
      )}

      {/* ── 4. THANH CÔNG CỤ BỘ LỌC TÌM KIẾM ── */}
      <div className="user-filter-toolbar">
        <div className="user-filter-left">
          <div className="user-search-wrapper">
            <span className="user-search-icon">🔍</span>
            <input
              type="text"
              className="user-search-input"
              placeholder="Tìm theo họ tên, email, số điện thoại..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <select
            className="user-filter-select"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
          >
            <option value="all">Tất cả vai trò ({users.length})</option>
            <option value="admin">🛡️ Quản trị viên (Admin)</option>
            <option value="manager">👔 Quản lý (Manager)</option>
            <option value="staff">👨‍🌾 Nhân viên (Staff)</option>
            <option value="user">👤 Người dùng (User)</option>
          </select>

          <select
            className="user-filter-select"
            value={greenhouseFilter}
            onChange={(e) => setGreenhouseFilter(e.target.value)}
          >
            <option value="all">Tất cả cơ sở nhà kính</option>
            <option value="none">Chưa phân công nhà kính</option>
            {greenhouses.map((gh) => (
              <option key={gh._id} value={gh._id}>
                🌿 {gh.name || `Nhà kính ${gh.code || gh._id}`}
              </option>
            ))}
          </select>

          {(search || roleFilter !== "all" || greenhouseFilter !== "all") && (
            <button
              type="button"
              className="user-filter-reset btn-reset-filter"
              onClick={() => {
                setSearch("");
                setRoleFilter("all");
                setGreenhouseFilter("all");
              }}
              title="Đặt lại bộ lọc người dùng"
            >
              <RotateCcw size={14} aria-hidden="true" />
              <span>Đặt lại bộ lọc</span>
            </button>
          )}
        </div>

        <div className="user-filter-count">
          Hiển thị <strong>{paginatedUsers.length}</strong> / {sortedUsers.length} tài khoản (Tổng: {users.length})
        </div>
      </div>

      {/* ── 5. BẢNG DANH SÁCH TÀI KHOẢN (USER TABLE) ── */}
      <div className="user-table-card">
        {loading ? (
          <div className="user-empty-state">
            <div className="loader-ring" style={{ width: "36px", height: "36px" }} />
            <p className="user-empty-title">Đang đồng bộ dữ liệu người dùng...</p>
            <p className="user-empty-desc">Hệ thống đang truy xuất dữ liệu phân quyền và nhà kính.</p>
          </div>
        ) : sortedUsers.length === 0 ? (
          <div className="user-empty-state">
            <div className="user-empty-icon">👥</div>
            <p className="user-empty-title">Không tìm thấy tài khoản nào</p>
            <p className="user-empty-desc">
              Không có tài khoản nào khớp với từ khóa tìm kiếm hoặc bộ lọc hiện tại.
            </p>
          </div>
        ) : (
          <>
            <div className="user-table-scroll">
              <table className="user-table">
                <thead>
                  <tr>
                    <th
                      style={{ width: "21%", minWidth: "180px", cursor: "pointer" }}
                      className="user-th-sortable"
                      onClick={() => handleSort("name")}
                      title="Nhấn để sắp xếp theo Họ và tên"
                    >
                      <div className="user-th-content">
                        <span>Thành viên</span>
                        <span className={`user-sort-icon ${sortConfig.field === "name" ? "active" : ""}`}>
                          {sortConfig.field === "name" ? (sortConfig.direction === "asc" ? "▲" : "▼") : "⇅"}
                        </span>
                      </div>
                    </th>
                    <th
                      style={{ width: "13%", minWidth: "115px", cursor: "pointer" }}
                      className="user-th-sortable"
                      onClick={() => handleSort("phone")}
                      title="Nhấn để sắp xếp theo Số điện thoại"
                    >
                      <div className="user-th-content">
                        <span>Thông tin liên hệ</span>
                        <span className={`user-sort-icon ${sortConfig.field === "phone" ? "active" : ""}`}>
                          {sortConfig.field === "phone" ? (sortConfig.direction === "asc" ? "▲" : "▼") : "⇅"}
                        </span>
                      </div>
                    </th>
                    <th
                      style={{ width: "15%", minWidth: "140px", cursor: "pointer" }}
                      className="user-th-sortable"
                      onClick={() => handleSort("role")}
                      title="Nhấn để sắp xếp theo Vai trò"
                    >
                      <div className="user-th-content">
                        <span>Vai trò & Phân quyền</span>
                        <span className={`user-sort-icon ${sortConfig.field === "role" ? "active" : ""}`}>
                          {sortConfig.field === "role" ? (sortConfig.direction === "asc" ? "▲" : "▼") : "⇅"}
                        </span>
                      </div>
                    </th>
                    <th
                      style={{ width: "14%", minWidth: "125px", cursor: "pointer" }}
                      className="user-th-sortable"
                      onClick={() => handleSort("greenhouse")}
                      title="Nhấn để sắp xếp theo Cơ sở quản lý"
                    >
                      <div className="user-th-content">
                        <span>Cơ sở</span>
                        <span className={`user-sort-icon ${sortConfig.field === "greenhouse" ? "active" : ""}`}>
                          {sortConfig.field === "greenhouse" ? (sortConfig.direction === "asc" ? "▲" : "▼") : "⇅"}
                        </span>
                      </div>
                    </th>
                    <th
                      style={{ width: "12%", minWidth: "115px", cursor: "pointer" }}
                      className="user-th-sortable"
                      onClick={() => handleSort("status")}
                      title="Nhấn để sắp xếp theo Trạng thái hoạt động"
                    >
                      <div className="user-th-content">
                        <span>Trạng thái</span>
                        <span className={`user-sort-icon ${sortConfig.field === "status" ? "active" : ""}`}>
                          {sortConfig.field === "status" ? (sortConfig.direction === "asc" ? "▲" : "▼") : "⇅"}
                        </span>
                      </div>
                    </th>
                    <th
                      style={{ width: "11%", minWidth: "105px", cursor: "pointer" }}
                      className="user-th-sortable"
                      onClick={() => handleSort("createdAt")}
                      title="Nhấn để sắp xếp theo Ngày tạo"
                    >
                      <div className="user-th-content">
                        <span>Ngày tạo</span>
                        <span className={`user-sort-icon ${sortConfig.field === "createdAt" ? "active" : ""}`}>
                          {sortConfig.field === "createdAt" ? (sortConfig.direction === "asc" ? "▲" : "▼") : "⇅"}
                        </span>
                      </div>
                    </th>
                    <th style={{ width: "14%", minWidth: "135px", textAlign: "right" }}>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedUsers.map((u) => {
                    const isMe = u._id === currentUser?._id;
                    const roleInfo = ROLE_CONFIG[u.role] || ROLE_CONFIG.user;
                    const userGh =
                      typeof u.greenhouse === "object"
                        ? u.greenhouse?.name || u.greenhouse?.code
                        : greenhouses.find((g) => g._id === u.greenhouse)?.name;

                    return (
                      <tr key={u._id} className={isMe ? "is-me" : ""}>
                        {/* Thành viên */}
                        <td>
                          <div className="user-profile-cell">
                            <div className="user-avatar-wrap">
                              {u.image ? (
                                <img
                                  src={u.image}
                                  alt={u.name}
                                  className="user-avatar-img"
                                  onError={(e) => {
                                    e.target.style.display = "none";
                                  }}
                                />
                              ) : (
                                <div
                                  className="user-avatar-placeholder"
                                  style={{ background: roleInfo.color }}
                                >
                                  {u.name?.charAt(0)?.toUpperCase() || "U"}
                                </div>
                              )}
                            </div>
                            <div className="user-profile-info">
                              <div className="user-name-title">
                                <span>{u.name}</span>
                                {isMe && <span className="user-me-badge">Bạn</span>}
                              </div>
                              <span className="user-email-text">{u.email}</span>
                            </div>
                          </div>
                        </td>

                        {/* Liên hệ */}
                        <td>
                          <div className="user-contact-phone">
                            <span>📞</span>
                            <span>{u.phone || "—"}</span>
                          </div>
                          <div className="user-contact-id">ID: #{u._id.slice(-6)}</div>
                        </td>

                        {/* Vai trò */}
                        <td>
                          <RoleSelectDropdown
                            value={u.role}
                            onChange={(newRole) => handleQuickRoleChange(u._id, newRole)}
                            isMe={isMe}
                          />
                        </td>

                        {/* Cơ sở */}
                        <td>
                          {userGh ? (
                            <span
                              className="user-gh-pill"
                              title={`Cơ sở quản lý: ${userGh}`}
                            >
                              <span className="user-gh-icon">🌿</span>
                              <span className="user-gh-name">{userGh}</span>
                            </span>
                          ) : (
                            <span className="user-gh-pill none" title="Phạm vi truy cập: Toàn trang trại">
                              Toàn trang trại
                            </span>
                          )}
                        </td>

                        {/* Trạng thái */}
                        <td>
                          {u.isVerified !== false && u.isActive !== false && u.is_active !== false ? (
                            <span className="user-status-pill active">✓ Đã kích hoạt</span>
                          ) : (
                            <span className="user-status-pill inactive">🔒 Đã khóa</span>
                          )}
                        </td>

                        {/* Ngày tạo */}
                        <td className="user-td-date">
                          <span className="user-date-text">{formatDateTime(u.createdAt)}</span>
                        </td>

                        {/* Thao tác */}
                        <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                          <div className="user-action-buttons">
                            <button
                              type="button"
                              className="user-action-btn edit"
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                handleStartEdit(u);
                              }}
                              title="Chỉnh sửa thông tin & phân quyền"
                            >
                              ✏ Sửa
                            </button>

                            {!isMe && (
                              <button
                                type="button"
                                className={`user-action-btn ${u.isVerified !== false && u.isActive !== false && u.is_active !== false ? "lock" : "unlock"}`}
                                onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  handleToggleStatus(u);
                                }}
                                title={u.isVerified !== false && u.isActive !== false && u.is_active !== false ? "Khóa tài khoản" : "Kích hoạt tài khoản"}
                              >
                                {u.isVerified !== false && u.isActive !== false && u.is_active !== false ? "🔒 Khóa" : "🔓 Mở"}
                              </button>
                            )}

                            {isAdmin && !isMe && (
                              <button
                                type="button"
                                className="user-action-btn delete"
                                onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  setDeleteModal(u);
                                }}
                                title="Xóa tài khoản này"
                              >
                                🗑️
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* ── 5.1. THANH PHÂN TRANG DANH SÁCH (10 NGƯỜI DÙNG / TRANG) ── */}
            {sortedUsers.length > 0 && (
              <div className="user-pagination-wrap">
                <div className="user-pagination-info">
                  Hiển thị <strong>{(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, sortedUsers.length)}</strong> trên tổng số <strong>{sortedUsers.length}</strong> người dùng
                </div>

                <div className="user-pagination-controls">
                  <button
                    type="button"
                    className="user-page-nav-btn"
                    disabled={currentPage === 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    title="Trang trước"
                  >
                    « Trước
                  </button>

                  <div className="user-page-numbers">
                    {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => (
                      <button
                        key={pageNum}
                        type="button"
                        className={`user-page-num-btn ${currentPage === pageNum ? "active" : ""}`}
                        onClick={() => setCurrentPage(pageNum)}
                      >
                        {pageNum}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    className="user-page-nav-btn"
                    disabled={currentPage === totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    title="Trang tiếp theo"
                  >
                    Sau »
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* ── 6. MODAL XÁC NHẬN XÓA TÀI KHOẢN (ADMIN ONLY) ── */}
      <ActionConfirmModal
        isOpen={Boolean(deleteModal)}
        isLoading={deleting}
        onClose={() => setDeleteModal(null)}
        onConfirm={handleConfirmDelete}
        title="Xác nhận xóa tài khoản"
        message={`Bạn có chắc chắn muốn xóa vĩnh viễn tài khoản "${deleteModal?.name}" (${deleteModal?.email}) khỏi hệ thống? Thao tác này không thể hoàn tác.`}
        confirmText="🗑️ Xóa vĩnh viễn"
        variant="danger"
        icon="🗑️"
      />
    </div>
  );
}