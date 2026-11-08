import { Link } from "react-router-dom";
import { ShoppingBag } from "lucide-react";
import { useCart } from "../../context/CartContext";

const sampleProducts = [
  { _id: "p1", name: "Xà lách Thủy Canh Lô Lô Xanh", price: 35000, unit: "kg" },
  { _id: "p2", name: "Cà chua bi Cherry đỏ ngọt", price: 45000, unit: "hộp 500g" },
  { _id: "p3", name: "Dưa leo Baby sạch", price: 30000, unit: "kg" },
  { _id: "p4", name: "Cải Kale Khủng Long VietGAP", price: 50000, unit: "kg" },
];

export default function ShopPage() {
  const { addToCart } = useCart();

  return (
    <div className="max-w-6xl mx-auto px-6 py-10">
      <h1 className="text-2xl font-bold text-gray-800 mb-6">Nông Sản Sạch</h1>
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-6">
        {sampleProducts.map((p) => (
          <div key={p._id} className="bg-white rounded-xl p-4 border border-gray-100 shadow-sm flex flex-col justify-between">
            <div>
              <div className="h-36 bg-emerald-50 rounded-lg flex items-center justify-center text-4xl mb-3">🥗</div>
              <h3 className="font-semibold text-gray-800">{p.name}</h3>
              <p className="text-emerald-600 font-bold mt-1">{p.price.toLocaleString("vi-VN")} đ <span className="text-xs text-gray-400">/{p.unit}</span></p>
            </div>
            <button
              onClick={() => addToCart(p, 1)}
              className="mt-4 w-full py-2 bg-emerald-600 text-white rounded-lg text-sm font-medium hover:bg-emerald-700 flex items-center justify-center gap-2"
            >
              <ShoppingBag className="w-4 h-4" /> Thêm giỏ hàng
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
