import { Link } from "react-router-dom";
import { Sprout, ShieldCheck, ArrowRight } from "lucide-react";

export default function CustomerHomePage() {
  return (
    <div className="max-w-6xl mx-auto px-6 py-12">
      <div className="text-center py-12">
        <h1 className="text-4xl font-extrabold text-emerald-800 mb-4">
          Nông sản Sạch từ Nhà kính Công nghệ cao
        </h1>
        <p className="text-gray-600 max-w-2xl mx-auto mb-8">
          Hệ thống trồng rau thủy canh và nhà màng thông minh, giám sát vi khí hậu thời gian thực chuẩn VietGAP.
        </p>
        <div className="flex justify-center gap-4">
          <Link
            to="/shop"
            className="px-6 py-3 bg-emerald-600 text-white rounded-xl font-medium hover:bg-emerald-700 flex items-center gap-2"
          >
            Khám phá Cửa hàng <ArrowRight className="w-4 h-4" />
          </Link>
          <Link
            to="/workspace"
            className="px-6 py-3 bg-white text-emerald-700 border border-emerald-600 rounded-xl font-medium hover:bg-emerald-50"
          >
            Quản trị Nhà kính
          </Link>
        </div>
      </div>
    </div>
  );
}
