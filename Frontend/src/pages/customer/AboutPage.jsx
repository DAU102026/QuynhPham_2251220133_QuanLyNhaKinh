import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import api from "../../api/client";
import LeafletMap from "../../components/common/LeafletMap";
import "./AboutPage.css";

export default function AboutPage() {
  const [greenhouses, setGreenhouses] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchInfo = async () => {
      try {
        const res = await api.get("/public/greenhouses/info");
        if (res.data?.success) {
          setGreenhouses(res.data.data);
        }
      } catch (err) {
        console.error("Failed to load greenhouses info", err);
      } finally {
        setLoading(false);
      }
    };
    fetchInfo();
  }, []);

  return (
    <div className="cust-about-page">
      {/* ── 1. ABOUT HERO ── */}
      <section className="about-hero-section">
        <div className="about-hero-inner">
          <span className="about-hero-eyebrow">🌱 HÀNH TRÌNH KIẾN TẠO NÔNG NGHIỆP XANH</span>
          <h1 className="about-hero-title">
            Mô Hình Nhà Kính Thông Minh
            <br />
            Chuẩn Công Nghệ Cao Smart GreenHouse
          </h1>
          <p className="about-hero-desc">
            Kết hợp tinh hoa thổ nhưỡng cao nguyên Đà Lạt với công nghệ vi khí hậu IoT Israel,
            chúng tôi mang đến nguồn nông sản tươi sạch, an lành tuyệt đối cho hàng triệu bữa ăn gia đình Việt.
          </p>
        </div>
      </section>

      {/* ── 2. STORY & MISSION ── */}
      <section className="about-story-section">
        <div className="about-container">
          <div className="about-story-grid">
            <div className="about-story-text">
              <span className="cust-eyebrow">CÂU CHUYỆN KHỞI NGUỒN</span>
              <h2>Từ Khát Vọng Bữa Ăn Xanh Sạch 100% Không Dư Lượng</h2>
              <p>
                Dự án GreenHouse được thành lập với mục tiêu giải quyết triệt để vấn đề lo ngại về hóa chất,
                thuốc bảo vệ thực vật và tính thiếu minh bạch trong chuỗi cung ứng thực phẩm tươi sống.
              </p>
              <p>
                Bằng việc đầu tư hệ thống nhà kính khép kín, tự động hóa toàn bộ quá trình cấp nước, vi chất
                dinh dưỡng và theo dõi sinh trưởng từng luống rau qua mã vạch số hóa, chúng tôi tự hào mang đến
                chất lượng đạt chuẩn VietGAP & tiêu chuẩn an toàn sinh học hàng đầu.
              </p>
              <div className="about-highlights-list">
                <div className="about-hl-item">
                  <span className="hl-icon">🌿</span>
                  <div>
                    <strong>100% Không Thuốc Hóa Học</strong>
                    <p>Ứng dụng thiên địch và chế phẩm vi sinh hữu cơ phòng trừ sâu bệnh tự nhiên.</p>
                  </div>
                </div>
                <div className="about-hl-item">
                  <span className="hl-icon">💧</span>
                  <div>
                    <strong>Tưới Nhỏ Giọt Chính Xác</strong>
                    <p>Tiết kiệm 65% nước tưới và bảo toàn tối đa vi khoáng chất trong đất.</p>
                  </div>
                </div>
                <div className="about-hl-item">
                  <span className="hl-icon">🔗</span>
                  <div>
                    <strong>Minh Bạch Nguồn Gốc Số</strong>
                    <p>Mỗi túi rau đều có chứng thư số truy vết thời gian gieo hạt và thu hoạch.</p>
                  </div>
                </div>
              </div>
            </div>

            <div className="about-story-visual">
              <img
                src="https://images.unsplash.com/photo-1585320806297-9794b3e4eeae?auto=format&fit=crop&w=900&q=80"
                alt="Nhà kính công nghệ cao Đà Lạt"
                className="about-story-img"
              />
              <div className="about-story-badge">
                <strong>50.000 m²</strong>
                <span>Diện tích canh tác nhà màng đạt chuẩn</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── 3. TECH SPECS ── */}
      <section className="about-tech-section">
        <div className="about-container">
          <div className="cust-section-header" style={{ justifyContent: "center", textAlign: "center" }}>
            <div>
              <span className="cust-eyebrow">HẠ TẦNG KỸ THUẬT</span>
              <h2 className="cust-section-title">Hệ Sinh Thái Công Nghệ 4.0 Trong Nhà Kính</h2>
            </div>
          </div>

          <div className="about-tech-grid">
            <div className="about-tech-card">
              <div className="tech-card-icon">🏛️</div>
              <h3>Khung Màng Polyethylene Israel</h3>
              <p>
                Khả năng truyền dẫn quang phổ chọn lọc, ngăn cản 99% tia UV có hại và chống côn trùng xâm nhập hoàn toàn.
              </p>
              <span className="tech-spec-tag">Độ bền &gt; 10 năm</span>
            </div>

            <div className="about-tech-card">
              <div className="tech-card-icon">📡</div>
              <h3>Mạng Lưới Cảm Biến IoT Đa Điểm</h3>
              <p>
                Đo lường thời gian thực nhiệt độ, độ ẩm không khí, độ ẩm rễ cây và cường độ quang hợp mỗi 30 giây.
              </p>
              <span className="tech-spec-tag">Độ chuẩn xác 99.8%</span>
            </div>

            <div className="about-tech-card">
              <div className="tech-card-icon">🤖</div>
              <h3>Bác Sĩ Cây Trồng AI (Computer Vision)</h3>
              <p>
                Nhận diện sớm các dấu hiệu thiếu chất, nấm lá hoặc rầy mềm qua ảnh chụp độ phân giải cao để can thiệp kịp thời.
              </p>
              <span className="tech-spec-tag">Hệ Thống Thị Giác AI</span>
            </div>

            <div className="about-tech-card">
              <div className="tech-card-icon">🔐</div>
              <h3>Hệ Thống Phả Hệ Nguồn Gốc QR</h3>
              <p>
                Khách hàng quét mã là thấy ngay lịch sử lô hạt giống, tên kỹ thuật viên chăm sóc và kết quả kiểm nghiệm tồn dư.
              </p>
              <span className="tech-spec-tag">Mã băm SHA-256</span>
            </div>
          </div>
        </div>
      </section>

      {/* ── 4. GREENHOUSE FACILITIES LIST ── */}
      <section className="about-facilities-section">
        <div className="about-container">
          <div className="cust-section-header">
            <div>
              <span className="cust-eyebrow">CÁC PHÂN KHU CANH TÁC</span>
              <h2 className="cust-section-title">Hệ Thống Nhà Kính Trực Thuộc</h2>
            </div>
            <Link to="/shop" className="cust-view-all-link">
              Xem nông sản của các nhà kính ➔
            </Link>
          </div>

          <div className="about-facilities-grid">
            {greenhouses.length > 0 ? (
              greenhouses.map((gh) => (
                <div key={gh._id} className="about-facility-card">
                  <div className="facility-img-wrap">
                    {gh.image ? (
                      <img src={gh.image} alt={gh.name} />
                    ) : (
                      <div className="facility-img-placeholder">🏡</div>
                    )}
                    <span className="facility-status-badge">🟢 Đang hoạt động</span>
                  </div>
                  <div className="facility-body">
                    <h3>{gh.name}</h3>
                    <p className="facility-addr">📍 {gh.address || "Xuân Thọ, TP. Đà Lạt"}</p>
                    <p className="facility-desc">{gh.description || "Chuyên canh rau ăn lá thủy canh và dâu tây nhà kính."}</p>
                    <div className="facility-meta">
                      <span>📐 Diện tích: <strong>{gh.area ? `${gh.area} m²` : "1.200 m²"}</strong></span>
                      {gh.phone && <span>📞 Hotline: <strong>{gh.phone}</strong></span>}
                    </div>
                  </div>
                </div>
              ))
            ) : (
              <div className="about-loading-notice">
                <p>Đang tải danh sách phân khu nhà kính...</p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ── 5. INTERACTIVE MAP SECTION AT THE BOTTOM (BẢN ĐỒ VỊ TRÍ NHÀ KÍNH Ở DƯỚI CÙNG) ── */}
      <section id="map" className="about-map-section">
        <div className="about-container">
          <div className="about-map-header">
            <div>
              <span className="cust-eyebrow">ĐỊA CHỈ & HƯỚNG DẪN THAM QUAN</span>
              <h2 className="cust-section-title">Bản Đồ Định Vị Nhà Kính GreenHouse</h2>
              <p style={{ color: "#64748b", margin: "6px 0 0 0", fontSize: "14px" }}>
                Bản đồ tương tác OpenStreetMap hiển thị chính xác tọa độ các nhà kính thực địa tại Đà Lạt.
                Bạn có thể bấm vào từng điểm ghim để xem thông tin và chỉ đường Google Maps.
              </p>
            </div>
            <div className="about-map-quick-actions">
              <a
                href="https://www.google.com/maps/dir/?api=1&destination=11.9404,108.4583"
                target="_blank"
                rel="noopener noreferrer"
                className="about-btn-gmaps"
              >
                🗺️ Mở Chỉ Đường Google Maps ➔
              </a>
            </div>
          </div>

          <div className="about-map-embed-box">
            <LeafletMap
              locations={greenhouses}
              height="460px"
              title="Vị trí thực địa các cơ sở Nhà Kính GreenHouse tại Lâm Đồng"
            />
          </div>

          <div className="about-visit-notice-bar">
            <div className="visit-notice-item">
              <span>🕒</span>
              <div>
                <strong>Thời gian đón khách tham quan:</strong>
                <p>07:30 - 17:30 tất cả các ngày trong tuần (Miễn phí vé vào cổng)</p>
              </div>
            </div>
            <div className="visit-notice-item">
              <span>📍</span>
              <div>
                <strong>Địa chỉ trụ sở chính:</strong>
                <p>Thôn Đa Quý, Xã Xuân Thọ, Thành phố Đà Lạt, Tỉnh Lâm Đồng</p>
              </div>
            </div>
            <div className="visit-notice-item">
              <span>📞</span>
              <div>
                <strong>Hotline đặt lịch đoàn:</strong>
                <p>0988 123 456 (Hỗ trợ Kỹ thuật viên hướng dẫn)</p>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
