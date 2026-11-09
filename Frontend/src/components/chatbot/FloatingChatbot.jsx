import React, { useState, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { Html5Qrcode } from "html5-qrcode";
import api from "../../api/client";
import { useAuth } from "../../context/AuthContext";
import CameraCaptureModal from "../common/CameraCaptureModal";
import QrScannerModal from "../common/QrScannerModal";
import "./FloatingChatbot.css";

// Formatter Markdown đơn giản & an toàn cho tin nhắn AI
function FormattedContent({ content }) {
  if (!content) return null;

  const lines = content.split("\n");
  const elements = [];
  let currentList = [];

  const flushList = () => {
    if (currentList.length > 0) {
      elements.push(
        <ul key={`ul-${elements.length}`} className="chat-msg-list">
          {currentList.map((item, idx) => (
            <li key={idx} dangerouslySetInnerHTML={{ __html: renderInline(item) }} />
          ))}
        </ul>
      );
      currentList = [];
    }
  };

  const renderInline = (text) => {
    return text
      .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")
      .replace(/\*(.*?)\*/g, "<em>$1</em>")
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" class="chat-link" target="_blank" rel="noopener noreferrer">$1</a>');
  };

  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      currentList.push(trimmed.substring(2));
    } else if (/^\d+\.\s/.test(trimmed)) {
      currentList.push(trimmed.replace(/^\d+\.\s/, ""));
    } else {
      flushList();
      if (trimmed.startsWith("### ")) {
        elements.push(<h4 key={`h-${index}`} className="chat-h4">{trimmed.replace("### ", "")}</h4>);
      } else if (trimmed.startsWith("## ")) {
        elements.push(<h3 key={`h-${index}`} className="chat-h3">{trimmed.replace("## ", "")}</h3>);
      } else if (trimmed.length > 0) {
        elements.push(
          <p
            key={`p-${index}`}
            className="chat-p"
            dangerouslySetInnerHTML={{ __html: renderInline(trimmed) }}
          />
        );
      }
    }
  });

  flushList();
  return <div className="chat-formatted-body">{elements}</div>;
}

