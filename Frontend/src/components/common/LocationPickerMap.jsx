import { useEffect, useRef, useState, useCallback } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

// Fix icon url Leaflet trong Vite
import markerIcon2x from "leaflet/dist/images/marker-icon-2x.png";
import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
});

export default function LocationPickerMap({
  latitude = 11.9404,
  longitude = 108.4583,
  address = "",
  onChangeLocation,
  height = "280px",
}) {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markerRef = useRef(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [searching, setSearching] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);

  // Khởi tạo và cập nhật Marker trên bản đồ
  const currentLat = Number(latitude) || 11.9404;
  const currentLng = Number(longitude) || 108.4583;

  const updateMarkerPosition = useCallback(
    (lat, lng, shouldCenter = true) => {
      if (!mapInstanceRef.current) return;
      const map = mapInstanceRef.current;

      const roundedLat = Math.round(lat * 1000000) / 1000000;
      const roundedLng = Math.round(lng * 1000000) / 1000000;

      if (markerRef.current) {
        markerRef.current.setLatLng([roundedLat, roundedLng]);
      } else {
        const customPin = L.divIcon({
          className: "custom-picker-pin",
          html: `<div style="
            background: #059669;
            color: white;
            width: 34px;
            height: 34px;
            border-radius: 50% 50% 50% 0;
            transform: rotate(-45deg);
            display: flex;
            align-items: center;
            justify-content: center;
            box-shadow: 0 4px 10px rgba(0,0,0,0.35);
            border: 2px solid white;
            cursor: grab;
          ">
            <span style="transform: rotate(45deg); font-size: 15px;">📍</span>
          </div>`,
          iconSize: [34, 34],
          iconAnchor: [17, 34],
        });

        const newMarker = L.marker([roundedLat, roundedLng], {
          icon: customPin,
          draggable: true,
        }).addTo(map);

        newMarker.on("dragend", (e) => {
          const pos = e.target.getLatLng();
          const pLat = Math.round(pos.lat * 1000000) / 1000000;
          const pLng = Math.round(pos.lng * 1000000) / 1000000;
          if (onChangeLocation) {
            onChangeLocation({ latitude: pLat, longitude: pLng });
          }
        });

        markerRef.current = newMarker;
      }

      if (shouldCenter) {
        map.setView([roundedLat, roundedLng], Math.max(map.getZoom(), 15));
      }
    },
    [onChangeLocation]
  );

  // Khởi tạo Leaflet Map
  useEffect(() => {
    if (!mapContainerRef.current) return;

    if (mapInstanceRef.current) {
      mapInstanceRef.current.remove();
    }

    const map = L.map(mapContainerRef.current, {
      center: [currentLat, currentLng],
      zoom: 15,
      scrollWheelZoom: true,
    });

    mapInstanceRef.current = map;

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map);

    // Click bản đồ để chọn tọa độ
    map.on("click", (e) => {
      const lat = Math.round(e.latlng.lat * 1000000) / 1000000;
      const lng = Math.round(e.latlng.lng * 1000000) / 1000000;
      updateMarkerPosition(lat, lng, false);
      if (onChangeLocation) {
        onChangeLocation({ latitude: lat, longitude: lng });
      }
    });

    updateMarkerPosition(currentLat, currentLng, true);

    // Kích hoạt lại kích thước bản đồ khi hiển thị trong Modal
    const timer = setTimeout(() => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.invalidateSize();
      }
    }, 250);

    return () => {
      clearTimeout(timer);
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
        markerRef.current = null;
      }
    };
  }, []);

  // Cập nhật vị trí khi prop thay đổi từ bên ngoài (chọn địa điểm hoặc edit)
  useEffect(() => {
    if (markerRef.current && mapInstanceRef.current) {
      const cur = markerRef.current.getLatLng();
      if (
        Math.abs(cur.lat - currentLat) > 0.00001 ||
        Math.abs(cur.lng - currentLng) > 0.00001
      ) {
        updateMarkerPosition(currentLat, currentLng, true);
      }
    }
  }, [currentLat, currentLng, updateMarkerPosition]);

  // Tìm kiếm địa điểm với OpenStreetMap Nominatim
  const handleSearchLocations = async (text) => {
    setSearchQuery(text);
    if (!text || text.trim().length < 2) {
      setSuggestions([]);
      setShowDropdown(false);
      return;
    }

    setSearching(true);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(
          text.trim()
        )}&countrycodes=vn&limit=5`
      );
      if (res.ok) {
        const data = await res.json();
        setSuggestions(data || []);
        setShowDropdown(true);
      }
    } catch {
      // Fallback an toàn khi offline hoặc mạng gián đoạn
      setSuggestions([]);
    } finally {
      setSearching(false);
    }
  };

  const handleSelectSuggestion = (item) => {
    const lat = parseFloat(item.lat);
    const lon = parseFloat(item.lon);
    if (!isNaN(lat) && !isNaN(lon)) {
      updateMarkerPosition(lat, lon, true);
      if (onChangeLocation) {
        onChangeLocation({
          latitude: Math.round(lat * 1000000) / 1000000,
          longitude: Math.round(lon * 1000000) / 1000000,
          address: item.display_name || address,
        });
      }
    }
    setSearchQuery(item.display_name?.split(",")[0] || "");
    setShowDropdown(false);
  };

  return (
    <div className="location-picker-wrap" style={{ marginTop: "4px" }}>
      {/* Ô tìm kiếm địa điểm */}
      <div style={{ position: "relative", marginBottom: "8px" }}>
        <div style={{ display: "flex", alignItems: "center", position: "relative" }}>
          <input
            type="text"
            className="gh-form-input"
            value={searchQuery}
            onChange={(e) => handleSearchLocations(e.target.value)}
            onFocus={() => {
              if (suggestions.length > 0) setShowDropdown(true);
            }}
            placeholder="🔍 Tìm kiếm địa điểm, xã/phường, quận/huyện, tỉnh/thành..."
            style={{ paddingRight: "36px" }}
          />
          {searching && (
            <span
              style={{
                position: "absolute",
                right: "12px",
                fontSize: "13px",
                color: "#64748b",
              }}
            >
              ⏳
            </span>
          )}
        </div>

        {/* Danh sách gợi ý địa điểm */}
        {showDropdown && suggestions.length > 0 && (
          <div
            style={{
              position: "absolute",
              top: "100%",
              left: 0,
              right: 0,
              background: "#ffffff",
              border: "1px solid #cbd5e1",
              borderRadius: "8px",
              boxShadow: "0 10px 25px rgba(0,0,0,0.15)",
              zIndex: 2000,
              maxHeight: "180px",
              overflowY: "auto",
              marginTop: "4px",
            }}
          >
            {suggestions.map((item, idx) => (
              <div
                key={idx}
                onClick={() => handleSelectSuggestion(item)}
                style={{
                  padding: "8px 12px",
                  fontSize: "12.5px",
                  color: "#1e293b",
                  borderBottom: idx < suggestions.length - 1 ? "1px solid #f1f5f9" : "none",
                  cursor: "pointer",
                  transition: "background 0.15s ease",
                }}
                onMouseEnter={(e) => (e.currentTarget.style.background = "#f0fdf4")}
                onMouseLeave={(e) => (e.currentTarget.style.background = "#ffffff")}
              >
                📍 <strong>{item.display_name?.split(",")[0]}</strong>
                <span style={{ fontSize: "11px", color: "#64748b", display: "block" }}>
                  {item.display_name}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bản đồ Leaflet tương tác */}
      <div
        style={{
          borderRadius: "10px",
          overflow: "hidden",
          border: "1px solid #cbd5e1",
          boxShadow: "0 1px 4px rgba(0,0,0,0.06)",
          position: "relative",
        }}
      >
        <div ref={mapContainerRef} style={{ height: height, width: "100%" }} />

        {/* Thanh hướng dẫn ghim tọa độ */}
        <div
          style={{
            position: "absolute",
            bottom: 0,
            left: 0,
            right: 0,
            background: "rgba(255, 255, 255, 0.92)",
            backdropFilter: "blur(4px)",
            padding: "5px 10px",
            fontSize: "11.5px",
            color: "#334155",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            borderTop: "1px solid rgba(0,0,0,0.08)",
            zIndex: 1000,
          }}
        >
          <span>
            👉 <em>Nhấp chuột hoặc kéo ghim để chọn vị trí nhà kính</em>
          </span>
          <span style={{ fontWeight: 600, color: "#065f46" }}>
            Vĩ độ: {currentLat.toFixed(5)} • Kinh độ: {currentLng.toFixed(5)}
          </span>
        </div>
      </div>
    </div>
  );
}

