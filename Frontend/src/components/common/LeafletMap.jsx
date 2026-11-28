import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

// Fix icon url bug trong Leaflet khi đóng gói qua Vite
import markerIcon2x from "leaflet/dist/images/marker-icon-2x.png";
import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
});

export default function LeafletMap({
  locations = [],
  center = [11.9404, 108.4583],
  zoom = 14,
  height = "380px",
  title = "Bản đồ Nông trại Nhà kính GreenHouse"
}) {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);

  useEffect(() => {
    if (!mapContainerRef.current) return;

    // Tránh khởi tạo đè map đã tồn tại
    if (mapInstanceRef.current) {
      mapInstanceRef.current.remove();
    }

    const map = L.map(mapContainerRef.current, {
      center: center,
      zoom: zoom,
      scrollWheelZoom: false, // Tránh cuộn trang bị kẹt vào zoom bản đồ
    });

    mapInstanceRef.current = map;

    // Thêm bản đồ nền OpenStreetMap miễn phí, tải nhanh
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
    }).addTo(map);

    // Điểm ghim nông trại mặc định nếu chưa có locations
    const points = locations.length > 0 ? locations : [
      {
        id: "default-gh",
        name: "Cơ sở Nông Trại Công Nghệ Cao GreenHouse",
        address: "Thôn Đa Quý, Xã Xuân Thọ, TP. Đà Lạt, Lâm Đồng",
        latitude: 11.9404,
        longitude: 108.4583,
        phone: "0988 123 456",
        description: "Hệ sinh thái nhà kính sản xuất rau củ quả chuẩn sạch VietGAP 100% tự động hóa.",
      }
    ];

    const bounds = [];

    points.forEach((loc) => {
      const lat = Number(loc.latitude) || 11.9404;
      const lng = Number(loc.longitude) || 108.4583;
      bounds.push([lat, lng]);

      // Custom icon xanh nông trại
      const customIcon = L.divIcon({
        className: "custom-leaflet-pin",
        html: `<div style="
          background: #15803d;
          color: white;
          width: 36px;
          height: 36px;
          border-radius: 50% 50% 50% 0;
          transform: rotate(-45deg);
          display: flex;
          align-items: center;
          justify-content: center;
          box-shadow: 0 4px 10px rgba(0,0,0,0.3);
          border: 2px solid white;
        ">
          <span style="transform: rotate(45deg); font-size: 16px;">🏡</span>
        </div>`,
        iconSize: [36, 36],
        iconAnchor: [18, 36],
        popupAnchor: [0, -32],
      });

      const marker = L.marker([lat, lng], { icon: customIcon }).addTo(map);

      const popupContent = `
        <div style="font-family: inherit; min-width: 220px; padding: 2px;">
          ${loc.image ? `<img src="${loc.image}" alt="${loc.name}" style="width: 100%; height: 95px; object-fit: cover; border-radius: 6px; margin-bottom: 6px;" />` : ''}
          <strong style="color: #166534; font-size: 14px; display: block; margin-bottom: 4px;">🏡 ${loc.name}</strong>
          <p style="margin: 0 0 6px 0; font-size: 12px; color: #475569; line-height: 1.4;">📍 ${loc.address || "TP. Đà Lạt, Lâm Đồng"}</p>
          ${loc.phone ? `<p style="margin: 0 0 6px 0; font-size: 12px; color: #0284c7;">📞 Hotline: <strong>${loc.phone}</strong></p>` : ''}
          <a href="https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}" target="_blank" rel="noopener noreferrer" style="
            display: inline-block;
            background: #16a34a;
            color: white;
            text-decoration: none;
            padding: 5px 12px;
            border-radius: 6px;
            font-size: 12px;
            font-weight: 600;
            margin-top: 4px;
          ">
            🗺️ Xem đường đi Google Maps ➔
          </a>
        </div>
      `;

      marker.bindPopup(popupContent);
    });

    if (bounds.length > 1) {
      map.fitBounds(bounds, { padding: [40, 40] });
    } else if (bounds.length === 1) {
      map.setView(bounds[0], zoom || 14);
    }

    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, [locations, center, zoom]);

  return (
    <div className="leaflet-map-wrapper" style={{ borderRadius: "12px", overflow: "hidden", border: "1px solid #cbd5e1", boxShadow: "0 2px 8px rgba(0,0,0,0.06)" }}>
      {title && (
        <div style={{ padding: "10px 16px", background: "#f8fafc", borderBottom: "1px solid #e2e8f0", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <strong style={{ fontSize: "13.5px", color: "#1e293b", display: "flex", alignItems: "center", gap: "6px" }}>
            <span>🗺️</span> {title}
          </strong>
          <span style={{ fontSize: "12px", color: "#64748b" }}>Đà Lạt, Lâm Đồng (Tọa độ GPS)</span>
        </div>
      )}
      <div ref={mapContainerRef} style={{ height: height, width: "100%" }} />
    </div>
  );
}
