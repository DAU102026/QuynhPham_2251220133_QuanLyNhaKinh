import { QrCode } from "lucide-react";

export default function TraceabilityPage({ isWorkspace = false }) {
  return (
    <div className="p-6">
      <div className="bg-white rounded-xl p-8 text-center border border-gray-100 shadow-sm">
        <QrCode className="w-12 h-12 text-emerald-600 mx-auto mb-3" />
        <h2 className="text-xl font-bold text-gray-800">
          {isWorkspace ? "Quản lý Truy xuất Nguồn gốc Mùa vụ" : "Cổng Truy xuất Nguồn gốc Rau sạch"}
        </h2>
        <p className="text-gray-500 text-sm mt-2 max-w-md mx-auto">
          Tra cứu toàn bộ quy trình gieo hạt, chăm sóc và thu hoạch rau củ theo tiêu chuẩn VietGAP. Phân hệ thuộc Version 02.
        </p>
      </div>
    </div>
  );
}
