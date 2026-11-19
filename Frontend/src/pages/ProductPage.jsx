import { useEffect, useState, useMemo } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { RotateCcw } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import api from "../api/client";
import useRealtime from "../hooks/useRealtime";
import usePermission from "../hooks/usePermission";
import ProductQrModal from "../components/common/ProductQrModal";
import ProductDetailModal from "../components/common/ProductDetailModal";
import QrScannerModal from "../components/common/QrScannerModal";
import useCascadingFilter, { getRefId } from "../hooks/useCascadingFilter";
import CascadingFilterBar from "../components/common/CascadingFilterBar";
import LoadingButton from "../components/common/LoadingButton";
import ActionConfirmModal from "../components/common/ActionConfirmModal";
import "./ProductPage.css";

const initialForm = {
  name: "",
  sku: "",
  batchCode: "",
  cropCycle: "",
  harvestBatchId: "",
  grade: "",
  type: "Rau củ quả sạch",
  crops: "",
  category: "",
  greenhouse: "",
  bed: "",
  totalQuantity: "",
  lossQuantity: 0,
  minStockThreshold: 10,
  price: 25000,
  packagingDate: new Date().toISOString().slice(0, 10),
  expiryDate: "",
  harvestDate: new Date().toISOString().slice(0, 10),
  qualityStatus: "good",
  seedOrigin: "",
  status: "processing",
  unit: "thung",
  notes: "",
  image: null,
  resealBlockchain: false,
  resealReason: "",
};

const LIFECYCLE_STAGES = [
  { key: "harvested", label: "Thu hoạch", icon: "🌾" },
  { key: "processing", label: "Sơ chế", icon: "⏳" },
  { key: "packaged", label: "Đóng gói", icon: "📦" },
  { key: "in_storage", label: "Lưu kho", icon: "🏬" },
  { key: "handed_over", label: "Bàn giao", icon: "🤝" },
  { key: "shipped", label: "Đang vận chuyển", icon: "🚚" },
  { key: "delivered", label: "Đã giao hàng", icon: "✅" },
];

