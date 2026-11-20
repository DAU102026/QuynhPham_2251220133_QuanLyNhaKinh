import { Outlet } from "react-router-dom";
import CustomerNavbar from "./CustomerNavbar";
import CustomerFooter from "./CustomerFooter";
import FloatingChatbot from "../components/chatbot/FloatingChatbot";
import ErrorBoundary from "../components/common/ErrorBoundary";
import "./CustomerLayout.css";

export default function CustomerLayout() {
  return (
    <div className="customer-layout-root">
      {/* Thanh điều hướng hàng đầu */}
      <CustomerNavbar />

      {/* Vùng nội dung các trang khách hàng */}
      <main className="cust-layout-main">
        <ErrorBoundary title="Lỗi tải trang nội dung">
          <Outlet />
        </ErrorBoundary>
      </main>

      {/* Trợ lý AI nông trại nổi góc màn hình */}
      <FloatingChatbot />

      {/* Footer chân trang với chứng nhận & liên kết */}
      <CustomerFooter />
    </div>
  );
}
