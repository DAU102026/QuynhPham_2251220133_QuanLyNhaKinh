import { X, ShieldAlert, CheckSquare } from "lucide-react";

export default function PestDetailModal({ pest, isOpen, onClose }) {
  if (!isOpen || !pest) return null;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-container p-5 max-w-md bg-white rounded-xl shadow-lg" onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-between items-center mb-4">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-amber-500" />
            <h3 className="font-semibold text-gray-800">{pest.name || "Chi tiết sâu bệnh hại"}</h3>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-gray-100 rounded-full">
            <X className="w-5 h-5 text-gray-400" />
          </button>
        </div>
        <div className="text-sm text-gray-600 space-y-3">
          <p><strong>Triệu chứng:</strong> {pest.symptoms || "Xuất hiện đốm vàng trên bề mặt lá"}</p>
          <p><strong>Biện pháp IPM:</strong> {pest.treatment || "Cắt tỉa lá bệnh, tăng cường thông gió và phun chế phẩm sinh học tỏi ớt."}</p>
          <p><strong>Mức độ nguy hiểm:</strong> <span className="text-amber-600 font-medium">{pest.severity || "Trung bình"}</span></p>
        </div>
        <div className="mt-5 flex justify-end">
          <button onClick={onClose} className="px-4 py-2 bg-gray-100 text-gray-700 rounded-lg text-sm hover:bg-gray-200">
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
}
