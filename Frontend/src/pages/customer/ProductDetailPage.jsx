import { useParams, Link } from "react-router-dom";
import { ArrowLeft, ShoppingBag } from "lucide-react";
import { useCart } from "../../context/CartContext";

export default function ProductDetailPage() {
  const { id } = useParams();
  const { addToCart } = useCart();

  const product = {
    _id: id || "p1",
    name: "Rau Nông Sản Sạch Nhà Kính",
    price: 35000,
    unit: "kg",
    desc: "Được trồng và kiểm soát tự động bằng hệ thống cảm biến IoT nhiệt độ, độ ẩm chuẩn VietGAP.",
  };

  return (
    <div className="max-w-4xl mx-auto px-6 py-10">
      <Link to="/shop" className="text-emerald-600 text-sm flex items-center gap-1 mb-6">
        <ArrowLeft className="w-4 h-4" /> Quay lại Cửa hàng
      </Link>
      <div className="bg-white rounded-xl p-8 border border-gray-100 shadow-sm flex flex-col md:flex-row gap-8">
        <div className="w-full md:w-1/2 h-64 bg-emerald-50 rounded-xl flex items-center justify-center text-6xl">
          🥬
        </div>
        <div className="w-full md:w-1/2 flex flex-col justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-800">{product.name}</h1>
            <p className="text-2xl text-emerald-600 font-bold mt-2">
              {product.price.toLocaleString("vi-VN")} đ <span className="text-sm text-gray-400">/{product.unit}</span>
            </p>
            <p className="text-gray-600 text-sm mt-4">{product.desc}</p>
          </div>
          <button
            onClick={() => addToCart(product, 1)}
            className="mt-6 py-3 bg-emerald-600 text-white rounded-xl font-medium hover:bg-emerald-700 flex items-center justify-center gap-2"
          >
            <ShoppingBag className="w-5 h-5" /> Thêm vào giỏ hàng
          </button>
        </div>
      </div>
    </div>
  );
}
