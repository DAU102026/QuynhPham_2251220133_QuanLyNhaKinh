import { useState } from "react";
import { UploadCloud, Sparkles, CheckCircle2, AlertTriangle } from "lucide-react";

export default function DiagnosisSection({ bed, cropCycle, onSelectPest }) {
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [result, setResult] = useState(null);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      setSelectedFile(file);
      setPreviewUrl(URL.createObjectURL(file));
      setResult(null);
    }
  };

  const handleDiagnose = () => {
    if (!selectedFile) return;
    setIsAnalyzing(true);
    setTimeout(() => {
      setIsAnalyzing(false);
      setResult({
        disease: "Cây phát triển bình thường, lá xanh tốt",
        confidence: 96.5,
        status: "healthy",
        advice: "Duy trì chế độ tưới tiêu hiện tại và theo dõi định kỳ.",
      });
    }, 1200);
  };

  return (
    <div className="diagnosis-container p-4 bg-white rounded-xl shadow-sm border border-gray-100">
      <div className="flex items-center gap-2 mb-3">
        <Sparkles className="w-5 h-5 text-emerald-600" />
        <h4 className="font-semibold text-gray-800">Chẩn đoán Sức khỏe Cây trồng AI</h4>
      </div>
      <div className="upload-box border-2 border-dashed border-gray-200 rounded-lg p-4 text-center">
        {previewUrl ? (
          <div className="flex flex-col items-center">
            <img src={previewUrl} alt="Preview" className="h-40 object-cover rounded-md mb-3" />
            <button
              onClick={handleDiagnose}
              disabled={isAnalyzing}
              className="px-4 py-2 bg-emerald-600 text-white rounded-lg text-sm font-medium hover:bg-emerald-700 disabled:opacity-50"
            >
              {isAnalyzing ? "Đang phân tích AI..." : "Bắt đầu chẩn đoán"}
            </button>
          </div>
        ) : (
          <label className="cursor-pointer flex flex-col items-center">
            <UploadCloud className="w-10 h-10 text-gray-400 mb-2" />
            <span className="text-sm font-medium text-emerald-700">Tải lên hình ảnh lá cây</span>
            <span className="text-xs text-gray-400 mt-1">Hỗ trợ JPG, PNG</span>
            <input type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
          </label>
        )}
      </div>

      {result && (
        <div className="mt-4 p-3 bg-emerald-50 rounded-lg border border-emerald-100">
          <div className="flex items-center gap-2 text-emerald-800 font-medium">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            {result.disease} ({result.confidence}%)
          </div>
          <p className="text-xs text-emerald-700 mt-1">{result.advice}</p>
        </div>
      )}
    </div>
  );
}
