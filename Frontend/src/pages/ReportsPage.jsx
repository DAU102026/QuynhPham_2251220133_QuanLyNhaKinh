import { BarChart3 } from "lucide-react";

export default function ReportsPage() {
  return (
    <div className="p-6">
      <div className="bg-white rounded-xl p-8 text-center border border-gray-100 shadow-sm">
        <BarChart3 className="w-12 h-12 text-emerald-600 mx-auto mb-3" />
        <h2 className="text-xl font-bold text-gray-800">Báo cáo & Thống kê Sản lượng</h2>
        <p className="text-gray-500 text-sm mt-2 max-w-md mx-auto">
          Thống kê sản lượng rau củ, hiệu suất thu hoạch, nhật ký chăm sóc và dữ liệu môi trường vi khí hậu theo tháng/năm.
        </p>
      </div>
    </div>
  );
}