export default function ProductPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { isStaffOrHigher, isManagerOrHigher } = usePermission();

  // Tab: "products" | "inventory" | "logs"
  const [activeTab, setActiveTab] = useState("products");

  const [items, setItems] = useState([]);
  const [greenhouses, setGreenhouses] = useState([]);
  const [beds, setBeds] = useState([]);
  const [crops, setCrops] = useState([]);
  const [cropCycles, setCropCycles] = useState([]);
  const [form, setForm] = useState(initialForm);
  const [editingId, setEditingId] = useState(null);
  const [image, setImage] = useState(null);

  // Cold storage sensor reading (TC-PROD-014)
  const [coldSensor, setColdSensor] = useState({
    data: null,
    loading: true,
  });

  const previewUrl = useMemo(() => {
    if (image) return URL.createObjectURL(image);
    if (form.image) return form.image;
    return null;
  }, [image, form.image]);

  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState("success");
  const [loading, setLoading] = useState(true);

  // Search & Filter (TC-PROD-019)
  const [searchTerm, setSearchTerm] = useState("");
  const [qualityFilter, setQualityFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  const [cascadeFilters, setCascadeFilters] = useState({
    greenhouseId: "all",
    cropCycleId: "all",
    cropName: "all",
  });

  const cascadeState = useCascadingFilter({
    greenhouses,
    beds,
    cropCycles,
    crops,
    filters: cascadeFilters,
    onChange: (next) => {
      setCascadeFilters(next);
      setPage(1);
    },
  });

  // Pagination
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(8);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  // Modals
  const [selectedProductForQR, setSelectedProductForQR] = useState(null);
  const [selectedProductDetail, setSelectedProductDetail] = useState(null);
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [deleteConfirmModal, setDeleteConfirmModal] = useState({
    isOpen: false,
    isLoading: false,
    item: null,
  });

  // Sale Export Modal State (TC-PROD-010, TC-PROD-011)
  const [exportModal, setExportModal] = useState({
    isOpen: false,
    submitting: false,
    product: null,
    quantity: "",
    customer: "",
    note: "",
    lastSubmitTime: 0,
  });

  // Loss / Dispose / Downgrade Modal State (TC-PROD-013)
  const [lossModal, setLossModal] = useState({
    isOpen: false,
    submitting: false,
    product: null,
    action: "dispose", // "dispose" | "downgrade"
    quantity: "",
    reason: "",
    newQuality: "medium",
    newGrade: "B",
  });

  // Lifecycle Status Change Modal State (TC-PROD-002, TC-PROD-015)
  const [statusModal, setStatusModal] = useState({
    isOpen: false,
    submitting: false,
    product: null,
    nextStatus: "",
    trackingCode: "",
    handedOverBy: "",
    handedOverTo: "Đơn vị vận chuyển",
    note: "",
  });

  const showToast = (msg, type = "success") => {
    setMessage(msg);
    setMessageType(type);
  };

  // Tải dữ liệu cảm biến kho lạnh (TC-PROD-014)
  const loadColdSensor = async () => {
    try {
      setColdSensor((prev) => ({ ...prev, loading: true }));
      const res = await api.get("/sensor/latest", { silent: true });
      setColdSensor({
        data: res.data?.data || null,
        loading: false,
      });
    } catch (err) {
      setColdSensor({ data: null, loading: false });
    }
  };

  const loadData = async (targetPage = page, targetLimit = limit, isSilent = false) => {
    try {
      if (!isSilent) setLoading(true);
      const params = new URLSearchParams();
      params.append("page", targetPage);
      params.append("limit", targetLimit);
      if (searchTerm.trim()) params.append("name", searchTerm.trim());
      if (qualityFilter !== "all") params.append("qualityStatus", qualityFilter);
      if (statusFilter !== "all") params.append("status", statusFilter);
      if (cascadeFilters.greenhouseId !== "all") params.append("greenhouse", cascadeFilters.greenhouseId);
      if (cascadeFilters.cropCycleId !== "all") params.append("cropCycle", cascadeFilters.cropCycleId);
      if (cascadeFilters.cropName !== "all") {
        const foundCrop = crops.find(
          (c) => c.name?.toLowerCase() === cascadeFilters.cropName.toLowerCase()
        );
        if (foundCrop?._id) params.append("crops", foundCrop._id);
      }

      const needMasterData = greenhouses.length === 0;
      const requests = [api.get(`/product?${params.toString()}`, { silent: isSilent })];

      if (needMasterData) {
        requests.push(
          api.get("/greenhouse?limit=100", { silent: true }),
          api.get("/bed?limit=100", { silent: true }),
          api.get("/crop?limit=100", { silent: true }),
          api.get("/crop-cycle?limit=100", { silent: true })
        );
      }

      const [productsRes, greenhouseData, bedData, cropData, cycleData] = await Promise.all(requests);

      setItems(productsRes.data?.data || []);
      setTotalCount(productsRes.data?.totalCount || 0);
      setTotalPages(productsRes.data?.totalPages || 1);

      if (needMasterData && greenhouseData) {
        setGreenhouses(greenhouseData.data?.data || []);
        setBeds(bedData?.data?.data || []);
        setCrops(cropData?.data?.data || []);
        setCropCycles(cycleData?.data?.data || []);
      }
    } catch (error) {
      console.error("Error fetching products:", error);
    } finally {
      if (!isSilent) setLoading(false);
    }
  };

  useEffect(() => {
    loadData(page, limit);
    loadColdSensor();
  }, [page, limit, searchTerm, qualityFilter, statusFilter, cascadeFilters]);

  useRealtime(() => {
    loadData(page, limit, true);
    loadColdSensor();
  }, ["product", "sensor_data", "order"]);

  useEffect(() => {
    if (message) {
      const timer = setTimeout(() => setMessage(""), 5000);
      return () => clearTimeout(timer);
    }
  }, [message]);

  // TC-HARV-018: Lắng nghe URL search params để tự động mở form và điền vụ/đợt thu hoạch
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const cycleId = params.get("cropCycle");
    const batchId = params.get("harvestBatchId");

    if (cycleId && cropCycles.length > 0) {
      const selectedCycle = cropCycles.find(
        (c) => String(c._id || c.id) === String(cycleId)
      );
      if (selectedCycle) {
        handleCropCycleChange({ target: { value: cycleId } });
        setShowForm(true);

        if (batchId && Array.isArray(selectedCycle.harvestBatches)) {
          const batch = selectedCycle.harvestBatches.find(
            (b) => b.batchId === batchId || b._id === batchId
          );
          if (batch) {
            const availQty = Math.max(
              0,
              (Number(batch.netYield) || Number(batch.totalYield) || 0) -
                (Number(batch.packagedQuantity) || 0)
            );
            setForm((prev) => ({
              ...prev,
              cropCycle: cycleId,
              harvestBatchId: batchId,
              harvestDate: batch.harvestDate ? batch.harvestDate.slice(0, 10) : prev.harvestDate,
              totalQuantity: availQty > 0 ? String(availQty) : prev.totalQuantity,
              grade: batch.grade || "A",
            }));
          }
        }
      }
    }
  }, [location.search, cropCycles]);

  // TC-PROD-019: Xóa tất cả bộ lọc
  const handleClearAllFilters = () => {
    setSearchTerm("");
    setQualityFilter("all");
    setStatusFilter("all");
    setCascadeFilters({
      greenhouseId: "all",
      cropCycleId: "all",
      cropName: "all",
    });
    setPage(1);
    showToast("Đã xóa tất cả bộ lọc tìm kiếm.", "info");
  };

  // TC-PROD-020: Xuất báo cáo tồn kho thành phẩm ra Excel
  const handleExportExcel = async () => {
    try {
      showToast("Đang tạo và tải file báo cáo tồn kho Excel...", "info");
      const res = await api.get("/product/export-inventory-excel", {
        responseType: "blob",
      });
      const blob = new Blob([res.data], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      const now = new Date();
      const ym = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}`;
      link.href = url;
      link.download = `Bao_Cao_Ton_Kho_Thanh_Pham_${ym}.xlsx`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
      showToast("Tải báo cáo tồn kho thành phẩm Excel thành công!", "success");
    } catch (err) {
      showToast(err.response?.data?.message || "Lỗi khi xuất báo cáo Excel.", "error");
    }
  };

  // KPI Statistics
  const stats = useMemo(() => {
    let totalStock = 0;
    let highQuality = 0;
    let processing = 0;
    let lowStockCount = 0;
    let expiringSoonCount = 0;
    const today = new Date();

    items.forEach((item) => {
      const avail = item.availableQuantity !== undefined
        ? Number(item.availableQuantity)
        : Math.max(0, Number(item.totalQuantity || 0) - Number(item.soldQuantity || 0) - Number(item.lossQuantity || 0));
      totalStock += avail;

      if (item.qualityStatus === "excellent" || item.qualityStatus === "good") {
        highQuality++;
      }
      if (item.status === "processing") {
        processing++;
      }
      if (avail < Number(item.minStockThreshold || 10)) {
        lowStockCount++;
      }
      if (item.expiryDate) {
        const expDate = new Date(item.expiryDate);
        const diffDays = Math.ceil((expDate - today) / (1000 * 60 * 60 * 24));
        if (diffDays >= 0 && diffDays <= 3) {
          expiringSoonCount++;
        }
      }
    });

    return {
      totalStock,
      highQuality,
      processing,
      lowStockCount,
      expiringSoonCount,
    };
  }, [items]);

  const updateForm = (event) => {
    const { name, value, type, checked } = event.target;
    setForm((current) => ({
      ...current,
      [name]: type === "checkbox" ? checked : value,
    }));
  };

  const handleCropCycleChange = (event) => {
    const cycleId = event.target.value;
    if (!cycleId) {
      setForm((prev) => ({ ...prev, cropCycle: "" }));
      return;
    }

    const selectedCycle = cropCycles.find(
      (c) => String(c._id || c.id) === String(cycleId)
    );

    if (selectedCycle) {
      const cropId = selectedCycle.crop?._id || selectedCycle.crop?.id || (typeof selectedCycle.crop === "string" ? selectedCycle.crop : "");
      const ghId = selectedCycle.greenhouse?._id || selectedCycle.greenhouse?.id || (typeof selectedCycle.greenhouse === "string" ? selectedCycle.greenhouse : "");
      const bedId = selectedCycle.bed?._id || selectedCycle.bed?.id || (typeof selectedCycle.bed === "string" ? selectedCycle.bed : "");

      const foundCrop = crops.find((cr) => String(cr._id || cr.id) === String(cropId));
      const catId = foundCrop?.category?._id || foundCrop?.category?.id || (typeof foundCrop?.category === "string" ? foundCrop.category : "") || selectedCycle.crop?.category?._id || "";

      const autoName = (!form.name || form.name.trim() === "" || form.name === "Bắp cải mới")
        ? (selectedCycle.name || foundCrop?.name || form.name)
        : form.name;

      let seedInfo = form.seedOrigin;
      if (selectedCycle.seedBatch) {
        const origin = selectedCycle.seedBatch.origin || "Việt Nam";
        const variety = selectedCycle.seedBatch.variety || selectedCycle.variety || "F1";
        seedInfo = `${origin} (${variety})`;
      } else if (selectedCycle.variety) {
        seedInfo = `Giống ${selectedCycle.variety} F1`;
      }

      setForm((prev) => ({
        ...prev,
        cropCycle: cycleId,
        name: autoName,
        crops: cropId || prev.crops,
        greenhouse: ghId || prev.greenhouse,
        bed: bedId || prev.bed,
        category: catId || prev.category,
        seedOrigin: seedInfo || prev.seedOrigin,
      }));
    } else {
      setForm((prev) => ({ ...prev, cropCycle: cycleId }));
    }
  };

  const activeCycle = useMemo(() => {
    if (!form.cropCycle) return null;
    return cropCycles.find((c) => String(c._id || c.id) === String(form.cropCycle));
  }, [form.cropCycle, cropCycles]);

  const selectedBeds = useMemo(() => {
    if (!form.greenhouse) return beds;
    return beds.filter((item) => {
      const ghId = item.greenhouse?._id || item.greenhouse;
      return String(ghId) === String(form.greenhouse);
    });
  }, [beds, form.greenhouse]);

  // Form Submit (TC-PROD-007, TC-PROD-008, TC-PROD-004)
  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!isManagerOrHigher) {
      showToast("Chỉ Quản lý hoặc Quản trị viên mới có quyền tạo hoặc sửa sản phẩm.", "error");
      return;
    }

    if (!form.totalQuantity || Number(form.totalQuantity) <= 0) {
      showToast("Tổng sản lượng thu hoạch phải lớn hơn 0", "error");
      return;
    }

    // TC-PROD-007: Hạn sử dụng phải sau ngày đóng gói ít nhất 1 ngày
    if (form.packagingDate && form.expiryDate) {
      const pDate = new Date(form.packagingDate);
      const eDate = new Date(form.expiryDate);
      const diffDays = Math.round((eDate - pDate) / (1000 * 60 * 60 * 24));
      if (diffDays < 1) {
        showToast("Hạn sử dụng sản phẩm phải sau ngày đóng gói ít nhất 1 ngày", "error");
        return; // Giữ nguyên dữ liệu form
      }
    }

    // TC-PROD-008: Giá bán niêm yết không được là số âm
    if (form.price !== "" && Number(form.price) < 0) {
      showToast("Giá bán sản phẩm không được là số âm.", "error");
      return;
    }

    if (form.resealBlockchain && !form.resealReason?.trim()) {
      showToast("Vui lòng nhập lý do giải trình kiểm toán khi yêu cầu tái niêm phong Blockchain.", "error");
      return;
    }

    setSaving(true);
    try {
      const formData = new FormData();
      Object.keys(form).forEach((key) => {
        if (key === "resealBlockchain") {
          if (form.resealBlockchain) formData.append("resealBlockchain", "true");
        } else if (key === "resealReason") {
          if (form.resealBlockchain && form.resealReason) formData.append("resealReason", form.resealReason.trim());
        } else if (form[key] !== null && form[key] !== undefined && form[key] !== "") {
          formData.append(key, form[key]);
        }
      });
      if (image) {
        formData.append("image", image);
      }

      let savedProduct = null;
      if (editingId) {
        const res = await api.put(`/product/${editingId}`, formData);
        savedProduct = res.data?.data;
        if (savedProduct) {
          setItems((prev) => prev.map((p) => ((p._id || p.id) === editingId ? { ...p, ...savedProduct } : p)));
        }
        showToast("Cập nhật lô sản phẩm thành công!", "success");
      } else {
        const res = await api.post("/product", formData);
        savedProduct = res.data?.data;
        if (savedProduct) {
          setItems((prev) => [savedProduct, ...prev]);
          setTotalCount((prev) => prev + 1);
        }
        showToast("Tạo lô sản phẩm mới thành công (trạng thái UNCOMMITTED, sẵn sàng ghi Blockchain)!", "success");
      }

      setShowForm(false);
      setEditingId(null);
      setForm(initialForm);
      setImage(null);
      loadData(1, limit, true);
    } catch (error) {
      showToast(error.response?.data?.message || "Lỗi khi lưu sản phẩm.", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (item) => {
    setEditingId(item._id);
    const bedId = (item.beds && item.beds.length > 0)
      ? (item.beds[0]._id || item.beds[0])
      : (item.bed?._id || item.bed || "");

    setForm({
      name: item.name || "",
      sku: item.sku || "",
      batchCode: item.batchCode || "",
      cropCycle: item.cropCycle?._id || item.cropCycle || "",
      harvestBatchId: item.harvestBatchId || "",
      grade: item.grade || "",
      type: item.type || "Rau củ quả sạch",
      crops: item.crops?._id || item.crops || "",
      category: item.category?._id || item.category || "",
      greenhouse: item.greenhouse?._id || item.greenhouse || "",
      bed: bedId,
      totalQuantity: item.totalQuantity || "",
      lossQuantity: item.lossQuantity || 0,
      minStockThreshold: item.minStockThreshold !== undefined ? item.minStockThreshold : 10,
      price: item.price !== undefined ? item.price : 25000,
      packagingDate: item.packagingDate?.slice(0, 10) || new Date().toISOString().slice(0, 10),
      expiryDate: item.expiryDate?.slice(0, 10) || "",
      harvestDate: item.harvestDate?.slice(0, 10) || new Date().toISOString().slice(0, 10),
      qualityStatus: item.qualityStatus || "good",
      seedOrigin: item.seedOrigin || "",
      status: item.status || "processing",
      unit: item.unit || "thung",
      notes: item.notes || "",
      image: item.image || null,
      resealBlockchain: false,
      resealReason: "",
    });
    setImage(null);
    setShowForm(true);
    window.scrollTo({ top: 350, behavior: "smooth" });
  };

  // Xuất kho bán hàng (TC-PROD-010, TC-PROD-011)
  const handleOpenExportModal = (item) => {
    setExportModal({
      isOpen: true,
      submitting: false,
      product: item,
      quantity: "",
      customer: "Hệ thống siêu thị WinMart",
      note: "Xuất bán nông sản tươi tiêu chuẩn VietGAP",
      lastSubmitTime: 0,
    });
  };

  const submitExportSale = async (e) => {
    e.preventDefault();
    const { product, quantity, customer, note, lastSubmitTime } = exportModal;
    if (!product) return;

    const qty = Number(quantity);
    if (!qty || qty <= 0) {
      showToast("Vui lòng nhập số lượng xuất bán hợp lệ (> 0).", "error");
      return;
    }

    const avail = product.availableQuantity !== undefined
      ? Number(product.availableQuantity)
      : Math.max(0, Number(product.totalQuantity || 0) - Number(product.soldQuantity || 0) - Number(product.lossQuantity || 0));

    // TC-PROD-011: Chặn xuất kho vượt quá số lượng tồn kho khả dụng
    if (qty > avail) {
      showToast(`Số lượng xuất (${qty}) vượt quá số lượng tồn kho khả dụng (${avail} ${product.unit || "thùng"})`, "error");
      return;
    }

    // Chống gửi trùng lặp 15s
    const now = Date.now();
    if (now - lastSubmitTime < 15000) {
      showToast("Yêu cầu xuất kho bán hàng đang được xử lý, vui lòng đợi 15 giây.", "error");
      return;
    }

    setExportModal((prev) => ({ ...prev, submitting: true, lastSubmitTime: now }));
    try {
      const pid = product._id || product.id || product.batchCode;
      const res = await api.post(`/product/${pid}/export-sale`, {
        quantity: qty,
        customer: customer.trim(),
        note: note.trim(),
      });
      showToast(res.data?.message || "Xuất kho bán hàng thành công!", "success");
      setExportModal({ isOpen: false, submitting: false, product: null, quantity: "", customer: "", note: "", lastSubmitTime: now });
      loadData(page, limit, true);
    } catch (err) {
      showToast(err.response?.data?.message || "Lỗi khi xuất kho bán hàng.", "error");
      setExportModal((prev) => ({ ...prev, submitting: false }));
    }
  };

  // Xử lý hàng hỏng / Hạ cấp (TC-PROD-013)
  const handleOpenLossModal = (item) => {
    setLossModal({
      isOpen: true,
      submitting: false,
      product: item,
      action: "dispose",
      quantity: "",
      reason: "",
      newQuality: "medium",
      newGrade: "B",
    });
  };

  const submitLossDispose = async (e) => {
    e.preventDefault();
    const { product, action, quantity, reason, newQuality, newGrade } = lossModal;
    if (!product) return;

    const qty = Number(quantity);
    if (!qty || qty <= 0) {
      showToast("Vui lòng nhập số lượng hợp lệ (> 0).", "error");
      return;
    }

    if (!reason || !reason.trim()) {
      showToast("Vui lòng nhập lý do tiêu hủy hoặc hạ cấp hàng.", "error");
      return;
    }

    const avail = product.availableQuantity !== undefined
      ? Number(product.availableQuantity)
      : Math.max(0, Number(product.totalQuantity || 0) - Number(product.soldQuantity || 0) - Number(product.lossQuantity || 0));

    if (qty > avail) {
      showToast(`Số lượng xử lý (${qty}) vượt quá tồn kho khả dụng (${avail}).`, "error");
      return;
    }

    setLossModal((prev) => ({ ...prev, submitting: true }));
    try {
      const pid = product._id || product.id || product.batchCode;
      const res = await api.post(`/product/${pid}/loss-dispose`, {
        action,
        quantity: qty,
        reason: reason.trim(),
        newQuality,
        newGrade,
      });
      showToast(res.data?.message || "Xử lý hàng hỏng thành công!", "success");
      setLossModal({ isOpen: false, submitting: false, product: null, action: "dispose", quantity: "", reason: "", newQuality: "medium", newGrade: "B" });
      loadData(page, limit, true);
    } catch (err) {
      showToast(err.response?.data?.message || "Lỗi khi xử lý hàng hỏng.", "error");
      setLossModal((prev) => ({ ...prev, submitting: false }));
    }
  };

  // Chuyển trạng thái chuỗi cung ứng (TC-PROD-002, TC-PROD-015)
  const handleOpenStatusModal = (item) => {
    const keys = LIFECYCLE_STAGES.map((s) => s.key);
    const currIdx = keys.indexOf(item.status);
    const nextKey = currIdx >= 0 && currIdx < keys.length - 1 ? keys[currIdx + 1] : "";

    setStatusModal({
      isOpen: true,
      submitting: false,
      product: item,
      nextStatus: nextKey,
      trackingCode: item.trackingCode || `TRACK-${Date.now().toString(36).toUpperCase()}`,
      handedOverBy: item.handedOverBy || "",
      handedOverTo: item.handedOverTo || "Đơn vị vận chuyển Cold-Chain Logistics",
      note: "",
    });
  };

  const submitStatusChange = async (e) => {
    e.preventDefault();
    const { product, nextStatus, trackingCode, handedOverBy, handedOverTo, note } = statusModal;
    if (!product || !nextStatus) return;

    setStatusModal((prev) => ({ ...prev, submitting: true }));
    try {
      const pid = product._id || product.id || product.batchCode;
      const res = await api.post(`/product/${pid}/change-status`, {
        status: nextStatus,
        trackingCode,
        handedOverBy,
        handedOverTo,
        note,
      });
      showToast(res.data?.message || "Cập nhật trạng thái thành công!", "success");
      setStatusModal({ isOpen: false, submitting: false, product: null, nextStatus: "", trackingCode: "", handedOverBy: "", handedOverTo: "", note: "" });
      loadData(page, limit, true);
    } catch (err) {
      showToast(err.response?.data?.message || "Lỗi khi chuyển trạng thái.", "error");
      setStatusModal((prev) => ({ ...prev, submitting: false }));
    }
  };

  const triggerDelete = (item) => {
    if (!isManagerOrHigher) {
      showToast("Chỉ Quản lý hoặc Quản trị viên mới có quyền xóa sản phẩm.", "error");
      return;
    }
    setDeleteConfirmModal({
      isOpen: true,
      item,
    });
  };

  const confirmDeleteProduct = async () => {
    const { item } = deleteConfirmModal;
    if (!item) return;

    setDeleteConfirmModal((prev) => ({ ...prev, isLoading: true }));
    try {
      await api.delete(`/product/${item._id}`);
      setItems((prev) => prev.filter((p) => (p._id || p.id) !== item._id));
      setTotalCount((prev) => Math.max(0, prev - 1));
      showToast(`Đã xóa lô sản phẩm "${item.name}".`, "success");
      setDeleteConfirmModal({ isOpen: false, isLoading: false, item: null });
      loadData(page, limit, true);
    } catch (err) {
      setDeleteConfirmModal((prev) => ({ ...prev, isLoading: false }));
      showToast(err.response?.data?.message || "Lỗi khi xóa sản phẩm.", "error");
    }
  };

  return (
    <div className="prod-page-container">
      {/* ── 1. HEADER BANNER ── */}
      <div className="prod-header-banner">
        <div className="prod-banner-left">
          <div className="prod-eyebrow">
            <span className="pulse-dot" />
            QUẢN LÝ SẢN PHẨM & CHUỖI CUNG ỨNG NÔNG NGHIỆP
          </div>
          <h1 className="prod-banner-title">Sản phẩm, Đóng gói & Chuỗi cung ứng</h1>
          <p className="prod-banner-desc">
            Quản trị vòng đời nông sản khép kín từ thu hoạch, đóng gói dán tem nhãn QR, giám sát nhiệt độ kho lạnh, điều phối xuất bán hàng đến bảo chứng toàn vẹn trên sổ cái Blockchain.
          </p>
        </div>
        <div className="prod-banner-actions">
          <button className="prod-btn-ghost" onClick={() => loadData(page, limit)} title="Làm mới">
            🔄 Làm mới
          </button>
          <button
            className="prod-btn-ghost"
            onClick={handleExportExcel}
            title="Tải báo cáo tồn kho thành phẩm dạng Excel (.xlsx)"
          >
            📊 Xuất Excel Báo Cáo
          </button>
          <button
            className="prod-btn-ghost"
            onClick={() => setIsScannerOpen(true)}
            title="Quét mã QR nông sản bằng camera"
          >
            📷 Quét QR Kho
          </button>
          {isManagerOrHigher && (
            <button
              className="prod-btn-primary"
              onClick={() => {
                setShowForm(!showForm);
                setEditingId(null);
                setForm(initialForm);
              }}
            >
              {showForm ? "✕ Đóng form" : "+ Nhập lô đóng gói mới"}
            </button>
          )}
        </div>
      </div>

      {/* Toast */}
      {message && (
        <div className={`toast-message ${messageType === "error" ? "toast-error" : ""}`}>
          {messageType === "error" ? "⚠️ " : "✅ "}
          {message}
        </div>
      )}

      {/* ── 2. EXECUTIVE KPI CARDS ── */}
      <div className="prod-kpi-grid">
        <div className="prod-kpi-card">
          <div className="prod-kpi-icon emerald">📦</div>
          <div className="prod-kpi-body">
            <span className="prod-kpi-label">Tồn kho khả dụng</span>
            <span className="prod-kpi-value">{stats.totalStock.toLocaleString()} kg/thùng</span>
            <span className="prod-kpi-sub">{totalCount} mặt hàng thành phẩm</span>
          </div>
        </div>

        <div className="prod-kpi-card">
          <div className="prod-kpi-icon blue">⭐</div>
          <div className="prod-kpi-body">
            <span className="prod-kpi-label">Đạt chuẩn cao cấp</span>
            <span className="prod-kpi-value">{stats.highQuality} lô</span>
            <span className="prod-kpi-sub">Hảo hạng (Loại A) & Loại 1</span>
          </div>
        </div>

        <div className="prod-kpi-card">
          <div className="prod-kpi-icon amber">⚠️</div>
          <div className="prod-kpi-body">
            <span className="prod-kpi-label">Cảnh báo sắp hết hàng</span>
            <span className="prod-kpi-value" style={{ color: stats.lowStockCount > 0 ? "#b45309" : "#0f172a" }}>
              {stats.lowStockCount} mặt hàng
            </span>
            <span className="prod-kpi-sub">Dưới ngưỡng tồn an toàn</span>
          </div>
        </div>

        <div className="prod-kpi-card">
          <div className="prod-kpi-icon rose">⏳</div>
          <div className="prod-kpi-body">
            <span className="prod-kpi-label">Cảnh báo cận date (≤3 ngày)</span>
            <span className="prod-kpi-value" style={{ color: stats.expiringSoonCount > 0 ? "#e11d48" : "#0f172a" }}>
              {stats.expiringSoonCount} lô
            </span>
            <span className="prod-kpi-sub">Cần ưu tiên xuất bán</span>
          </div>
        </div>
      </div>

      {/* ── 3. COLD STORAGE TEMPERATURE WIDGET (TC-PROD-014) ── */}
      <div className="prod-cold-storage-banner">
        <div className="cold-storage-info">
          <div className="cold-storage-icon">❄️</div>
          <div className="cold-storage-text">
            <h4>Giám sát nhiệt độ Kho bảo quản lạnh (Cold Storage)</h4>
            <p>
              Chuẩn nhiệt độ bảo quản VietGAP/GlobalGAP: <strong>8°C – 12°C</strong> • Cập nhật trực tiếp từ cảm biến IoT
            </p>
          </div>
        </div>

        <div className="cold-storage-action">
          {coldSensor.loading ? (
            <span className="cold-storage-badge no-data">Đang kiểm tra cảm biến...</span>
          ) : coldSensor.data && coldSensor.data.temperature !== undefined && coldSensor.data.temperature !== null ? (
            Number(coldSensor.data.temperature) >= 8 && Number(coldSensor.data.temperature) <= 12 ? (
              <span className="cold-storage-badge optimal">
                ✓ {coldSensor.data.temperature}°C — Đạt chuẩn bảo quản lạnh (8°C - 12°C)
              </span>
            ) : (
              <span className="cold-storage-badge warning">
                ⚠️ {coldSensor.data.temperature}°C — Cảnh báo ngoài dải nhiệt độ tối ưu
              </span>
            )
          ) : (
            <span className="cold-storage-badge no-data">
              Chưa có dữ liệu cảm biến
            </span>
          )}
        </div>
      </div>

      {/* ── 4. TABS ĐIỀU HƯỚNG ── */}
      <div className="prod-tabs-nav">
        <button
          type="button"
          className={`prod-tab-btn ${activeTab === "products" ? "active" : ""}`}
          onClick={() => setActiveTab("products")}
        >
          📦 Danh mục Lô sản phẩm
          <span className="prod-tab-badge">{totalCount}</span>
        </button>

        <button
          type="button"
          className={`prod-tab-btn ${activeTab === "inventory" ? "active" : ""}`}
          onClick={() => setActiveTab("inventory")}
        >
          🏬 Tồn kho thành phẩm
          {stats.lowStockCount > 0 && (
            <span className="prod-tab-badge" style={{ background: "#ef4444", color: "#fff" }}>
              {stats.lowStockCount}
            </span>
          )}
        </button>

        <button
          type="button"
          className={`prod-tab-btn ${activeTab === "logs" ? "active" : ""}`}
          onClick={() => setActiveTab("logs")}
        >
          📋 Nhật ký Xuất bán & Hao hụt
        </button>
      </div>

      {/* ── 5. BỘ LỌC PHÂN CẤP & TÌM KIẾM (CASCADING FILTER & SEARCH - TC-PROD-019) ── */}
      <CascadingFilterBar
        filters={cascadeFilters}
        options={{
          greenhouses,
          cropCycles,
          crops,
        }}
        cascadeState={cascadeState}
        showGreenhouse={true}
        showCropCycle={true}
        showCrop={true}
        extraFilters={
          <>
            <div className="cascading-filter-item">
              <label htmlFor="prod-quality-select">⭐ Chất lượng</label>
              <select
                id="prod-quality-select"
                className="cascading-filter-select"
                value={qualityFilter}
                onChange={(e) => {
                  setQualityFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="all">Tất cả chất lượng ({totalCount})</option>
                <option value="excellent">⭐ Xuất sắc (Loại A)</option>
                <option value="good">✓ Tốt (Loại 1)</option>
                <option value="average">Trung bình (Loại 2)</option>
                <option value="poor">Hàng loại</option>
              </select>
            </div>

            <div className="cascading-filter-item">
              <label htmlFor="prod-status-select">📦 Tình trạng kho</label>
              <select
                id="prod-status-select"
                className="cascading-filter-select"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="all">Tất cả trạng thái</option>
                <option value="harvested">Thu hoạch</option>
                <option value="processing">Sơ chế</option>
                <option value="packaged">Đã đóng gói</option>
                <option value="in_storage">Lưu kho</option>
                <option value="handed_over">Bàn giao</option>
                <option value="shipped">Đang vận chuyển</option>
                <option value="delivered">Đã giao hàng</option>
              </select>
            </div>

            <div className="cascading-filter-item" style={{ flex: "2 1 240px" }}>
              <label htmlFor="prod-search-input">🔍 Tìm kiếm theo SKU / Tên / Mã lô</label>
              <input
                id="prod-search-input"
                type="text"
                className="cascading-filter-select"
                placeholder="Tìm SKU, tên nông sản, BATCH-..., mã thu hoạch..."
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setPage(1);
                }}
              />
            </div>

            {/* TC-PROD-019: Nút "Xóa tất cả" */}
            <div
              className="cascading-filter-item cascading-filter-item-auto"
              style={{ alignSelf: "flex-end", flex: "0 0 auto", minWidth: "auto" }}
            >
              <button
                type="button"
                className="prod-btn-clear-filter btn-reset-filter"
                onClick={handleClearAllFilters}
                title="Xóa tất cả bộ lọc và từ khóa tìm kiếm"
              >
                <RotateCcw size={14} aria-hidden="true" />
                <span>Đặt lại bộ lọc</span>
              </button>
            </div>
          </>
        }
      />

      {/* ── 6. FORM NHẬP / CẬP NHẬT SẢN PHẨM (MODAL) (TC-PROD-007, TC-PROD-008) ── */}
      {showForm && (
        <div
          className="prod-form-modal-overlay"
          onClick={() => {
            setShowForm(false);
            setEditingId(null);
          }}
        >
          <form
            className="prod-batch-modal-card"
            onSubmit={handleSubmit}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="agri-form-header">
            <div className="agri-header-info">
              <div className="agri-header-icon">📦</div>
              <div className="agri-header-text">
                <h2>{editingId ? "Cập Nhật Thông Tin Lô Nông Sản" : "Nhập Lô Nông Sản Thu Hoạch & Đóng Gói Mới"}</h2>
                <p>Khởi tạo dữ liệu phả hệ chuỗi cung ứng, tự động tính toán mã băm Blockchain và sinh tem nhãn QR</p>
              </div>
            </div>
            <button
              type="button"
              className="btn-close-circle"
              onClick={() => {
                setShowForm(false);
                setEditingId(null);
              }}
            >
              ✕
            </button>
          </div>

          <div className="agri-form-body">
            {/* ── KHỐI 1: NGUỒN GỐC & LIÊN KẾT MÙA VỤ ── */}
            <div className="agri-section-card">
              <div className="section-card-title">
                <div className="section-title-left">
                  <span>🌾</span> 1. Nguồn gốc & Liên kết mùa vụ
                </div>
              </div>

              <div className="prod-form-grid-3">
                <div className="agri-field">
                  <label className="agri-label">Vụ trồng liên quan</label>
                  <select
                    className="agri-select"
                    name="cropCycle"
                    value={form.cropCycle}
                    onChange={handleCropCycleChange}
                  >
                    <option value="">-- Thu hoạch tự do (Không liên kết vụ) --</option>
                    {cropCycles.map((c) => (
                      <option key={c._id || c.id} value={c._id || c.id}>
                        {c.cycleCode} - {c.name} {c.crop?.name ? `(${c.crop.name})` : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="agri-field">
                  <label className="agri-label">Tên nông sản <span className="agri-required">*</span></label>
                  <input
                    className="agri-input"
                    name="name"
                    value={form.name}
                    onChange={updateForm}
                    placeholder="VD: Cà chua bi Cherry, Dưa leo Baby..."
                    required
                  />
                </div>

                <div className="agri-field">
                  <label className="agri-label">Mã SKU sản phẩm</label>
                  <input
                    className="agri-input"
                    name="sku"
                    value={form.sku}
                    onChange={updateForm}
                    placeholder="VD: SKU-TOM-01 (để trống tự sinh)"
                  />
                </div>
              </div>

              {activeCycle && (
                <div style={{
                  margin: "12px 0 6px 0",
                  padding: "12px 16px",
                  background: "#f0fdf4",
                  border: "1px solid #86efac",
                  borderRadius: "8px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "8px"
                }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "6px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", color: "#166534", fontWeight: 700, fontSize: "13px" }}>
                      <span>✨</span>
                      <span>ĐÃ TỰ ĐỒNG BỘ THEO VỤ: <strong>{activeCycle.name}</strong> ({activeCycle.cycleCode})</span>
                    </div>
                  </div>

                  {Array.isArray(activeCycle.harvestBatches) && activeCycle.harvestBatches.length > 0 && (
                    <div style={{ marginTop: "10px", paddingTop: "10px", borderTop: "1px dashed #86efac" }}>
                      <div className="prod-form-grid-2">
                        <div className="agri-field">
                          <label className="agri-label">Đợt thu hoạch nguồn (Harvest Batch)</label>
                          <select
                            className="agri-select"
                            name="harvestBatchId"
                            value={form.harvestBatchId || ""}
                            onChange={(e) => {
                              const bId = e.target.value;
                              const found = activeCycle.harvestBatches?.find((b) => (b.batchId === bId || b._id === bId));
                              if (found) {
                                const avail = Math.max(0, (Number(found.netYield) || Number(found.totalYield) || 0) - (Number(found.packagedQuantity) || 0));
                                setForm((prev) => ({
                                  ...prev,
                                  harvestBatchId: bId,
                                  harvestDate: found.harvestDate ? found.harvestDate.slice(0, 10) : prev.harvestDate,
                                  totalQuantity: avail > 0 ? String(avail) : prev.totalQuantity,
                                  grade: found.grade || prev.grade || "A",
                                }));
                              } else {
                                setForm((prev) => ({ ...prev, harvestBatchId: "" }));
                              }
                            }}
                          >
                            <option value="">-- Đóng gói chung từ toàn vụ --</option>
                            {activeCycle.harvestBatches
                              .filter((b) => b.status !== "CANCELLED")
                              .map((b) => {
                                const avail = Math.max(0, (Number(b.netYield) || Number(b.totalYield) || 0) - (Number(b.packagedQuantity) || 0));
                                return (
                                  <option key={b.batchId} value={b.batchId}>
                                    {b.batchCode || b.batchId} ({b.harvestDate}) — Tịnh: {b.netYield} kg (Khả dụng: {avail} kg)
                                  </option>
                                );
                              })}
                          </select>
                        </div>

                        <div className="agri-field">
                          <label className="agri-label">Phẩm cấp đóng gói</label>
                          <select
                            className="agri-select"
                            name="grade"
                            value={form.grade || ""}
                            onChange={updateForm}
                          >
                            <option value="">-- Tiêu chuẩn thương phẩm --</option>
                            <option value="A">Hạng A - Loại 1 (Siêu thị cao cấp)</option>
                            <option value="B">Hạng B - Loại 2 (Bán lẻ thông thường)</option>
                            <option value="C">Hạng C - Loại 3 (Chợ đầu mối / Chế biến)</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* ── KHỐI 2: ĐÓNG GÓI, HẠN DÙNG, GIÁ VÀ TỒN KHO ── */}
            <div className="agri-section-card">
              <div className="section-card-title">
                <div className="section-title-left">
                  <span>⚖️</span> 2. Định lượng đóng gói, Hạn dùng & Giá bán niêm yết
                </div>
              </div>

              {/* Hàng 1: Sản lượng, Đơn vị, Giá niêm yết, Ngưỡng cảnh báo tồn */}
              <div className="prod-form-grid-3">
                <div className="agri-field">
                  <label className="agri-label">Sản lượng đóng gói <span className="agri-required">*</span></label>
                  <input
                    className="agri-input"
                    name="totalQuantity"
                    type="number"
                    min="0.1"
                    step="0.1"
                    value={form.totalQuantity}
                    onChange={updateForm}
                    placeholder="VD: 50"
                    required
                  />
                </div>

                <div className="agri-field">
                  <label className="agri-label">Đơn vị đóng gói</label>
                  <select className="agri-select" name="unit" value={form.unit} onChange={updateForm}>
                    <option value="thung">Thùng</option>
                    <option value="hop">Hộp</option>
                    <option value="khay">Khay</option>
                    <option value="kg">kg (Kilogram)</option>
                    <option value="bundle">Bó</option>
                    <option value="piece">Quả / Trái</option>
                  </select>
                </div>

                <div className="agri-field">
                  <label className="agri-label">Giá bán niêm yết (VNĐ) <span className="agri-required">*</span></label>
                  <input
                    className="agri-input"
                    name="price"
                    type="number"
                    min="0"
                    step="1000"
                    value={form.price}
                    onChange={updateForm}
                    placeholder="VD: 25000"
                    required
                  />
                </div>
              </div>

              {/* Hàng 2: Ngày đóng gói, Hạn sử dụng (TC-PROD-007), Ngưỡng tồn tối thiểu */}
              <div className="prod-form-grid-3" style={{ marginTop: "12px" }}>
                <div className="agri-field">
                  <label className="agri-label">Ngày đóng gói <span className="agri-required">*</span></label>
                  <input
                    className="agri-input"
                    name="packagingDate"
                    type="date"
                    value={form.packagingDate}
                    onChange={updateForm}
                    required
                  />
                </div>

                <div className="agri-field">
                  <label className="agri-label">
                    Hạn sử dụng (HSD) <span className="agri-required">*</span>
                  </label>
                  <input
                    className="agri-input"
                    name="expiryDate"
                    type="date"
                    value={form.expiryDate}
                    onChange={updateForm}
                    required
                  />
                  <small style={{ color: "#059669", fontSize: "11px", marginTop: "4px" }}>
                    ℹ️ HSD phải sau ngày đóng gói ít nhất 1 ngày (TC-PROD-007)
                  </small>
                </div>

                <div className="agri-field">
                  <label className="agri-label">Ngưỡng cảnh báo tồn tối thiểu</label>
                  <input
                    className="agri-input"
                    name="minStockThreshold"
                    type="number"
                    min="1"
                    value={form.minStockThreshold}
                    onChange={updateForm}
                    placeholder="10"
                  />
                </div>
              </div>

              {/* Hàng 3: Đánh giá chất lượng & Trạng thái chuỗi cung ứng */}
              <div className="prod-form-grid-2" style={{ marginTop: "12px" }}>
                <div className="agri-field">
                  <label className="agri-label">Chất lượng kiểm định</label>
                  <select className="agri-select" name="qualityStatus" value={form.qualityStatus} onChange={updateForm}>
                    <option value="excellent">⭐ Xuất sắc (Loại A)</option>
                    <option value="good">✓ Tốt (Loại 1)</option>
                    <option value="average">Trung bình (Loại 2)</option>
                    <option value="poor">Hàng loại</option>
                  </select>
                </div>

                <div className="agri-field">
                  <label className="agri-label">Giai đoạn chuỗi cung ứng</label>
                  <select className="agri-select" name="status" value={form.status} onChange={updateForm}>
                    <option value="processing">⏳ Sơ chế / Phân loại</option>
                    <option value="packaged">📦 Đã đóng gói chuẩn</option>
                    <option value="in_storage">🏬 Lưu kho lạnh</option>
                    <option value="handed_over">🤝 Đã bàn giao vận chuyển</option>
                    <option value="shipped">🚚 Đang vận chuyển phân phối</option>
                    <option value="delivered">✅ Đã giao hàng đến điểm bán</option>
                  </select>
                </div>
              </div>

              {/* Ghi chú */}
              <div className="agri-field" style={{ marginTop: "12px" }}>
                <label className="agri-label">Ghi chú kiểm định & Bảo quản</label>
                <textarea
                  className="agri-input prod-notes-textarea"
                  name="notes"
                  value={form.notes}
                  onChange={updateForm}
                  placeholder="Ghi chú điều kiện bảo quản mát 8-12°C, tiêu chuẩn bao bì..."
                  rows={2}
                />
              </div>
            </div>
          </div>

          <div className="agri-form-footer">
            <button
              type="button"
              className="btn-ghost"
              onClick={() => {
                setShowForm(false);
                setEditingId(null);
              }}
            >
              Hủy bỏ
            </button>
            <LoadingButton
              type="submit"
              variant="primary"
              loading={saving}
              loadingText="Đang lưu sản phẩm..."
              icon="✓"
            >
              {editingId ? "Cập nhật Sản Phẩm" : "Lưu Lô Sản Phẩm"}
            </LoadingButton>
          </div>
        </form>
        </div>
      )}

      {/* ── 7. VIEW 1: PRODUCT CARDS GRID (DANH MỤC LÔ NÔNG SẢN) ── */}
      {activeTab === "products" && (
        <div className="prod-grid">
          {items.map((item) => {
            const avail = item.availableQuantity !== undefined
              ? Number(item.availableQuantity)
              : Math.max(0, Number(item.totalQuantity || 0) - Number(item.soldQuantity || 0) - Number(item.lossQuantity || 0));

            return (
              <div
                key={item._id}
                className="prod-card"
                onClick={() => setSelectedProductDetail(item)}
                title="Nhấn để xem chi tiết đầy đủ lô sản phẩm"
              >
                <div className="prod-image-wrap">
                  {item.image ? (
                    <img src={item.image} alt={item.name} className="prod-img" />
                  ) : (
                    <div className="prod-no-img">
                      <span>🌿</span>
                      <span style={{ fontSize: "12px", fontWeight: 600 }}>Nông sản VietGAP</span>
                    </div>
                  )}

                  {/* FLOATING QR CODE BADGE */}
                  <div
                    className="prod-floating-qr"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedProductForQR(item);
                    }}
                    title="Nhấn để phóng to & in tem nhãn QR"
                  >
                    {item.qrCode && typeof item.qrCode === "string" && item.qrCode.startsWith("data:image/") ? (
                      <img
                        src={item.qrCode}
                        alt="QR"
                        className="prod-floating-qr-img"
                        onError={(e) => {
                          e.target.style.display = "none";
                        }}
                      />
                    ) : (
                      <QRCodeSVG
                        value={
                          typeof item.qrCode === "string" && item.qrCode.startsWith("http")
                            ? item.qrCode
                            : `${window.location.origin}/traceability?code=${encodeURIComponent(item.batchCode || item._id)}`
                        }
                        size={44}
                        level="M"
                        style={{ display: "block", borderRadius: "4px" }}
                      />
                    )}
                  </div>

                  <div className="prod-detail-hint-badge">
                    <span>👁️ Xem chi tiết</span>
                  </div>
                </div>

                <div className="prod-card-body">
                  <div className="prod-card-header">
                    <span className="prod-batch-pill">🏷️ {item.sku || item.batchCode || "CHƯA ĐẶT MÃ"}</span>
                    <span className={`prod-quality-pill ${item.qualityStatus || "good"}`}>
                      {item.qualityStatus === "excellent"
                        ? "⭐ Hảo hạng"
                        : item.qualityStatus === "good"
                        ? "✓ Loại 1"
                        : "Đạt chuẩn"}
                    </span>
                  </div>

                  <h3 className="prod-title">{item.name}</h3>

                  <div className="prod-meta-box">
                    <div className="prod-meta-row">
                      <span>📦 Tồn khả dụng:</span>
                      <strong style={{ color: avail <= 0 ? "#ef4444" : "#0284c7" }}>
                        {avail} {item.unit || "thùng"}
                      </strong>
                    </div>

                    <div className="prod-meta-row">
                      <span>💰 Giá niêm yết:</span>
                      <strong style={{ color: "#059669" }}>
                        {item.price !== undefined ? `${Number(item.price).toLocaleString("vi-VN")} đ` : "25.000 đ"}
                      </strong>
                    </div>

                    <div className="prod-meta-row">
                      <span>📅 Ngày đóng gói:</span>
                      <strong>
                        {item.packagingDate
                          ? new Date(item.packagingDate).toLocaleDateString("vi-VN")
                          : "Chưa cập nhật"}
                      </strong>
                    </div>

                    {item.expiryDate && (
                      <div className="prod-meta-row">
                        <span>⏳ Hạn sử dụng:</span>
                        <strong style={{ color: "#d97706" }}>
                          {new Date(item.expiryDate).toLocaleDateString("vi-VN")}
                        </strong>
                      </div>
                    )}
                  </div>

                  {item.blockchain?.dataHash && (
                    <div className="prod-blockchain-box" title={item.blockchain.dataHash}>
                      <span>🔗 Blockchain Hash:</span>
                      <strong style={{ fontFamily: "monospace", fontSize: "11px" }}>
                        {item.blockchain.dataHash.slice(0, 16)}...
                      </strong>
                    </div>
                  )}
                </div>

                <div className="prod-card-footer">
                  <div style={{ display: "flex", gap: "6px" }}>
                    <Link
                      to={`/trace/${encodeURIComponent(item.batchCode || item._id)}`}
                      className="btn-crop-action"
                      onClick={(e) => e.stopPropagation()}
                    >
                      🔍 Truy xuất
                    </Link>
                    <button
                      type="button"
                      className="btn-crop-action"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedProductForQR(item);
                      }}
                      title="In tem QR"
                    >
                      📱 Tem QR
                    </button>
                  </div>

                  {isManagerOrHigher && (
                    <div style={{ display: "flex", gap: "6px" }}>
                      <button
                        type="button"
                        className="btn-crop-action"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenExportModal(item);
                        }}
                        title="Xuất bán hàng"
                      >
                        📤 Xuất
                      </button>
                      <button
                        type="button"
                        className="btn-crop-action"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleEdit(item);
                        }}
                        title="Sửa thông tin"
                      >
                        ✏️
                      </button>
                      <button
                        type="button"
                        className="btn-crop-action btn-crop-delete"
                        onClick={(e) => {
                          e.stopPropagation();
                          triggerDelete(item);
                        }}
                        title="Xóa lô sản phẩm"
                      >
                        🗑️
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {items.length === 0 && (
            <div style={{ gridColumn: "1 / -1" }}>
              <div className="care-empty-state">
                <div className="care-empty-icon">📦</div>
                <h3 className="care-empty-title">Không tìm thấy lô sản phẩm nào</h3>
                <p className="care-empty-desc">
                  {searchTerm || qualityFilter !== "all" || statusFilter !== "all"
                    ? "Không có sản phẩm nào khớp với bộ lọc."
                    : "Kho sản phẩm hiện đang trống. Bấm nút '+ Nhập lô đóng gói mới' để tạo lô hàng."}
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── 8. VIEW 2: INVENTORY TABLE (TỒN KHO THÀNH PHẨM - TC-PROD-009, TC-PROD-012) ── */}
      {activeTab === "inventory" && (
        <div className="prod-inventory-card">
          <div className="prod-inventory-header">
            <div>
              <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 700, color: "#0f172a" }}>
                Bảng Quản Trị Tồn Kho Thành Phẩm
              </h3>
              <p style={{ margin: "2px 0 0", fontSize: "13px", color: "#64748b" }}>
                Tồn khả dụng = Nhập đóng gói - Đã xuất bán - Hao hụt tiêu hủy • Cảnh báo tự động hạn sử dụng & tồn an toàn
              </p>
            </div>
            <button
              type="button"
              className="prod-btn-primary"
              onClick={handleExportExcel}
            >
              📥 Xuất báo cáo tồn kho (Excel)
            </button>
          </div>

          <div className="prod-inv-table-wrap">
            <table className="prod-inv-table">
              <thead>
                <tr>
                  <th>SKU</th>
                  <th>Tên sản phẩm</th>
                  <th>Đơn vị</th>
                  <th>Nhập đóng gói</th>
                  <th>Đã xuất bán</th>
                  <th>Hao hụt / Hạ cấp</th>
                  <th>Tồn khả dụng</th>
                  <th>Cảnh báo tồn kho</th>
                  <th>Hạn sử dụng</th>
                  <th>Cảnh báo HSD</th>
                  <th style={{ textAlign: "center" }}>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => {
                  const total = Number(item.totalQuantity || 0);
                  const sold = Number(item.soldQuantity || 0);
                  const loss = Number(item.lossQuantity || 0);
                  const avail = item.availableQuantity !== undefined
                    ? Number(item.availableQuantity)
                    : Math.max(0, total - sold - loss);
                  const minThresh = Number(item.minStockThreshold || 10);

                  // Cảnh báo hạn sử dụng (TC-PROD-012)
                  let expBadge = null;
                  if (item.expiryDate) {
                    const today = new Date();
                    today.setHours(0, 0, 0, 0);
                    const exp = new Date(item.expiryDate);
                    exp.setHours(0, 0, 0, 0);
                    const diffDays = Math.round((exp - today) / (1000 * 60 * 60 * 24));

                    if (diffDays < 0) {
                      expBadge = <span className="exp-badge-danger">🚨 Đã hết hạn</span>;
                    } else if (diffDays <= 3) {
                      expBadge = <span className="exp-badge-warning">⏳ Hết hạn sau {diffDays} ngày</span>;
                    } else {
                      expBadge = <span style={{ color: "#059669", fontSize: "12px" }}>Còn {diffDays} ngày</span>;
                    }
                  } else {
                    expBadge = <span style={{ color: "#94a3b8", fontSize: "12px" }}>Chưa thiết lập</span>;
                  }

                  return (
                    <tr key={item._id}>
                      <td style={{ fontFamily: "monospace", fontWeight: 700 }}>
                        {item.sku || item.batchCode || "--"}
                      </td>
                      <td>
                        <strong>{item.name}</strong>
                      </td>
                      <td>{item.unit || "thùng"}</td>
                      <td>{total}</td>
                      <td style={{ color: "#7e22ce", fontWeight: 600 }}>{sold}</td>
                      <td style={{ color: "#e11d48", fontWeight: 600 }}>{loss}</td>
                      <td>
                        <strong style={{ fontSize: "15px", color: avail <= 0 ? "#ef4444" : "#0284c7" }}>
                          {avail}
                        </strong>
                      </td>
                      <td>
                        {avail <= 0 ? (
                          <span className="stock-badge-out">Hết hàng</span>
                        ) : avail < minThresh ? (
                          <span className="stock-badge-low">
                            ⚠️ Sắp hết hàng (&lt;{minThresh} {item.unit || "thùng"})
                          </span>
                        ) : (
                          <span className="stock-badge-ok">Đủ tồn kho</span>
                        )}
                      </td>
                      <td>
                        {item.expiryDate ? new Date(item.expiryDate).toLocaleDateString("vi-VN") : "--"}
                      </td>
                      <td>{expBadge}</td>
                      <td>
                        <div style={{ display: "flex", gap: "6px", justifyContent: "center" }}>
                          {isManagerOrHigher ? (
                            <>
                              <button
                                type="button"
                                className="btn-crop-action"
                                style={{ background: "#dcfce7", color: "#15803d", borderColor: "#86efac" }}
                                onClick={() => handleOpenExportModal(item)}
                                title="Xuất kho bán hàng"
                              >
                                📤 Xuất bán
                              </button>
                              <button
                                type="button"
                                className="btn-crop-action"
                                style={{ background: "#fee2e2", color: "#b91c1c", borderColor: "#fca5a5" }}
                                onClick={() => handleOpenLossModal(item)}
                                title="Tiêu hủy / Hạ cấp hàng hỏng"
                              >
                                ⚠️ Hạ cấp / Hủy
                              </button>
                              <button
                                type="button"
                                className="btn-crop-action"
                                onClick={() => handleOpenStatusModal(item)}
                                title="Chuyển trạng thái chuỗi cung ứng"
                              >
                                🔄 Chuyển bước
                              </button>
                            </>
                          ) : (
                            <span style={{ fontSize: "12px", color: "#64748b", padding: "4px 8px" }}>
                              {item.status || "Chỉ xem"}
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}

                {items.length === 0 && (
                  <tr>
                    <td colSpan={11} style={{ textAlign: "center", padding: "40px", color: "#64748b" }}>
                      Không có sản phẩm nào trong kho thành phẩm.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── 9. VIEW 3: LOGS VIEW (NHẬT KÝ XUẤT BÁN & HAO HỤT) ── */}
      {activeTab === "logs" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
          {/* Bảng Nhật ký xuất bán */}
          <div className="prod-inventory-card">
            <div className="prod-inventory-header">
              <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 700, color: "#0f172a" }}>
                📜 Lịch sử Phiếu Xuất Bán Hàng (Sale Export Logs)
              </h3>
            </div>
            <div className="prod-inv-table-wrap">
              <table className="prod-inv-table">
                <thead>
                  <tr>
                    <th>Mã phiếu xuất</th>
                    <th>Sản phẩm</th>
                    <th>Số lượng xuất</th>
                    <th>Khách hàng</th>
                    <th>Thời gian xuất</th>
                    <th>Người thực hiện</th>
                    <th>Ghi chú</th>
                  </tr>
                </thead>
                <tbody>
                  {items.flatMap((item) =>
                    (item.exportLogs || []).map((log, idx) => (
                      <tr key={`${item._id}-${idx}`}>
                        <td style={{ fontFamily: "monospace", fontWeight: 700, color: "#047857" }}>
                          {log.exportCode}
                        </td>
                        <td><strong>{item.name}</strong> ({item.sku || item.batchCode})</td>
                        <td>
                          <strong style={{ color: "#7e22ce" }}>
                            {log.quantity} {item.unit || "thùng"}
                          </strong>
                        </td>
                        <td>{log.customer}</td>
                        <td>{log.exportedAt ? new Date(log.exportedAt).toLocaleString("vi-VN") : "--"}</td>
                        <td>{log.exportedByName || "Nhân viên kho"}</td>
                        <td>{log.note || "--"}</td>
                      </tr>
                    ))
                  )}
                  {items.every((it) => !it.exportLogs || it.exportLogs.length === 0) && (
                    <tr>
                      <td colSpan={7} style={{ textAlign: "center", padding: "30px", color: "#64748b" }}>
                        Chưa có giao dịch xuất bán hàng nào được ghi nhận.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Bảng Nhật ký tiêu hủy & hạ cấp */}
          <div className="prod-inventory-card">
            <div className="prod-inventory-header">
              <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 700, color: "#0f172a" }}>
                ⚠️ Lịch sử Tiêu Hủy & Hạ Cấp Hàng Hỏng (Loss & Downgrade Logs)
              </h3>
            </div>
            <div className="prod-inv-table-wrap">
              <table className="prod-inv-table">
                <thead>
                  <tr>
                    <th>Sản phẩm</th>
                    <th>Hành động</th>
                    <th>Số lượng</th>
                    <th>Lý do bắt buộc</th>
                    <th>Thời gian ghi nhận</th>
                    <th>Người thực hiện</th>
                  </tr>
                </thead>
                <tbody>
                  {items.flatMap((item) =>
                    (item.lossLogs || []).map((log, idx) => (
                      <tr key={`${item._id}-loss-${idx}`}>
                        <td><strong>{item.name}</strong></td>
                        <td>
                          {log.action === "dispose" ? (
                            <span style={{ color: "#b91c1c", fontWeight: 700 }}>🗑️ Tiêu hủy</span>
                          ) : (
                            <span style={{ color: "#b45309", fontWeight: 700 }}>
                              📉 Hạ cấp ({log.newQuality || "Loại 2"})
                            </span>
                          )}
                        </td>
                        <td>
                          <strong>{log.quantity} {item.unit || "thùng"}</strong>
                        </td>
                        <td style={{ color: "#334155" }}>{log.reason}</td>
                        <td>{log.loggedAt ? new Date(log.loggedAt).toLocaleString("vi-VN") : "--"}</td>
                        <td>{log.loggedByName || "Nhân viên kho"}</td>
                      </tr>
                    ))
                  )}
                  {items.every((it) => !it.lossLogs || it.lossLogs.length === 0) && (
                    <tr>
                      <td colSpan={6} style={{ textAlign: "center", padding: "30px", color: "#64748b" }}>
                        Chưa có bản ghi tiêu hủy hoặc hạ cấp hàng hỏng nào.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ── 10. PAGINATION BAR ── */}
      {totalCount > 0 && (
        <div className="prod-pagination-container">
          <div className="prod-pagination-info">
            Hiển thị <strong>{items.length}</strong> / <strong>{totalCount}</strong> lô sản phẩm • Trang <strong>{page}</strong> / <strong>{totalPages}</strong>
          </div>

          <div className="prod-pagination-controls">
            <button
              type="button"
              className="prod-page-btn prod-page-nav"
              disabled={page <= 1}
              onClick={() => setPage((prev) => Math.max(1, prev - 1))}
              title="Về trang trước"
            >
              ← Trang trước
            </button>

            <div className="prod-page-numbers">
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
                <button
                  key={p}
                  type="button"
                  className={`prod-page-btn ${p === page ? "active" : ""}`}
                  onClick={() => setPage(p)}
                  title={`Trang ${p}`}
                >
                  {p}
                </button>
              ))}
            </div>

            <button
              type="button"
              className="prod-page-btn prod-page-nav"
              disabled={page >= totalPages}
              onClick={() => setPage((prev) => Math.min(totalPages, prev + 1))}
              title="Sang trang sau"
            >
              Trang sau →
            </button>
          </div>

          <div className="prod-pagination-limit">
            <span>Hiển thị:</span>
            <select
              className="prod-limit-select"
              value={limit}
              onChange={(e) => {
                setLimit(Number(e.target.value));
                setPage(1);
              }}
            >
              <option value={8}>8 lô/trang (Chuẩn 2 hàng)</option>
              <option value={12}>12 lô/trang (Chuẩn 3 hàng)</option>
              <option value={16}>16 lô/trang (4 hàng)</option>
              <option value={24}>24 lô/trang</option>
            </select>
          </div>
        </div>
      )}

      {/* ── 11. MODAL XUẤT BÁN HÀNG (TC-PROD-010, TC-PROD-011) ── */}
      {exportModal.isOpen && exportModal.product && (
        <div className="prod-action-modal-overlay" onClick={() => setExportModal((p) => ({ ...p, isOpen: false }))}>
          <div className="prod-action-modal-card" onClick={(e) => e.stopPropagation()}>
            <form onSubmit={submitExportSale}>
              <div className="prod-action-modal-header">
                <h3>📤 Tạo Phiếu Xuất Kho Bán Hàng</h3>
                <button type="button" className="btn-close-circle" onClick={() => setExportModal((p) => ({ ...p, isOpen: false }))}>
                  ✕
                </button>
              </div>

              <div className="prod-action-modal-body">
                <div style={{ background: "#f0fdf4", border: "1px solid #86efac", borderRadius: "10px", padding: "12px 16px" }}>
                  <div style={{ fontSize: "14px", fontWeight: 700, color: "#166534" }}>
                    {exportModal.product.name} ({exportModal.product.sku || exportModal.product.batchCode})
                  </div>
                  <div style={{ fontSize: "13px", color: "#15803d", marginTop: "4px" }}>
                    Tồn kho khả dụng hiện tại: <strong>{exportModal.product.availableQuantity} {exportModal.product.unit || "thùng"}</strong>
                  </div>
                </div>

                <div className="agri-field">
                  <label className="agri-label">Số lượng xuất <span className="agri-required">*</span></label>
                  <input
                    className="agri-input"
                    type="number"
                    step="0.1"
                    min="0.1"
                    value={exportModal.quantity}
                    onChange={(e) => setExportModal((p) => ({ ...p, quantity: e.target.value }))}
                    placeholder={`Nhập số lượng xuất (tối đa ${exportModal.product.availableQuantity})`}
                    required
                  />
                </div>

                <div className="agri-field">
                  <label className="agri-label">Tên khách hàng / Đơn vị mua <span className="agri-required">*</span></label>
                  <input
                    className="agri-input"
                    value={exportModal.customer}
                    onChange={(e) => setExportModal((p) => ({ ...p, customer: e.target.value }))}
                    placeholder="VD: Hệ thống WinMart, Co.opmart..."
                    required
                  />
                </div>

                <div className="agri-field">
                  <label className="agri-label">Ghi chú xuất kho</label>
                  <textarea
                    className="agri-input"
                    rows={2}
                    value={exportModal.note}
                    onChange={(e) => setExportModal((p) => ({ ...p, note: e.target.value }))}
                    placeholder="Ghi chú giao hàng, số hợp đồng..."
                  />
                </div>
              </div>

              <div className="prod-action-modal-footer">
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => setExportModal((p) => ({ ...p, isOpen: false }))}
                >
                  Hủy
                </button>
                <LoadingButton
                  type="submit"
                  variant="primary"
                  loading={exportModal.submitting}
                  loadingText="Đang xuất kho..."
                  icon="📤"
                >
                  Xác nhận Xuất kho
                </LoadingButton>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── 12. MODAL XỬ LÝ HÀNG HỎNG / HẠ CẤP (TC-PROD-013) ── */}
      {lossModal.isOpen && lossModal.product && (
        <div className="prod-action-modal-overlay" onClick={() => setLossModal((p) => ({ ...p, isOpen: false }))}>
          <div className="prod-action-modal-card" onClick={(e) => e.stopPropagation()}>
            <form onSubmit={submitLossDispose}>
              <div className="prod-action-modal-header">
                <h3>⚠️ Xử Lý Hàng Hỏng / Hạ Cấp Nông Sản</h3>
                <button type="button" className="btn-close-circle" onClick={() => setLossModal((p) => ({ ...p, isOpen: false }))}>
                  ✕
                </button>
              </div>

              <div className="prod-action-modal-body">
                <div style={{ background: "#fef2f2", border: "1px solid #fca5a5", borderRadius: "10px", padding: "12px 16px" }}>
                  <div style={{ fontSize: "14px", fontWeight: 700, color: "#991b1b" }}>
                    {lossModal.product.name} ({lossModal.product.sku || lossModal.product.batchCode})
                  </div>
                  <div style={{ fontSize: "13px", color: "#b91c1c", marginTop: "4px" }}>
                    Tồn kho khả dụng: <strong>{lossModal.product.availableQuantity} {lossModal.product.unit || "thùng"}</strong>
                  </div>
                </div>

                <div className="agri-field">
                  <label className="agri-label">Hành động xử lý</label>
                  <div style={{ display: "flex", gap: "16px", marginTop: "4px" }}>
                    <label style={{ display: "flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
                      <input
                        type="radio"
                        name="lossAction"
                        value="dispose"
                        checked={lossModal.action === "dispose"}
                        onChange={() => setLossModal((p) => ({ ...p, action: "dispose" }))}
                      />
                      <span>🗑️ Tiêu hủy hoàn toàn</span>
                    </label>
                    <label style={{ display: "flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
                      <input
                        type="radio"
                        name="lossAction"
                        value="downgrade"
                        checked={lossModal.action === "downgrade"}
                        onChange={() => setLossModal((p) => ({ ...p, action: "downgrade" }))}
                      />
                      <span>📉 Hạ cấp chất lượng</span>
                    </label>
                  </div>
                </div>

                <div className="agri-field">
                  <label className="agri-label">Số lượng xử lý <span className="agri-required">*</span></label>
                  <input
                    className="agri-input"
                    type="number"
                    step="0.1"
                    min="0.1"
                    value={lossModal.quantity}
                    onChange={(e) => setLossModal((p) => ({ ...p, quantity: e.target.value }))}
                    placeholder="Nhập số lượng"
                    required
                  />
                </div>

                {lossModal.action === "downgrade" && (
                  <div className="prod-form-grid-2">
                    <div className="agri-field">
                      <label className="agri-label">Chất lượng mới</label>
                      <select
                        className="agri-select"
                        value={lossModal.newQuality}
                        onChange={(e) => setLossModal((p) => ({ ...p, newQuality: e.target.value }))}
                      >
                        <option value="good">✓ Loại 1 (Tốt)</option>
                        <option value="average">Trung bình (Loại 2)</option>
                        <option value="poor">Hàng loại</option>
                      </select>
                    </div>

                    <div className="agri-field">
                      <label className="agri-label">Phẩm cấp mới</label>
                      <select
                        className="agri-select"
                        value={lossModal.newGrade}
                        onChange={(e) => setLossModal((p) => ({ ...p, newGrade: e.target.value }))}
                      >
                        <option value="B">Hạng B</option>
                        <option value="C">Hạng C</option>
                      </select>
                    </div>
                  </div>
                )}

                <div className="agri-field">
                  <label className="agri-label">
                    Lý do xử lý (Bắt buộc theo kiểm toán) <span className="agri-required">*</span>
                  </label>
                  <textarea
                    className="agri-input"
                    rows={3}
                    value={lossModal.reason}
                    onChange={(e) => setLossModal((p) => ({ ...p, reason: e.target.value }))}
                    placeholder="VD: Dập nát do vận chuyển, phát hiện đốm lá sau lưu kho 2 ngày..."
                    required
                  />
                </div>
              </div>

              <div className="prod-action-modal-footer">
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => setLossModal((p) => ({ ...p, isOpen: false }))}
                >
                  Hủy
                </button>
                <LoadingButton
                  type="submit"
                  variant="primary"
                  loading={lossModal.submitting}
                  loadingText="Đang xử lý..."
                  icon="⚠️"
                >
                  Xác nhận Xử lý
                </LoadingButton>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── 13. MODAL CHUYỂN TRẠNG THÁI CHUỖI CUNG ỨNG (TC-PROD-002, TC-PROD-015) ── */}
      {statusModal.isOpen && statusModal.product && (
        <div className="prod-action-modal-overlay" onClick={() => setStatusModal((p) => ({ ...p, isOpen: false }))}>
          <div className="prod-action-modal-card" onClick={(e) => e.stopPropagation()}>
            <form onSubmit={submitStatusChange}>
              <div className="prod-action-modal-header">
                <h3>🔄 Chuyển Trạng Thái Chuỗi Cung Ứng</h3>
                <button type="button" className="btn-close-circle" onClick={() => setStatusModal((p) => ({ ...p, isOpen: false }))}>
                  ✕
                </button>
              </div>

              <div className="prod-action-modal-body">
                <div style={{ background: "#eff6ff", border: "1px solid #93c5fd", borderRadius: "10px", padding: "12px 16px" }}>
                  <div style={{ fontSize: "14px", fontWeight: 700, color: "#1e40af" }}>
                    {statusModal.product.name} ({statusModal.product.sku || statusModal.product.batchCode})
                  </div>
                  <div style={{ fontSize: "13px", color: "#1d4ed8", marginTop: "4px" }}>
                    Trạng thái hiện tại: <strong>{statusModal.product.status}</strong>
                  </div>
                </div>

                <div className="agri-field">
                  <label className="agri-label">Chuyển sang trạng thái tiếp theo</label>
                  <select
                    className="agri-select"
                    value={statusModal.nextStatus}
                    onChange={(e) => setStatusModal((p) => ({ ...p, nextStatus: e.target.value }))}
                    required
                  >
                    <option value="">-- Chọn bước tiếp theo --</option>
                    {LIFECYCLE_STAGES.map((st) => (
                      <option key={st.key} value={st.key}>
                        {st.icon} {st.label} ({st.key})
                      </option>
                    ))}
                  </select>
                </div>

                {statusModal.nextStatus === "shipped" && (
                  <div className="agri-field">
                    <label className="agri-label">Mã vận đơn theo dõi (Tracking Code)</label>
                    <input
                      className="agri-input"
                      value={statusModal.trackingCode}
                      onChange={(e) => setStatusModal((p) => ({ ...p, trackingCode: e.target.value }))}
                      placeholder="VD: TRACK-VNPOST-0982"
                    />
                  </div>
                )}

                {statusModal.nextStatus === "handed_over" && (
                  <div className="prod-form-grid-2">
                    <div className="agri-field">
                      <label className="agri-label">Người bàn giao</label>
                      <input
                        className="agri-input"
                        value={statusModal.handedOverBy}
                        onChange={(e) => setStatusModal((p) => ({ ...p, handedOverBy: e.target.value }))}
                        placeholder="Tên nhân viên kho"
                      />
                    </div>
                    <div className="agri-field">
                      <label className="agri-label">Đơn vị nhận bàn giao</label>
                      <input
                        className="agri-input"
                        value={statusModal.handedOverTo}
                        onChange={(e) => setStatusModal((p) => ({ ...p, handedOverTo: e.target.value }))}
                        placeholder="VD: Viettel Post Cold-Chain"
                      />
                    </div>
                  </div>
                )}

                <div className="agri-field">
                  <label className="agri-label">Ghi chú chuyển trạng thái</label>
                  <textarea
                    className="agri-input"
                    rows={2}
                    value={statusModal.note}
                    onChange={(e) => setStatusModal((p) => ({ ...p, note: e.target.value }))}
                    placeholder="Ghi chú quá trình bàn giao, niêm phong tem..."
                  />
                </div>
              </div>

              <div className="prod-action-modal-footer">
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => setStatusModal((p) => ({ ...p, isOpen: false }))}
                >
                  Hủy
                </button>
                <LoadingButton
                  type="submit"
                  variant="primary"
                  loading={statusModal.submitting}
                  loadingText="Đang cập nhật..."
                  icon="🔄"
                >
                  Xác nhận Chuyển bước
                </LoadingButton>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── 14. MODAL IN TEM QR ── */}
      {selectedProductForQR && (
        <ProductQrModal
          product={selectedProductForQR}
          isOpen={Boolean(selectedProductForQR)}
          onClose={() => setSelectedProductForQR(null)}
        />
      )}

      {/* ── 15. MODAL CHI TIẾT SẢN PHẨM ── */}
      {selectedProductDetail && (
        <ProductDetailModal
          product={selectedProductDetail}
          isOpen={Boolean(selectedProductDetail)}
          onClose={() => setSelectedProductDetail(null)}
          onOpenQR={(prod) => {
            setSelectedProductDetail(null);
            setSelectedProductForQR(prod);
          }}
          onEdit={(prod) => {
            setSelectedProductDetail(null);
            handleEdit(prod);
          }}
        />
      )}

      {/* ── 16. SCANNER QR MODAL ── */}
      {isScannerOpen && (
        <QrScannerModal
          isOpen={isScannerOpen}
          onClose={() => setIsScannerOpen(false)}
          onScan={(scannedCode) => {
            setIsScannerOpen(false);
            navigate(`/workspace/traceability?code=${encodeURIComponent(scannedCode)}`);
          }}
        />
      )}

      {/* ── 17. CONFIRM DELETE MODAL ── */}
      <ActionConfirmModal
        isOpen={deleteConfirmModal.isOpen}
        isLoading={deleteConfirmModal.isLoading}
        onClose={() => setDeleteConfirmModal({ isOpen: false, isLoading: false, item: null })}
        onConfirm={confirmDeleteProduct}
        title="Xác nhận xóa lô sản phẩm"
        message={`Bạn có chắc chắn muốn xóa lô nông sản "${deleteConfirmModal.item?.name}" (Mã: ${deleteConfirmModal.item?.batchCode}) khỏi kho? Thao tác này không thể hoàn tác.`}
        confirmText="🗑️ Xóa vĩnh viễn"
        variant="danger"
        icon="🗑️"
      />
    </div>
  );
}
