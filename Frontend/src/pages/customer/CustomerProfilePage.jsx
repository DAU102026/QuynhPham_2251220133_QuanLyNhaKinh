import { useAuth } from "../../context/AuthContext";
import { User } from "lucide-react";

export default function CustomerProfilePage() {
  const { user } = useAuth();

  return (
    <div className="max-w-2xl mx-auto px-6 py-12">
      <div className="bg-white rounded-xl p-6 border border-gray-100 shadow-sm">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-12 h-12 bg-emerald-100 text-emerald-700 rounded-full flex items-center justify-center font-bold">
            <User className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-gray-800">{user?.name || "Khách hàng"}</h2>
            <p className="text-sm text-gray-500">{user?.email || "Chưa cập nhật email"}</p>
          </div>
        </div>
        <div className="text-sm space-y-3 text-gray-700 border-t pt-4">
          <p><strong>Vai trò:</strong> {user?.role || "Khách hàng"}</p>
          <p><strong>Số điện thoại:</strong> {user?.phone || "Chưa cập nhật"}</p>
        </div>
      </div>
    </div>
  );
}
