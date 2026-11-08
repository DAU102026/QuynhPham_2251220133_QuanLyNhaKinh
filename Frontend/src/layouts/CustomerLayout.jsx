import { Outlet, Link, NavLink } from "react-router-dom";
import { ShoppingBag, Sprout, User } from "lucide-react";
import { useCart } from "../context/CartContext";

export default function CustomerLayout() {
  const { totalCount } = useCart();

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <header className="bg-white border-b sticky top-0 z-40 px-6 py-4 flex justify-between items-center">
        <Link to="/" className="flex items-center gap-2 font-bold text-emerald-600 text-lg">
          <Sprout className="w-6 h-6" />
          <span>Greenhouse Fresh</span>
        </Link>
        <nav className="flex gap-6 text-sm font-medium text-gray-600">
          <NavLink to="/" className="hover:text-emerald-600">Trang chủ</NavLink>
          <NavLink to="/shop" className="hover:text-emerald-600">Sản phẩm</NavLink>
          <NavLink to="/traceability" className="hover:text-emerald-600">Truy xuất</NavLink>
          <NavLink to="/about" className="hover:text-emerald-600">Về chúng tôi</NavLink>
          <NavLink to="/contact" className="hover:text-emerald-600">Liên hệ</NavLink>
          <NavLink to="/workspace" className="text-emerald-700 font-semibold hover:underline">Quản trị Nhà kính →</NavLink>
        </nav>
        <div className="flex items-center gap-4">
          <Link to="/shop" className="relative p-2 text-gray-600 hover:text-emerald-600">
            <ShoppingBag className="w-5 h-5" />
            {totalCount > 0 && (
              <span className="absolute -top-1 -right-1 bg-emerald-600 text-white rounded-full text-xs w-4 h-4 flex items-center justify-center">
                {totalCount}
              </span>
            )}
          </Link>
          <Link to="/login" className="p-2 text-gray-600 hover:text-emerald-600">
            <User className="w-5 h-5" />
          </Link>
        </div>
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="bg-white border-t py-6 text-center text-xs text-gray-500">
        © 2026 Greenhouse Management System. All rights reserved.
      </footer>
    </div>
  );
}
