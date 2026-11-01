import { useAuth } from "../context/AuthContext";

export function usePermission() {
  const { user, role, isAuthenticated, loading, can, hasRole } = useAuth();

  const isAdmin = role === "admin";
  const isManager = role === "manager";
  const isStaff = role === "staff";
  const isUser = role === "user";

  const isManagerOrHigher = isAdmin || isManager;
  const isStaffOrHigher = isAdmin || isManager || isStaff;

  return {
    user,
    role,
    isAuthenticated,
    loading,
    isAdmin,
    isManager,
    isStaff,
    isUser,
    isManagerOrHigher,
    isStaffOrHigher,
    can,
    hasRole,
  };
}

export default usePermission;