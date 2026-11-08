import { useState } from "react";
import { MessageSquare, X, Send } from "lucide-react";

export default function FloatingChatbot() {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState([
    { from: "bot", text: "Xin chào! Tôi là Trợ lý AI Nông nghiệp Nhà kính. Tôi có thể hỗ trợ gì cho bạn hôm nay?" },
  ]);
  const [input, setInput] = useState("");

  const handleSend = (e) => {
    e?.preventDefault();
    if (!input.trim()) return;
    const userMsg = input.trim();
    setMessages((prev) => [...prev, { from: "user", text: userMsg }]);
    setInput("");
    setTimeout(() => {
      setMessages((prev) => [
        ...prev,
        {
          from: "bot",
          text: "Tính năng tư vấn nâng cao với Gemini AI đang trong lộ trình tích hợp của Version 02.",
        },
      ]);
    }, 600);
  };

  return (
    <div className="fixed bottom-6 right-6 z-50">
      {!isOpen && (
        <button
          onClick={() => setIsOpen(true)}
          className="flex items-center gap-2 px-4 py-3 bg-emerald-600 text-white rounded-full shadow-lg hover:bg-emerald-700 transition"
        >
          <MessageSquare className="w-5 h-5" />
          <span className="text-sm font-medium">Hỏi AI Nông Nghiệp</span>
        </button>
      )}

      {isOpen && (
        <div className="w-80 h-96 bg-white rounded-2xl shadow-2xl flex flex-col border border-gray-200 overflow-hidden">
          <div className="p-3 bg-emerald-600 text-white flex justify-between items-center">
            <span className="font-semibold text-sm">Trợ lý AI Nông nghiệp</span>
            <button onClick={() => setIsOpen(false)} className="hover:opacity-80">
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="flex-1 p-3 overflow-y-auto space-y-2 text-xs">
            {messages.map((m, i) => (
              <div
                key={i}
                className={`p-2 rounded-lg max-w-[85%] ${
                  m.from === "bot" ? "bg-emerald-50 text-emerald-900 mr-auto" : "bg-gray-100 text-gray-800 ml-auto"
                }`}
              >
                {m.text}
              </div>
            ))}
          </div>
          <form onSubmit={handleSend} className="p-2 border-t flex gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Nhập câu hỏi..."
              className="flex-1 text-xs border rounded-lg px-2 py-1 outline-none"
            />
            <button type="submit" className="p-2 bg-emerald-600 text-white rounded-lg">
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