// Chuẩn hóa và định dạng thời gian tin nhắn theo múi giờ Việt Nam (UTC+7)
export const formatChatTimestamp = (rawTime) => {
  if (!rawTime) {
    return new Date().toLocaleTimeString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  try {
    let d;
    if (rawTime instanceof Date) {
      d = rawTime;
    } else if (typeof rawTime === "string") {
      let dateStr = rawTime.trim();
      // Nếu chuỗi ISO datetime từ backend không có 'Z' hay offset timezone (+/-HH:MM),
      // mặc định trong MongoDB Atlas backend lưu UTC -> thêm 'Z' để trình duyệt
      // tự động chuyển đổi sang múi giờ địa phương Việt Nam (GMT+7)
      if (
        !dateStr.endsWith("Z") &&
        !dateStr.includes("+") &&
        !/[-+]\d{2}:\d{2}$/.test(dateStr)
      ) {
        dateStr += "Z";
      }
      d = new Date(dateStr);
    } else {
      d = new Date(rawTime);
    }

    if (isNaN(d.getTime())) {
      d = new Date();
    }

    return d.toLocaleTimeString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch (e) {
    return new Date().toLocaleTimeString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }
};

// Biểu tượng Logo AI riêng biệt cho Farm Copilot (Chatbot)
function BotAiAvatar() {
  return (
    <div className="bot-msg-avatar" title="Farm Copilot AI (Trợ lý Nông nghiệp Thông minh)">
      <svg
        className="ai-avatar-logo"
        width="17"
        height="17"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M12 3c-1.5 3-4 5.5-7 7 3 1.5 5.5 4 7 7 1.5-3 4-5.5 7-7-3-1.5-5.5-4-7-7Z" fill="rgba(255,255,255,0.25)" />
        <path d="M19 3v4M21 5h-4" />
        <path d="M5 17v4M7 19H3" />
      </svg>
      <span className="ai-status-pulse" />
    </div>
  );
}

// Avatar người gửi cho Admin / Nhân viên / Người dùng trong Chatbot
function UserChatAvatar({ user, role }) {
  const [imgError, setImgError] = useState(false);
  const userAvatarUrl = user?.image || user?.avatar || null;
  const userDisplayName = user?.name || user?.email || "Người dùng";
  const userInitial = (userDisplayName.charAt(0) || "U").toUpperCase();
  const roleLabel =
    role === "admin"
      ? "Quản trị viên (Admin)"
      : role === "manager"
      ? "Quản lý (Manager)"
      : role === "staff"
      ? "Nhân viên (Staff)"
      : "Người dùng";

  return (
    <div
      className={`user-msg-avatar ${role === "admin" ? "is-admin" : ""}`}
      title={`${userDisplayName} • ${roleLabel}`}
    >
      {userAvatarUrl && !imgError ? (
        <img
          src={userAvatarUrl}
          alt={userDisplayName}
          className="user-msg-avatar-img"
          onError={() => setImgError(true)}
        />
      ) : (
        <span className="user-msg-avatar-initial">{userInitial}</span>
      )}
    </div>
  );
}

export default function FloatingChatbot() {
  const { user, role, isAuthenticated } = useAuth();
  const isStaff = Boolean(isAuthenticated && ["staff", "manager", "admin"].includes(role));
  const isAdmin = Boolean(isAuthenticated && role === "admin");

  const [isOpen, setIsOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [quickPrompts, setQuickPrompts] = useState([]);
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [detectedQr, setDetectedQr] = useState(null);
  const [scanningQr, setScanningQr] = useState(false);
  const [hasNewGreeting, setHasNewGreeting] = useState(true);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [isQrScannerOpen, setIsQrScannerOpen] = useState(false);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  const messagesEndRef = useRef(null);
  const fileInputRef = useRef(null);
  const galleryInputRef = useRef(null);
  const attachMenuRef = useRef(null);

  // Đóng attach menu khi click / chạm ra ngoài
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (
        showAttachMenu &&
        attachMenuRef.current &&
        !attachMenuRef.current.contains(e.target) &&
        !e.target.closest(".btn-chat-plus")
      ) {
        setShowAttachMenu(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("touchstart", handleClickOutside, { passive: true });
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("touchstart", handleClickOutside);
    };
  }, [showAttachMenu]);

  // Đóng modal khi bấm phím Escape
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        if (showAttachMenu) {
          setShowAttachMenu(false);
        } else if (showResetConfirm) {
          setShowResetConfirm(false);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showResetConfirm, showAttachMenu]);

  // Lắng nghe sự kiện kích hoạt mở chat từ các màn hình khác (ví dụ: Chi tiết sâu bệnh IPM)
  useEffect(() => {
    const handleOpenChatEvent = (e) => {
      setIsOpen(true);
      if (e.detail?.prompt) {
        setInput(e.detail.prompt);
      }
    };
    window.addEventListener("open-copilot-chat", handleOpenChatEvent);
    return () => window.removeEventListener("open-copilot-chat", handleOpenChatEvent);
  }, []);

  const getOrCreateSessionId = () => {
    const userKey = user?._id || user?.id || "guest";
    const storageKey = `gh_farm_copilot_session_${userKey}`;
    let s = localStorage.getItem(storageKey);
    if (!s) {
      s = `gh-${userKey}-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      localStorage.setItem(storageKey, s);
    }
    return s;
  };

  const sessionId = getOrCreateSessionId();

  // Tải danh sách quick prompts theo quyền hạn khi mở hoặc đổi tài khoản
  useEffect(() => {
    const fetchPrompts = async () => {
      try {
        const res = await api.get("/chatbot/quick-prompts");
        if (res.data?.data) {
          setQuickPrompts(res.data.data);
        }
      } catch (e) {
        // Prompts mặc định fallback tương ứng với vai trò
        if (isStaff) {
          const fallbackPrompts = [];
          if (isAdmin) {
            fallbackPrompts.push(
              { label: "🚀 Tiến độ Train AI", prompt: "Cho tôi xem tình trạng huấn luyện mô hình sâu bệnh AI hiện tại." },
              { label: "🎯 Hướng dẫn Train AI", prompt: "Hướng dẫn tôi quy trình và cấu trúc dataset để train dữ liệu sâu bệnh cho mô hình AI." }
            );
          }
          fallbackPrompts.push(
            { label: "🏛️ Quy mô cơ sở nhà kính", prompt: "Hiện tại trang trại của mình có mấy nhà kính, lồng màng và luống đất?" },
            { label: "🛡️ Sâu bệnh chưa xử lý", prompt: "Cho tôi biết hiện giờ có sâu bệnh nào đang chưa xử lý?" },
            { label: "🌡️ Nhiệt độ nhà kính", prompt: "Nhiệt độ và độ ẩm nhà kính hiện tại thế nào?" },
            { label: "🥬 Tiến độ các vụ mùa", prompt: "Các vụ trồng hiện tại tiến độ ra sao, bao giờ thu hoạch?" },
            { label: "💧 Lịch sử tưới & dinh dưỡng", prompt: "Hôm nay hoặc gần đây đã tưới nước và chăm sóc những gì?" },
            { label: "⏰ Đặt lịch tưới ca sáng", prompt: "Đặt lịch tưới nước vào lúc 07:30 sáng tại Luống 1A-1." },
            { label: "📦 Kho nông sản & QR", prompt: "Cho tôi xem danh sách các lô nông sản vừa thu hoạch trong kho." }
          );
          setQuickPrompts(fallbackPrompts);
        } else {
          setQuickPrompts([
            { label: "🔍 Truy xuất nguồn gốc QR", prompt: "Tôi muốn truy xuất nguồn gốc một lô nông sản theo mã QR." },
            { label: "🥬 Nông sản sạch có sẵn", prompt: "Trang trại hiện có những loại rau củ sạch nào vừa thu hoạch?" },
            { label: "🌡️ Môi trường nhà kính", prompt: "Nhiệt độ và vi khí hậu bên trong nhà kính hiện tại ra sao?" },
            { label: "🌦️ Thời tiết hôm nay", prompt: "Thời tiết khu vực hôm nay thế nào, có thích hợp chăm sóc cây không?" },
            { label: "💡 Mẹo bảo quản rau tươi", prompt: "Làm thế nào để bảo quản rau củ quả VietGAP tươi lâu trong tủ lạnh?" }
          ]);
        }
      }
    };

    if (isOpen) {
      fetchPrompts();
    }
  }, [isOpen, role, isAuthenticated, isStaff, isAdmin]);

  // Tải lịch sử chat
  useEffect(() => {
    const fetchHistory = async () => {
      try {
        const res = await api.get(`/chatbot/history/${sessionId}`);
        const historyMsgs = res.data?.data?.messages || [];
        if (historyMsgs.length > 0) {
          setMessages(historyMsgs);
        } else {
          // Tin nhắn chào mừng ban đầu định hình rõ vai trò & thẩm quyền
          setMessages([
            {
              role: "assistant",
              content: isStaff
                ? "👨‍🌾 **Xin chào Kỹ sư! Tôi là Farm Copilot** - Trợ lý Kỹ thuật & Điều hành Nhà kính Thông minh.\n\nTôi sẵn sàng hỗ trợ bạn:\n- ⏰ **Lên lịch & Hủy lịch chăm sóc**: Đặt giờ tưới nước, phun thuốc, bón phân tự động.\n- 🛡️ **Theo dõi sâu bệnh & kiểm dịch**: Báo cáo các ca dịch hại chưa xử lý tại các luống.\n- 📊 **Giám sát vi khí hậu IoT**: Nhiệt độ, độ ẩm đất, độ ẩm không khí thời gian thực.\n- 🥬 **Tiến độ mùa vụ & Nhật ký**: Quản lý chu kỳ cây trồng và lịch sử chăm sóc.\n\nHãy chọn nhanh gợi ý bên dưới hoặc nhập yêu cầu điều hành!"
                : "👋 **Xin chào! Tôi là Farm Copilot** - Trợ lý Cây trồng & Nông sản Sạch của Trang trại GreenHouse.\n\nTôi có thể giúp bạn:\n- 🔍 **Truy xuất nguồn gốc**: Gửi ảnh mã QR để xem trọn gói phả hệ & bảo chứng Blockchain SHA-256.\n- 🥬 **Nông sản trong kho**: Khám phá các lô rau củ tươi sạch VietGAP vừa thu hoạch.\n- 🌡️ **Môi trường nhà kính**: Xem độ ẩm, nhiệt độ chuẩn VietGAP bên trong khu trồng trọt.\n- 🌦️ **Thời tiết & Mẹo làm vườn**: Hỏi đáp thời tiết hôm nay và mẹo chăm sóc, bảo quản rau quả tươi lâu.\n\nHãy bấm câu hỏi gợi ý bên dưới hoặc gửi hình ảnh / câu hỏi bạn muốn tra cứu nhé!",
              createdAt: new Date()
            }
          ]);
        }
      } catch (err) {
        console.warn("Could not load chat history:", err);
      }
    };

    if (isOpen) {
      fetchHistory();
      setHasNewGreeting(false);
    }
  }, [isOpen, sessionId, isStaff]);

  // Tự động cuộn xuống tin nhắn mới nhất
  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, loading, isOpen]);

  // Xử lý chọn ảnh & tự động quét giải mã QR hoặc tập dữ liệu zip (nếu là Admin)
  // Hàm xử lý tệp thông minh đa phương thức (Ảnh, QR, Tệp nén Dataset)
  const processSelectedFile = async (file) => {
    if (!file) return;
    const isZip = file.name?.toLowerCase().endsWith(".zip") || file.name?.toLowerCase().endsWith(".tar.gz");

    if (isZip) {
      if (!isAdmin) {
        const warningMsg = {
          role: "model",
          content: "⛔ **QUYỀN BỊ TỪ CHỐI:** Bạn vừa chọn/kéo thả tệp nén dữ liệu. Tính năng tải lên tập dữ liệu (.zip, .tar.gz) để huấn luyện AI chỉ dành riêng cho **Quản trị viên tối cao (Admin)**.\n\nBạn có thể sử dụng các tính năng công khai sau:\n- 📷 **Chụp ảnh trực tiếp**\n- 🖼️ **Thư viện ảnh**\n- 📱 **Quét mã QR truy xuất nguồn gốc**",
          createdAt: new Date(),
        };
        setMessages((prev) => [...prev, warningMsg]);
        return;
      }
      setSelectedFile(file);
      setPreviewUrl("ZIP_DATASET");
      setDetectedQr(null);
      if (!input.trim()) {
        setInput("Tôi vừa tải lên tập dữ liệu mới, hãy kiểm tra và train dữ liệu sâu bệnh giúp tôi.");
      }
      return;
    }

    // Nếu là tệp ảnh
    setSelectedFile(file);
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    setDetectedQr(null);
    if (!input.trim()) {
      setInput("Chẩn đoán bệnh cho ảnh cây trồng đính kèm");
    }

    try {
      setScanningQr(true);
      const html5QrCode = new Html5Qrcode("bot-qr-decoder-hidden");
      const decodedText = await html5QrCode.scanFile(file, false);
      html5QrCode.clear();
      console.log("Decoded QR Code from image:", decodedText);
      setDetectedQr(decodedText);
      setInput(`Truy xuất nguồn gốc lô nông sản / mã QR: ${decodedText}`);
    } catch (qrErr) {
      setDetectedQr(null);
    } finally {
      setScanningQr(false);
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) processSelectedFile(file);
  };

  // Xử lý ảnh chụp trực tiếp từ Camera
  const handleCameraCapture = (file) => {
    if (file) processSelectedFile(file);
  };

  // Nhận mã QR từ Scanner Modal
  const handleQrScanSuccess = (code) => {
    setIsQrScannerOpen(false);
    setDetectedQr(code);
    setInput(`Truy xuất nguồn gốc lô nông sản theo mã QR: ${code}`);
  };

  // Xử lý nút Tệp (Dataset ZIP) - Chỉ Admin
  const handleFileAttachClick = () => {
    setShowAttachMenu(false);
    if (!isAdmin) {
      const warningMsg = {
        role: "model",
        content: "⛔ **QUYỀN BỊ TỪ CHỐI:** Tính năng tải lên tập dữ liệu và tệp nén huấn luyện AI chỉ dành riêng cho **Quản trị viên tối cao (Admin)**.\n\nBạn có thể sử dụng các tính năng công khai sau:\n- 📷 **Chụp ảnh trực tiếp**\n- 🖼️ **Thư viện ảnh**\n- 📱 **Quét mã QR truy xuất nguồn gốc**",
        createdAt: new Date(),
      };
      setMessages((prev) => [...prev, warningMsg]);
      return;
    }
    fileInputRef.current?.click();
  };

  // Lắng nghe sự kiện dán ảnh (Ctrl+V) khi đang mở khung chat
  useEffect(() => {
    if (!isOpen) return;
    const handlePaste = (e) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type && item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            processSelectedFile(file);
            break;
          }
        }
      }
    };
    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [isOpen, isAdmin]);

  // Xử lý Kéo Thả (Drag and Drop)
  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(false);
    const files = e.dataTransfer?.files;
    if (files && files.length > 0) {
      processSelectedFile(files[0]);
    }
  };

  const handleRemoveImage = () => {
    setSelectedFile(null);
    if (previewUrl && previewUrl !== "ZIP_DATASET") URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setDetectedQr(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (galleryInputRef.current) galleryInputRef.current.value = "";
  };

  // Gửi tin nhắn
  const handleSendMessage = async (textToSend = null) => {
    const messageContent = (textToSend || input).trim();
    if (!messageContent && !selectedFile && !detectedQr) return;

    const isZip = selectedFile?.name?.toLowerCase().endsWith(".zip") || selectedFile?.name?.toLowerCase().endsWith(".tar.gz");
    const defaultPrompt = isZip
      ? "Tôi vừa tải lên tập dữ liệu mới, hãy kiểm tra và train dữ liệu sâu bệnh giúp tôi."
      : (detectedQr ? `Truy xuất mã QR: ${detectedQr}` : "Chẩn đoán hình ảnh cây trồng đính kèm");

    const displayMsg = messageContent || defaultPrompt;

    const userMessage = {
      role: "user",
      content: isZip ? `📦 [Đính kèm Dataset: ${selectedFile.name} (${(selectedFile.size / (1024*1024)).toFixed(1)}MB)]\n${displayMsg}` : displayMsg,
      imageUrl: isZip ? null : previewUrl,
      createdAt: new Date()
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput("");
    setLoading(true);

    try {
      let res;
      if (selectedFile) {
        const formData = new FormData();
        formData.append("sessionId", sessionId);
        formData.append("message", displayMsg);
        formData.append("image", selectedFile);
        if (detectedQr) {
          formData.append("qrCodeText", detectedQr);
        }
        res = await api.post("/chatbot/message", formData);
      } else {
        res = await api.post("/chatbot/message", {
          sessionId,
          message: messageContent
        });
      }

      if (res.data?.data?.message) {
        setMessages((prev) => [...prev, res.data.data.message]);
      }
    } catch (err) {
      console.error("Lỗi khi gửi tin nhắn:", err);
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content:
            "⚠️ Có chút gián đoạn kết nối tới máy chủ AI. Bạn vui lòng thử lại hoặc kiểm tra kết nối mạng nhé!",
          createdAt: new Date()
        }
      ]);
    } finally {
      setLoading(false);
      handleRemoveImage();
    }
  };

  // Làm mới cuộc hội thoại
  const handleClearHistory = async () => {
    setResetting(true);
    try {
      await api.delete(`/chatbot/history/${sessionId}`);
      const newSession = `gh-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      localStorage.setItem("gh_farm_copilot_session", newSession);
      setMessages([
        {
          role: "assistant",
          content:
            "🌿 Đã làm mới phiên trò chuyện! Bạn cần tôi kiểm tra thông số nhà kính hay chẩn đoán cây trồng nào hôm nay?",
          createdAt: new Date()
        }
      ]);
      setShowResetConfirm(false);
    } catch (e) {
      console.error("Lỗi khi làm mới lịch sử:", e);
    } finally {
      setResetting(false);
    }
  };

  return (
    <>
      {/* ── NÚT BONG BÓNG NỔI TOÀN CỤC (FLOATING BUTTON) ── */}
      {!isOpen && (
        <div className="farm-bot-launcher-wrap">
          {hasNewGreeting && (
            <div className="farm-bot-tooltip-badge" onClick={() => setIsOpen(true)}>
              <span>🌱 Cần kiểm tra nhà kính hay khám bệnh cây?</span>
              <button
                type="button"
                className="btn-close-tooltip"
                onClick={(e) => {
                  e.stopPropagation();
                  setHasNewGreeting(false);
                }}
              >
                ✕
              </button>
            </div>
          )}
          <button
            type="button"
            className="farm-bot-floating-btn"
            onClick={() => setIsOpen(true)}
            title="Mở Trợ lý Nông Nghiệp AI (Farm Copilot)"
          >
            <span className="bot-pulse-ring" />
            <span className="bot-icon">🌿</span>
          </button>
        </div>
      )}

      {/* ── CỬA SỔ CHATBOT (EXPANDABLE MODAL / DOCK) ── */}
      {isOpen && (
        <div
          className={`farm-bot-window ${isExpanded ? "expanded" : ""} ${isDraggingOver ? "dragging-over" : ""}`}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          {/* OVERLAY KÉO THẢ TỆP & ẢNH THÔNG MINH */}
          {isDraggingOver && (
            <div className="bot-drag-drop-overlay">
              <div className="drag-drop-card">
                <div className="drag-drop-icon">📥</div>
                <h4 className="drag-drop-title">Thả ảnh hoặc tệp vào đây</h4>
                <p className="drag-drop-desc">
                  {isAdmin
                    ? "Hỗ trợ ảnh lá bệnh (JPG, PNG, WebP) hoặc tệp nén Dataset (.ZIP) để huấn luyện AI"
                    : "Hỗ trợ ảnh chụp lá bệnh hoặc ảnh mã QR để chẩn đoán & truy xuất nguồn gốc"}
                </p>
                <div className="drag-drop-hint">Tự động nhận diện & chuẩn bị gửi</div>
              </div>
            </div>
          )}
          {/* DIALOG XÁC NHẬN LÀM MỚI HIỆN ĐẠI (THAY THẾ WINDOW.CONFIRM) */}
          {showResetConfirm && (
            <div
              className="farm-bot-modal-backdrop"
              onClick={() => !resetting && setShowResetConfirm(false)}
            >
              <div
                className="farm-bot-confirm-card"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="confirm-icon-bubble">
                  <span className="confirm-icon">🌱</span>
                </div>
                <h4 className="confirm-title">Làm mới cuộc trò chuyện?</h4>
                <p className="confirm-desc">
                  Toàn bộ nội dung trao đổi hiện tại sẽ được lưu trữ và bắt đầu phiên tư vấn hoàn toàn mới cùng <strong>Farm Copilot</strong>.
                </p>
                <div className="confirm-actions">
                  <button
                    type="button"
                    className="btn-confirm-cancel"
                    disabled={resetting}
                    onClick={() => setShowResetConfirm(false)}
                  >
                    Hủy bỏ
                  </button>
                  <button
                    type="button"
                    className="btn-confirm-accept"
                    disabled={resetting}
                    onClick={handleClearHistory}
                  >
                    {resetting ? (
                      <>
                        <span className="spinner-sm" /> Đang làm mới...
                      </>
                    ) : (
                      <>
                        <span>↺</span> Xác nhận làm mới
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* HEADER */}
          <div className="farm-bot-header">
            <div className="farm-bot-header-info">
              <div className="bot-avatar-wrap">
                <svg
                  className="ai-avatar-logo"
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 3c-1.5 3-4 5.5-7 7 3 1.5 5.5 4 7 7 1.5-3 4-5.5 7-7-3-1.5-5.5-4-7-7Z" fill="rgba(255,255,255,0.25)" />
                  <path d="M19 3v4M21 5h-4" />
                  <path d="M5 17v4M7 19H3" />
                </svg>
                <span className="online-indicator" />
              </div>
              <div className="bot-title-group">
                <div className="bot-title-row">
                  <h3 className="bot-title">Farm Copilot</h3>
                  {isStaff ? (
                    <span className="bot-role-tag staff" title="Chế độ Kỹ sư điều hành & Quản lý kỹ thuật">
                      👨‍🌾 Kỹ sư
                    </span>
                  ) : (
                    <span className="bot-role-tag customer" title="Chế độ Khách hàng & Tư vấn nông sản sạch">
                      🛒 Khách hàng
                    </span>
                  )}
                </div>
                <p className="bot-sub">
                  {isStaff ? "Điều hành kỹ thuật • Trực tuyến 24/7" : "Tư vấn nông sản sạch • Trực tuyến 24/7"}
                </p>
              </div>
            </div>

            <div className="farm-bot-header-actions">
              <button
                type="button"
                className="btn-header-icon"
                onClick={() => setShowResetConfirm(true)}
                title="Làm mới cuộc trò chuyện"
              >
                ↺
              </button>
              <button
                type="button"
                className="btn-header-icon"
                onClick={() => setIsExpanded(!isExpanded)}
                title={isExpanded ? "Thu nhỏ cửa sổ" : "Phóng to cửa sổ"}
              >
                {isExpanded ? "⤡" : "⤢"}
              </button>
              <button
                type="button"
                className="btn-header-icon btn-close-chat"
                onClick={() => setIsOpen(false)}
                title="Đóng khung chat"
              >
                ✕
              </button>
            </div>
          </div>

          {/* CHAT MESSAGES BODY */}
          <div className="farm-bot-body">
            {messages.map((msg, index) => {
              const isUser = msg.role === "user";
              return (
                <div
                  key={index}
                  className={`farm-chat-bubble-row ${isUser ? "row-user" : "row-bot"}`}
                >
                  {!isUser && <BotAiAvatar />}

                  <div className={`farm-chat-bubble ${isUser ? "bubble-user" : "bubble-bot"}`}>
                    {/* Ảnh đính kèm nếu có */}
                    {msg.imageUrl && (
                      <div className="chat-img-attachment">
                        <img src={msg.imageUrl} alt="Ảnh đính kèm" />
                      </div>
                    )}

                    {/* Badge công cụ đã gọi */}
                    {msg.toolCalls && msg.toolCalls.length > 0 && (
                      <div className="chat-tool-badge">
                        <span>⚡ Đã đối chiếu trực tiếp dữ liệu CSDL Nhà Kính</span>
                      </div>
                    )}

                    {/* Nội dung tin nhắn */}
                    {isUser ? (
                      <p className="user-text">{msg.content}</p>
                    ) : (
                      <FormattedContent content={msg.content} />
                    )}

                    <span className="chat-timestamp">
                      {formatChatTimestamp(msg.createdAt)}
                    </span>
                  </div>

                  {isUser && <UserChatAvatar user={user} role={role} />}
                </div>
              );
            })}

            {/* Trạng thái AI đang suy nghĩ / tra cứu DB */}
            {loading && (
              <div className="farm-chat-bubble-row row-bot">
                <BotAiAvatar />
                <div className="farm-chat-bubble bubble-bot loading-bubble">
                  <div className="typing-dots">
                    <span />
                    <span />
                    <span />
                  </div>
                  <span className="loading-text">Farm Copilot đang tra cứu dữ liệu nông trại...</span>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* GỢI Ý CÂU HỎI NHANH (QUICK CHIPS) */}
          {quickPrompts.length > 0 && (
            <div className="farm-bot-chips-bar">
              {quickPrompts.map((p, idx) => (
                <button
                  key={idx}
                  type="button"
                  className="quick-chip-btn"
                  onClick={() => handleSendMessage(p.prompt)}
                  disabled={loading}
                >
                  {p.label}
                </button>
              ))}
            </div>
          )}

          {/* KHUNG NHẬP TIN NHẮN (FOOTER INPUT) */}
          <div className="farm-bot-footer">
            {previewUrl && (
              <div className="image-preview-bar">
                {previewUrl === "ZIP_DATASET" ? (
                  <div style={{ display: "flex", alignItems: "center", gap: "10px", width: "100%", padding: "4px 8px" }}>
                    <div style={{ fontSize: "1.6rem" }}>📦</div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: "13px", color: "#0f172a", textOverflow: "ellipsis", overflow: "hidden", whiteSpace: "nowrap" }}>
                        {selectedFile?.name}
                      </div>
                      <div style={{ fontSize: "11px", color: "#059669", fontWeight: 500 }}>
                        Tập dữ liệu nhận diện bệnh ({((selectedFile?.size || 0) / (1024 * 1024)).toFixed(1)} MB) • Sẵn sàng huấn luyện
                      </div>
                    </div>
                    <button
                      type="button"
                      style={{
                        background: "#fee2e2",
                        color: "#ef4444",
                        border: "none",
                        borderRadius: "50%",
                        width: "22px",
                        height: "22px",
                        fontSize: "12px",
                        fontWeight: "bold",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0
                      }}
                      onClick={handleRemoveImage}
                      title="Hủy tập dữ liệu"
                    >
                      ✕
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="preview-thumb-box">
                      <img src={previewUrl} alt="Ảnh chuẩn bị gửi" />
                      <button
                        type="button"
                        className="btn-remove-preview"
                        onClick={handleRemoveImage}
                        title="Bỏ ảnh này"
                      >
                        ✕
                      </button>
                    </div>
                    <div style={{ flex: 1, minWidth: 0, overflow: "hidden" }}>
                      {scanningQr ? (
                        <span className="preview-label" style={{ color: "#d97706" }}>
                          ⏳ Đang phân tích mã QR trong ảnh...
                        </span>
                      ) : detectedQr ? (
                        <span className="preview-label" style={{ color: "#0f766e", fontWeight: "700", display: "block", textOverflow: "ellipsis", overflow: "hidden", whiteSpace: "nowrap" }}>
                          🔍 Đã đọc mã QR: <code>{detectedQr}</code>
                        </span>
                      ) : (
                        <span className="preview-label">Sẵn sàng chẩn đoán ảnh bệnh hại</span>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}

            {/* POPOVER MENU TIỆN ÍCH KHI BẤM DẤU CỘNG (+) */}
            {showAttachMenu && (
              <div className="chat-attach-popover" ref={attachMenuRef}>
                <div className="attach-popover-header">
                  <span className="attach-popover-title">Đính kèm & Công cụ AI</span>
                  <button
                    type="button"
                    className="btn-close-popover"
                    onClick={() => setShowAttachMenu(false)}
                    title="Đóng menu"
                  >
                    ✕
                  </button>
                </div>
                <div className={`attach-grid-options ${isAdmin ? "is-admin" : "is-user"}`}>
                  {/* 1. Chụp ảnh (Camera live) */}
                  <button
                    type="button"
                    className="attach-opt-card opt-camera"
                    onClick={() => {
                      setShowAttachMenu(false);
                      setIsCameraOpen(true);
                    }}
                    title="Bật máy ảnh chụp trực tiếp lá bệnh / cây trồng"
                  >
                    <div className="opt-icon-bubble">📷</div>
                    <div className="opt-text-meta">
                      <span className="opt-main-label">Chụp ảnh</span>
                      <span className="opt-sub-label">Camera</span>
                    </div>
                  </button>

                  {/* 2. Thư viện ảnh (Gallery) */}
                  <button
                    type="button"
                    className="attach-opt-card opt-gallery"
                    onClick={() => {
                      setShowAttachMenu(false);
                      galleryInputRef.current?.click();
                    }}
                    title="Chọn ảnh lá bệnh từ thư viện máy"
                  >
                    <div className="opt-icon-bubble">🖼️</div>
                    <div className="opt-text-meta">
                      <span className="opt-main-label">Thư viện</span>
                      <span className="opt-sub-label">Ảnh máy</span>
                    </div>
                  </button>

                  {/* 3. Quét mã QR */}
                  <button
                    type="button"
                    className="attach-opt-card opt-qr"
                    onClick={() => {
                      setShowAttachMenu(false);
                      setIsQrScannerOpen(true);
                    }}
                    title="Quét camera đọc mã QR phả hệ / truy xuất nguồn gốc"
                  >
                    <div className="opt-icon-bubble">📱</div>
                    <div className="opt-text-meta">
                      <span className="opt-main-label">Quét QR</span>
                      <span className="opt-sub-label">Truy xuất</span>
                    </div>
                  </button>

                  {/* 4. Tệp dữ liệu (Dataset ZIP) - CHỈ HIỂN THỊ KHI LÀ ADMIN */}
                  {isAdmin && (
                    <button
                      type="button"
                      className="attach-opt-card opt-file"
                      onClick={handleFileAttachClick}
                      title="Tải lên tệp Dataset (.zip, .tar.gz) để huấn luyện AI"
                    >
                      <div className="opt-icon-bubble">📁</div>
                      <div className="opt-text-meta">
                        <div className="opt-label-with-tag">
                          <span className="opt-main-label">Tệp</span>
                          <span className="badge-tag-admin">Admin</span>
                        </div>
                        <span className="opt-sub-label">Dataset .zip</span>
                      </div>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Container ẩn phục vụ giải mã QR từ ảnh */}
            <div id="bot-qr-decoder-hidden" style={{ display: "none" }} />

            <form
              className="chat-input-form"
              onSubmit={(e) => {
                e.preventDefault();
                handleSendMessage();
              }}
            >
              {/* Nút DẤU CỘNG (+) THÔNG MINH */}
              <button
                type="button"
                className={`btn-chat-plus ${showAttachMenu ? "active" : ""}`}
                onClick={() => setShowAttachMenu((prev) => !prev)}
                title={showAttachMenu ? "Đóng danh sách công cụ" : "Thêm ảnh, quét QR hoặc gửi tệp (+)"}
                aria-label="Thêm công cụ đính kèm"
              >
                <span className="plus-symbol">+</span>
              </button>

              {/* Input chọn ảnh từ thư viện thiết bị */}
              <input
                type="file"
                ref={galleryInputRef}
                style={{ display: "none" }}
                accept="image/*"
                onChange={handleFileChange}
              />

              {/* Input đính kèm tệp dữ liệu huấn luyện (Dành riêng cho Admin) */}
              <input
                type="file"
                ref={fileInputRef}
                style={{ display: "none" }}
                accept=".zip,.tar.gz,.rar,.7z"
                onChange={handleFileChange}
              />

              <input
                type="text"
                className="chat-text-input"
                placeholder="Hỏi về nhiệt độ, sâu bệnh, dán ảnh (Ctrl+V)..."
                value={input}
                onChange={(e) => setInput(e.target.value)}
                disabled={loading}
              />

              <button
                type="submit"
                className="btn-chat-send"
                disabled={loading || (!input.trim() && !selectedFile)}
                title="Gửi tin nhắn"
              >
                ➤
              </button>
            </form>

            <div className="chat-disclaimer">
              <span>🌾 Trợ lý Nông Nghiệp AI • Kéo thả / Dán ảnh (Ctrl+V) • Chuẩn VietGAP</span>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CHỤP ẢNH TRỰC TIẾP TỪ CAMERA */}
      <CameraCaptureModal
        isOpen={isCameraOpen}
        onClose={() => setIsCameraOpen(false)}
        onCapture={handleCameraCapture}
      />

      {/* MODAL QUÉT MÃ QR TRUY XUẤT NGUỒN GỐC */}
      <QrScannerModal
        isOpen={isQrScannerOpen}
        onClose={() => setIsQrScannerOpen(false)}
        onScan={handleQrScanSuccess}
      />
    </>
  );
}
