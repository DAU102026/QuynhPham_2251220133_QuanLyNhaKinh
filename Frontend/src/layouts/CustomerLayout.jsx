import { useState } from "react";
import { Outlet } from "react-router-dom";
import CustomerNavbar from "./CustomerNavbar";
import CustomerFooter from "./CustomerFooter";
import CartModal from "../pages/customer/CartModal";
import FloatingChatbot from "../components/chatbot/FloatingChatbot";
import ErrorBoundary from "../components/common/ErrorBoundary";
import "./CustomerLayout.css";

export default function CustomerLayout() {
  const [isCartOpen, setIsCartOpen] = useState(false);

  return (
    <div className="customer-layout-root">
      {/* Thanh điều hướng E-Commerce hàng đầu */}
      <CustomerNavbar onOpenCart={() => setIsCartOpen(true)} />

      {/* Vùng nội dung các trang khách hàng */}
      <main className="cust-layout-main">
        <ErrorBoundary title="Lỗi tải trang nội dung">
          <Outlet />
        </ErrorBoundary>
      </main>

      {/* Modal giỏ hàng & thanh toán nhanh */}
      <CartModal isOpen={isCartOpen} onClose={() => setIsCartOpen(false)} />

      {/* Trợ lý AI nông trại nổi góc màn hình */}
      <FloatingChatbot />

      {/* Footer chân trang với chứng nhận & liên kết */}
      <CustomerFooter />
    </div>
  );
}
