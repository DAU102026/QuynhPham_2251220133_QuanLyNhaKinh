import { useAuth } from "../../context/AuthContext";

export default function HasPermission({ roles, fallback = null, children }) {
  const { role, loading } = useAuth();

  if (loading) return null;

  if (!roles || roles.length === 0) {
    return children;
  }

  const hasAccess = roles.includes(role);

  return hasAccess ? children : fallback;
}