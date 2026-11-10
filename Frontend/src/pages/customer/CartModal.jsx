import { useState } from "react";
import { Link } from "react-router-dom";
import api from "../../api/client";
import { useCart } from "../../context/CartContext";
import { useAuth } from "../../context/AuthContext";
import LoadingButton from "../../components/common/LoadingButton";
import "./CartModal.css";

export default function CartModal({ isOpen, onClose }) {
  const { cartItems, updateQuantity, removeFromCart, clearCart, cartTotal } = useCart();
  const { user } = useAuth();

  const [step, setStep] = useState("cart"); // 'cart' | 'checkout' | 'success'
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [createdOrder, setCreatedOrder] = useState(null);

  // Form Checkout
  const [customerForm, setCustomerForm] = useState({
    customerName: user?.name || "",
    customerPhone: user?.phone || "",
    customerEmail: user?.email || "",
    shippingAddress: user?.address || "",
    note: "",
    paymentMethod: "cod",
  });

  if (!isOpen) return null;

  const handleInputChange = (e) => {
    setCustomerForm({ ...customerForm, [e.target.name]: e.target.value });
  };

  const handleCheckoutSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage("");

    if (!customerForm.customerName.trim() || !customerForm.customerPhone.trim() || !customerForm.shippingAddress.trim()) {
      setErrorMessage("Vui lòng điền đầy đủ Họ tên, Số điện thoại và Địa chỉ nhận hàng.");
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        customerName: customerForm.customerName.trim(),
        customerPhone: customerForm.customerPhone.trim(),
        customerEmail: customerForm.customerEmail.trim(),
        shippingAddress: customerForm.shippingAddress.trim(),
        note: customerForm.note.trim(),
        paymentMethod: customerForm.paymentMethod,
        items: cartItems.map((item) => ({
          productId: item._id,
          name: item.name,
          image: item.image,
          batchCode: item.batchCode,
          price: item.price,
          quantity: item.quantity,
          unit: item.unit,
        })),
      };

      const res = await api.post("/public/orders", payload);
      if (res.data?.success) {
        setCreatedOrder(res.data.data);
        clearCart();
        setStep("success");
      }
    } catch (err) {
      console.error("Order error", err);
      setErrorMessage(err?.response?.data?.message || err.message || "Đặt hàng thất bại. Vui lòng thử lại.");
    } finally {
      setSubmitting(false);
    }
  };

  const formatPrice = (val) => new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(val);

  return (
    <div className="cart-modal-overlay" onClick={onClose}>
      <div className="cart-modal-container" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="cart-modal-header">
          <div className="cart-header-title">
            <span>🛒</span>
            <h3>
              {step === "cart" && "Giỏ Hàng Nông Sản Sạch"}
              {step === "checkout" && "Xác Nhận & Đặt Hàng"}
              {step === "success" && "Đặt Hàng Thành Công!"}
            </h3>
          </div>
          <button type="button" className="cart-close-btn" onClick={onClose}>
            ✕
          </button>
        </div>

        {/* Body */}
        <div className="cart-modal-body">
          {errorMessage && (
            <div className="cart-error-banner">
              <span>⚠️</span> {errorMessage}
            </div>
          )}

          {/* STEP 1: CART LIST */}
          {step === "cart" && (
            <>
              {cartItems.length === 0 ? (
                <div className="cart-empty-state">
                  <span className="cart-empty-icon">🥬</span>
                  <h4>Giỏ hàng của bạn đang trống</h4>
                  <p>Hãy khám phá các loại rau củ quả tươi sạch thu hoạch trong ngày từ nhà kính của chúng tôi.</p>
                  <button
                    type="button"
                    className="cart-btn-primary"
                    onClick={onClose}
                  >
                    Tiếp tục mua sắm
                  </button>
                </div>
              ) : (
                <div className="cart-items-list">
                  {cartItems.map((item) => (
                    <div key={item._id} className="cart-item-row">
                      <div className="cart-item-img-box">
                        {item.image ? (
                          <img src={item.image} alt={item.name} className="cart-item-img" />
                        ) : (
                          <div className="cart-item-img-placeholder">🌱</div>
                        )}
                      </div>
                      <div className="cart-item-info">
                        <h4 className="cart-item-name">{item.name}</h4>
                        <span className="cart-item-unit-price">
                          {formatPrice(item.price)} / {item.unit}
                        </span>
                        {item.batchCode && (
                          <span className="cart-item-batch">Mã lô: {item.batchCode}</span>
                        )}
                      </div>
                      <div className="cart-item-stepper">
                        <button
                          type="button"
                          className="cart-step-btn"
                          onClick={() => updateQuantity(item._id, item.quantity - 1)}
                        >
                          -
                        </button>
                        <span className="cart-step-qty">{item.quantity}</span>
                        <button
                          type="button"
                          className="cart-step-btn"
                          onClick={() => updateQuantity(item._id, item.quantity + 1)}
                        >
                          +
                        </button>
                      </div>
                      <div className="cart-item-subtotal">
                        <strong>{formatPrice(item.price * item.quantity)}</strong>
                      </div>
                      <button
                        type="button"
                        className="cart-item-del-btn"
                        onClick={() => removeFromCart(item._id)}
                        title="Xóa món này"
                      >
                        🗑️
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {/* STEP 2: CHECKOUT FORM */}
          {step === "checkout" && (
            <form id="checkout-form" onSubmit={handleCheckoutSubmit} className="cart-checkout-form">
              <div className="cart-form-grid">
                <div className="cart-form-group">
                  <label>Họ và Tên người nhận *</label>
                  <input
                    type="text"
                    name="customerName"
                    value={customerForm.customerName}
                    onChange={handleInputChange}
                    placeholder="Nguyễn Văn A"
                    required
                  />
                </div>
                <div className="cart-form-group">
                  <label>Số điện thoại liên hệ *</label>
                  <input
                    type="tel"
                    name="customerPhone"
                    value={customerForm.customerPhone}
                    onChange={handleInputChange}
                    placeholder="0988 123 456"
                    required
                  />
                </div>
              </div>

              <div className="cart-form-group">
                <label>Email (tùy chọn nhận hóa đơn & mã truy xuất)</label>
                <input
                  type="email"
                  name="customerEmail"
                  value={customerForm.customerEmail}
                  onChange={handleInputChange}
                  placeholder="email@example.com"
                />
              </div>

              <div className="cart-form-group">
                <label>Địa chỉ nhận rau sạch *</label>
                <input
                  type="text"
                  name="shippingAddress"
                  value={customerForm.shippingAddress}
                  onChange={handleInputChange}
                  placeholder="Số nhà, tên đường, phường/xã, quận/huyện..."
                  required
                />
              </div>

              <div className="cart-form-group">
                <label>Hình thức thanh toán</label>
                <div className="cart-payment-options">
                  <label className={`cart-payment-choice ${customerForm.paymentMethod === "cod" ? "selected" : ""}`}>
                    <input
                      type="radio"
                      name="paymentMethod"
                      value="cod"
                      checked={customerForm.paymentMethod === "cod"}
                      onChange={handleInputChange}
                    />
                    <span>💵 Thanh toán khi nhận rau (COD)</span>
                  </label>
                  <label className={`cart-payment-choice ${customerForm.paymentMethod === "banking" ? "selected" : ""}`}>
                    <input
                      type="radio"
                      name="paymentMethod"
                      value="banking"
                      checked={customerForm.paymentMethod === "banking"}
                      onChange={handleInputChange}
                    />
                    <span>🏦 Chuyển khoản ngân hàng (Vietcombank/MB)</span>
                  </label>
                </div>
              </div>

              <div className="cart-form-group">
                <label>Ghi chú đơn hàng (Thời gian giao, lưu ý...)</label>
                <textarea
                  name="note"
                  rows="2"
                  value={customerForm.note}
                  onChange={handleInputChange}
                  placeholder="VD: Giao buổi sáng, gọi trước khi đến..."
                />
              </div>
            </form>
          )}

          {/* STEP 3: SUCCESS CONFIRMATION */}
          {step === "success" && (
            <div className="cart-success-view">
              <div className="cart-success-icon">🎉</div>
              <h3>Cảm ơn bạn đã đặt nông sản sạch!</h3>
              <p>Đơn hàng của bạn đã được ghi nhận vào hệ thống nhà kính.</p>
              {createdOrder && (
                <div className="cart-order-badge-card">
                  <div className="order-code-row">
                    <span>Mã Đơn Hàng:</span>
                    <strong>{createdOrder.orderCode}</strong>
                  </div>
                  <div className="order-code-row">
                    <span>Tổng tiền thanh toán:</span>
                    <strong style={{ color: "#16a34a" }}>{formatPrice(createdOrder.totalAmount)}</strong>
                  </div>
                  <div className="order-code-row">
                    <span>Người nhận:</span>
                    <span>{createdOrder.customerName} ({createdOrder.customerPhone})</span>
                  </div>
                  <div className="order-code-row">
                    <span>Giao đến:</span>
                    <span>{createdOrder.shippingAddress}</span>
                  </div>
                </div>
              )}
              <p style={{ fontSize: "13px", color: "#64748b", margin: "16px 0" }}>
                Kỹ thuật viên sẽ thu hoạch rau tươi từ luống và nhân viên giao hàng sẽ liên hệ với bạn trong thời gian sớm nhất.
              </p>
              <div className="cart-success-actions">
                <button
                  type="button"
                  className="cart-btn-primary"
                  onClick={() => {
                    setStep("cart");
                    onClose();
                  }}
                >
                  Hoàn tất & Về Cửa hàng
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        {step !== "success" && cartItems.length > 0 && (
          <div className="cart-modal-footer">
            <div className="cart-total-box">
              <span>Tổng thanh toán:</span>
              <strong className="cart-total-amount">{formatPrice(cartTotal)}</strong>
            </div>

            <div className="cart-footer-actions">
              {step === "cart" ? (
                <>
                  <button type="button" className="cart-btn-secondary" onClick={clearCart}>
                    Xóa tất cả
                  </button>
                  <button
                    type="button"
                    className="cart-btn-primary"
                    onClick={() => setStep("checkout")}
                  >
                    Tiến hành Đặt Hàng ➔
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="cart-btn-secondary"
                    onClick={() => setStep("cart")}
                    disabled={submitting}
                  >
                    ← Quay lại giỏ hàng
                  </button>
                  <LoadingButton
                    type="submit"
                    form="checkout-form"
                    variant="primary"
                    loading={submitting}
                    loadingText="Đang xử lý đơn..."
                    icon="🌿"
                  >
                    Xác Nhận Mua Hàng
                  </LoadingButton>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
