import { Package } from "lucide-react";

export default function ProductPage() {
  return (
    <div className="p-6">
      <div className="bg-white rounded-xl p-8 text-center border border-gray-100 shadow-sm">
        <Package className="w-12 h-12 text-emerald-600 mx-auto mb-3" />
        <h2 className="text-xl font-bold text-gray-800">Quản lý Sản phẩm Nông sản</h2>
        <p className="text-gray-500 text-sm mt-2 max-w-md mx-auto">
          Phân hệ danh mục sản phẩm thương phẩm, đóng gói và giá bán thuộc Version 02 của hệ thống.
        </p>
      </div>
    </div>
  );
}
