import { useState, useEffect } from "react";
import api from "../../api/client";
import LeafletMap from "../../components/common/LeafletMap";
import "./ContactPage.css";

export default function ContactPage() {
  const [formData, setFormData] = useState({
    name: "",
    phone: "",
    email: "",
    subject: "Tham quan nhà kính",
    message: "",
  });
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [greenhouses, setGreenhouses] = useState([]);

  useEffect(() => {
    const fetchGreenhouses = async () => {
      try {
        const res = await api.get("/public/greenhouses/info");
        if (res.data?.success) {
          setGreenhouses(res.data.data);
        }
      } catch (err) {
        console.error("Failed to load map points", err);
      }
    };
    fetchGreenhouses();
  }, []);

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    setSubmitting(true);
    setTimeout(() => {
      setSubmitting(false);
      setSubmitted(true);
      setFormData({
        name: "",
        phone: "",
        email: "",
        subject: "Tham quan nhà kính",
        message: "",
      });
    }, 1000);
  };

  return (
    <div className="cust-contact-page">
      {/* ── 1. CONTACT HERO ── */}
      <section className="contact-hero-banner">
        <div className="contact-hero-container">
          <span className="cust-eyebrow" style={{ color: "#a7f3d0" }}>
            KẾT NỐI VỚI NÔNG TRẠI
          </span>
          <h1>Liên Hệ Hợp Tác & Tham Quan Trải Nghiệm</h1>
          <p>
            Bạn quan tâm đến nguồn cung nông sản sạch số lượng lớn, phân phối đại lý
            hoặc muốn trải nghiệm một ngày làm kỹ sư nông nghiệp tại Đà Lạt? Hãy liên hệ ngay với chúng tôi!
          </p>
        </div>
      </section>

      <div className="contact-main-container">
        {/* ── 2. INFO CARDS & FORM ── */}
        <div className="contact-grid">
          {/* Left: Contact Info */}
          <div className="contact-info-col">
            <h2>Thông Tin Trực Tiếp</h2>
            <p className="contact-sub">
              Đội ngũ kỹ thuật viên và chăm sóc khách hàng luôn sẵn sàng tiếp đón và giải đáp mọi thắc mắc.
            </p>

            <div className="contact-cards-stack">
              <div className="contact-card-item">
                <span className="contact-item-icon">📍</span>
                <div>
                  <strong>Địa chỉ nông trại chính:</strong>
                  <p>Thôn Đa Quý, Xã Xuân Thọ, Thành phố Đà Lạt, Tỉnh Lâm Đồng</p>
                </div>
              </div>

              <div className="contact-card-item">
                <span className="contact-item-icon">📞</span>
                <div>
                  <strong>Hotline đặt hàng & Tham quan:</strong>
                  <p>
                    <a href="tel:0988123456">0988 123 456</a> (Hỗ trợ Zalo 24/7)
                  </p>
                </div>
              </div>

              <div className="contact-card-item">
                <span className="contact-item-icon">✉️</span>
                <div>
                  <strong>Hộp thư điện tử:</strong>
                  <p>
                    <a href="mailto:contact@greenhousefarm.vn">contact@greenhousefarm.vn</a>
                  </p>
                </div>
              </div>

              <div className="contact-card-item">
                <span className="contact-item-icon">⏰</span>
                <div>
                  <strong>Thời gian tiếp đón khách:</strong>
                  <p>Thứ Hai - Chủ Nhật: 07:30 - 17:30</p>
                </div>
              </div>
            </div>

            <div className="contact-coop-box">
              <h4>🤝 Hợp tác đại lý & B2B</h4>
              <p>
                Chúng tôi cung ứng rau sạch chuẩn VietGAP cho các chuỗi siêu thị, trường học,
                khách sạn và nhà hàng cao cấp với hợp đồng bình ổn giá quanh năm.
              </p>
            </div>
          </div>

          {/* Right: Message Form */}
          <div className="contact-form-col">
            <div className="contact-form-card">
              <h3>Gửi Lời Nhắn Đến Nông Trại</h3>
              <p>Điền thông tin vào mẫu dưới đây, chúng tôi sẽ phản hồi trong vòng 2 giờ làm việc.</p>

              {submitted ? (
                <div className="contact-success-box">
                  <span className="success-icon">🎉</span>
                  <h4>Cảm ơn bạn đã liên hệ!</h4>
                  <p>
                    Lời nhắn của bạn đã được chuyển tới bộ phận điều hành nhà kính.
                    Chúng tôi sẽ sớm gọi lại qua số điện thoại bạn cung cấp.
                  </p>
                  <button
                    type="button"
                    className="btn-new-msg"
                    onClick={() => setSubmitted(false)}
                  >
                    Gửi tin nhắn khác
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="contact-form-inner">
                  <div className="form-row">
                    <div className="form-group">
                      <label>Họ và tên của bạn *</label>
                      <input
                        type="text"
                        name="name"
                        value={formData.name}
                        onChange={handleChange}
                        placeholder="Nguyễn Văn A"
                        required
                      />
                    </div>
                    <div className="form-group">
                      <label>Số điện thoại *</label>
                      <input
                        type="tel"
                        name="phone"
                        value={formData.phone}
                        onChange={handleChange}
                        placeholder="0988 123 456"
                        required
                      />
                    </div>
                  </div>

                  <div className="form-group">
                    <label>Địa chỉ Email</label>
                    <input
                      type="email"
                      name="email"
                      value={formData.email}
                      onChange={handleChange}
                      placeholder="email@example.com"
                    />
                  </div>

                  <div className="form-group">
                    <label>Chủ đề liên hệ</label>
                    <select
                      name="subject"
                      value={formData.subject}
                      onChange={handleChange}
                    >
                      <option value="Tham quan nhà kính">Đăng ký tham quan nhà kính</option>
                      <option value="Mua nông sản số lượng lớn">Đặt mua sỉ / Hợp tác đại lý</option>
                      <option value="Tư vấn kỹ thuật">Hỏi đáp kỹ thuật nhà kính thông minh</option>
                      <option value="Khác">Nội dung khác</option>
                    </select>
                  </div>

                  <div className="form-group">
                    <label>Nội dung chi tiết *</label>
                    <textarea
                      name="message"
                      rows="4"
                      value={formData.message}
                      onChange={handleChange}
                      placeholder="Mô tả nhu cầu hoặc thời gian bạn dự kiến đến thăm nông trại..."
                      required
                    />
                  </div>

                  <button
                    type="submit"
                    className="btn-submit-contact"
                    disabled={submitting}
                  >
                    {submitting ? "Đang gửi đi..." : "✉️ Gửi Tin Nhắn Ngay"}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>

        {/* ── 3. INTERACTIVE MAP AT THE BOTTOM (BẢN ĐỒ Ở DƯỚI) ── */}
        <section className="contact-map-section">
          <div className="contact-map-header">
            <div>
              <span className="cust-eyebrow">CHỈ ĐƯỜNG ĐẾN NÔNG TRẠI</span>
              <h2>Bản Đồ Nhà Kính Thông Minh</h2>
              <p>Xem vị trí chính xác trên bản đồ OpenStreetMap và chỉ đường trực tiếp tới cổng nông trại.</p>
            </div>
            <a
              href="https://www.google.com/maps/dir/?api=1&destination=11.9404,108.4583"
              target="_blank"
              rel="noopener noreferrer"
              className="btn-directions-link"
            >
              🗺️ Chỉ đường Google Maps ➔
            </a>
          </div>

          <div className="contact-map-wrapper">
            <LeafletMap
              locations={greenhouses}
              height="440px"
              title="Vị trí Nhà Kính Thông Minh GreenHouse - Đà Lạt"
            />
          </div>
        </section>
      </div>
    </div>
  );
}
