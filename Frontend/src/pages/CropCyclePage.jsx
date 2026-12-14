import { useEffect, useState, useMemo, useCallback } from "react";
import { useLocation } from "react-router-dom";
import { RotateCcw } from "lucide-react";
import * as XLSX from "xlsx";
import api from "../api/client";
import useRealtime from "../hooks/useRealtime";
import usePermission from "../hooks/usePermission";
import useCascadingFilter, { getRefId } from "../hooks/useCascadingFilter";
import CascadingFilterBar from "../components/common/CascadingFilterBar";
import LoadingButton from "../components/common/LoadingButton";
import MultiBedAllocationTable from "../components/crop/MultiBedAllocationTable";
import Pagination, { paginateItems } from "../components/common/Pagination";
import "./CropCyclePage.css";

const CROP_CYCLE_PAGE_SIZE = 10;
const SEED_BATCH_PAGE_SIZE = 9;

// Định dạng timestamp sang giờ:phút Ngày/Tháng/Năm (giờ Việt Nam +7)
const formatTimestamp = (iso) => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d)) return "—";
  return d.toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};


export default function CropCyclePage() {
  const { isStaffOrHigher, isManagerOrHigher, role } = usePermission();
  const location = useLocation();

  const [activeTab, setActiveTab] = useState("cycles"); // 'cycles' | 'seeds'
  const [cycles, setCycles] = useState([]);
  const [seedBatches, setSeedBatches] = useState([]);
  const [greenhouses, setGreenhouses] = useState([]);
  const [beds, setBeds] = useState([]);
  const [crops, setCrops] = useState([]);
  const [staffList, setStaffList] = useState([]);

  // Search & Filter
  const [cycleSearch, setCycleSearch] = useState("");
  const [cycleStatusFilter, setCycleStatusFilter] = useState("all");
  const [seedSearch, setSeedSearch] = useState("");
  const [seedStatusFilter, setSeedStatusFilter] = useState("all");
  const [cyclesPage, setCyclesPage] = useState(1);
  const [seedsPage, setSeedsPage] = useState(1);

  // Cascading Filter Hierarchy State
  const [cascadeFilters, setCascadeFilters] = useState({
    greenhouseId: "all",
    bedId: "all",
    cropCycleId: "all",
    cropName: "all",
  });

  const cascadeState = useCascadingFilter({
    greenhouses,
    beds,
    cropCycles: cycles,
    crops,
    filters: cascadeFilters,
    onChange: setCascadeFilters,
  });

  const [editingSeedId, setEditingSeedId] = useState(null);
  const [editingCycleId, setEditingCycleId] = useState(null);
  const [showNewCropForm, setShowNewCropForm] = useState(false);
  const [newCropName, setNewCropName] = useState("");

  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState("success");
  const [showCycleForm, setShowCycleForm] = useState(false);
  const [showSeedForm, setShowSeedForm] = useState(false);
  const [saving, setSaving] = useState(false);

  // Modal dialog state
  const [confirmModal, setConfirmModal] = useState({
    isOpen: false,
    isLoading: false,
    type: "", // 'delete_cycle' | 'delete_seed' | 'record_loss' | 'harvest_cycle' | 'complete_cycle'
    data: null,
    title: "",
    message: "",
    confirmText: "",
    confirmClass: "danger",
    inputValue: "",
  });

  // Modal xem chi tiết lịch sử trạng thái
  const [historyModalCycle, setHistoryModalCycle] = useState(null);

  // Chế độ phân bổ luống: 'single' (1 luống đơn) | 'multi' (phân bổ đa luống)
  const [allocationMode, setAllocationMode] = useState("single");
  const [allocations, setAllocations] = useState([]);

  // Form Cycle
  const [cycleForm, setCycleForm] = useState({
    name: "",
    greenhouse: "",
    bed: "",
    crop: "",
    variety: "",
    seedBatch: "",
    plannedStartDate: new Date().toISOString().slice(0, 10),
    expectedHarvestTime: "", // TC-CYC-004 & TC-CYC-006: Thời gian dự kiến thu hoạch
    harvestTimeUnit: "ngày", // TC-CYC-006A & TC-CYC-006B: Đơn vị 'ngày' | 'tháng'
    plannedEndDate: "", // Tự động tính theo ngày trồng + thời gian thu hoạch
    targetYield: 100,
    yieldUnit: "kg",
    plantedQuantity: 50,
    stage: "gieo_uom",
    status: "PLANNED",
    notes: "",
  });

  // TC-CYC-032 & TC-CYC-033: Bộ lọc theo Quý và Năm
  const [cycleQuarterFilter, setCycleQuarterFilter] = useState("all");
  const [cycleYearFilter, setCycleYearFilter] = useState("all");
  const [actionLoadingId, setActionLoadingId] = useState(null);

  // TC-HARV-005, TC-HARV-006, TC-HARV-008, TC-HARV-009, TC-HARV-015, TC-HARV-016: Modal Thu hoạch & Quản lý đợt thu hoạch
  const [harvestModal, setHarvestModal] = useState({
    isOpen: false,
    cycle: null,
    activeTab: "record", // 'record' | 'batches' | 'complete'
    harvestDate: new Date().toISOString().slice(0, 10),
    totalYield: "", // Khối lượng trước hao hụt (kg)
    wasteYield: "0", // Khối lượng hao hụt (kg)
    wasteRate: 0,
    netYield: 0,
    isGraded: false, // Phân loại phẩm cấp chi tiết A/B/C
    gradeA: "",
    gradeB: "",
    gradeC: "",
    bedId: "",
    supervisorId: "",
    harvestTeam: "",
    proofImage: null,
    proofImagePreview: "",
    containersCount: "",
    tareWeight: "",
    harvestRating: "Tốt",
    notes: "",
    actualYield: "",
    bedYields: {},
    submitting: false,
    error: "",
  });

  const [handoverModal, setHandoverModal] = useState({
    isOpen: false,
    data: null,
  });

  const [cancelBatchModal, setCancelBatchModal] = useState({
    isOpen: false,
    cycle: null,
    batch: null,
    reason: "",
    submitting: false,
    error: "",
  });

  const [previewHarvestImage, setPreviewHarvestImage] = useState(null);

  // TC-CYC-025: Form thêm nhật ký sinh trưởng
  const [growthLogForm, setGrowthLogForm] = useState({
    stageName: "Gieo hạt / Cây con",
    condition: "",
    imageUrl: "",
    notes: "",
    submitting: false,
    error: "",
  });

  // Form SeedBatch
  const [seedForm, setSeedForm] = useState({
    batchCode: "",
    crop: "",
    variety: "",
    supplier: "Viện Nông nghiệp / Công ty giống",
    quantity: "", // Cho phép rỗng không ép 0
    unit: "hạt",
    origin: "Việt Nam",
    qualityStatus: "passed",
    status: "available",
    growthDuration: "",
    germinationRate: "", // TC-SEED-005: Tỷ lệ nảy mầm (0 - 100%)
    importDate: new Date().toISOString().slice(0, 10),
    expiryDate: "",
    description: "",
    notes: "",
  });

  const [seedFormErrors, setSeedFormErrors] = useState({});
  const [cycleFormErrors, setCycleFormErrors] = useState({});

  // TC-SEED-017: Modal Thanh lý lô hạt giống
  const [disposeModal, setDisposeModal] = useState({
    isOpen: false,
    seed: null,
    reason: "Hạt giống hết hạn",
    customReason: "",
    isFullDisposal: true,
    disposedQuantity: "",
    notes: "",
    error: "",
    submitting: false,
  });

  const showToast = (msg, type = "success") => {
    setMessage(msg);
    setMessageType(type);
  };

  // ── TC-CROP-004, TC-CROP-005, TC-CROP-006, TC-CROP-009, TC-CROP-010, TC-CROP-012, TC-CROP-017: CROP CATALOG STATES ──
  const initialCropForm = {
    name: "",
    scientificName: "",
    categoryName: "Rau",
    quantity: "", // TC-CROP-004: chuỗi rỗng không bị ép 0
    growthDays: "", // TC-CROP-006A: số nguyên dương >= 1
    soilType: "Loamy",
    minTemp: "",
    maxTemp: "",
    minHumidity: "",
    maxHumidity: "",
    expectedYield: "",
    yieldUnit: "kg/m²",
    description: "",
    status: "active",
    stages: [
      { name: "Gieo hạt / Gieo mạ", durationDays: 7, order: 1 },
      { name: "Cây con", durationDays: 15, order: 2 },
      { name: "Phát triển thân lá", durationDays: 25, order: 3 },
      { name: "Thu hoạch / Chín", durationDays: 28, order: 4 },
    ],
  };

  const [cropForm, setCropForm] = useState(initialCropForm);
  const [editingCropId, setEditingCropId] = useState(null);
  const [showCropForm, setShowCropForm] = useState(false);
  const [cropFormErrors, setCropFormErrors] = useState({});
  const [cropImageFile, setCropImageFile] = useState(null);
  const [cropImagePreview, setCropImagePreview] = useState(null);
  const [cropCategoryFilter, setCropCategoryFilter] = useState("all");
  const [cropStatusFilter, setCropStatusFilter] = useState("all");
  const [cropSearch, setCropSearch] = useState("");
  const [cropPage, setCropPage] = useState(1);

  // Tab trong modal chi tiết vụ trồng: 'history' (lịch sử chuyển trạng thái) | 'timeline' (tiến trình giai đoạn sinh trưởng)
  const [historyModalTab, setHistoryModalTab] = useState("timeline");

  // Modal Ngưng sử dụng giống cây / lô giống (TC-CROP-017)
  const [deactivateModal, setDeactivateModal] = useState({
    isOpen: false,
    item: null,
    type: "crop", // "crop" | "seed"
    reason: "Không còn phù hợp với kế hoạch canh tác",
    note: "",
    isLoading: false,
  });

  // Modal xác nhận xóa giống cây (TC-CROP-003)
  const [deleteCropModal, setDeleteCropModal] = useState({
    isOpen: false,
    crop: null,
    isLoading: false,
  });

  // Tự động nhận diện tham số truyền từ trang Quản lý Nhà kính
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const bedParam = params.get("bed");
    const greenhouseParam = params.get("greenhouse");

    if (bedParam || greenhouseParam) {
      setCycleForm((prev) => ({
        ...prev,
        greenhouse: greenhouseParam || prev.greenhouse,
        bed: bedParam || prev.bed,
      }));
      setShowCycleForm(true);
      setActiveTab("cycles");
    }
  }, [location.search]);

  const loadData = async (isInitial = false) => {
    try {
      if (isInitial) setLoading(true);
      const [cycleRes, seedRes, ghRes, bedRes, cropRes, userRes] =
        await Promise.all([
          api.get("/crop-cycle?limit=1000", { silent: !isInitial }),
          api.get("/seed-batch?limit=1000", { silent: !isInitial }),
          api.get("/greenhouse?limit=1000", { silent: !isInitial }),
          api.get("/bed?limit=1000", { silent: !isInitial }),
          api.get("/crop?limit=1000", { silent: !isInitial }),
          api.get("/user?limit=1000", { silent: !isInitial }).catch(() => ({ data: { data: [] } })),
        ]);
      setCycles(cycleRes.data?.data || []);
      setSeedBatches(seedRes.data?.data || []);
      setGreenhouses(ghRes.data?.data || []);
      setBeds(bedRes.data?.data || []);
      setCrops(cropRes.data?.data || []);
      setStaffList(userRes.data?.data || userRes.data?.users || []);
    } catch (err) {
      console.error("Lỗi khi tải dữ liệu vụ trồng / giống:", err);
    } finally {
      if (isInitial) setLoading(false);
    }
  };

  useEffect(() => {
    loadData(true);
  }, []);
  useRealtime(() => loadData(false), ["crop_cycle", "crop", "seed_batch"]);

  useEffect(() => {
    if (message) {
      const timer = setTimeout(() => setMessage(""), 5000);
      return () => clearTimeout(timer);
    }
  }, [message]);

  // Statistics calculation
  const stats = useMemo(() => {
    const totalCycles = cycles.length;
    const activeCycles = cycles.filter((c) => c.status === "ACTIVE").length;
    const harvestingCycles = cycles.filter((c) => c.status === "HARVESTING").length;
    const completedCycles = cycles.filter((c) => c.status === "COMPLETED").length;
    const plannedCycles = cycles.filter((c) => c.status === "PLANNED").length;
    const cancelledCycles = cycles.filter((c) => c.status === "CANCELLED").length;

    const totalSeeds = seedBatches.length;
    const availableSeeds = seedBatches.filter((s) => s.status === "available").length;

    let totalPlanted = 0;
    let totalDead = 0;
    cycles.forEach((c) => {
      totalPlanted += Number(c.plantedQuantity || 0);
      totalDead += Number(c.deadQuantity || 0);
    });
    const avgSurvival =
      totalPlanted > 0
        ? Math.round(((totalPlanted - totalDead) / totalPlanted) * 100)
        : 100;

    return {
      totalCycles,
      activeCycles,
      harvestingCycles,
      completedCycles,
      plannedCycles,
      cancelledCycles,
      totalSeeds,
      availableSeeds,
      totalDead,
      avgSurvival,
    };
  }, [cycles, seedBatches]);

  // Filtered lists
  const filteredCycles = useMemo(() => {
    return cycles.filter((cycle) => {
      // 1. Cascading Greenhouse filter
      if (cascadeFilters.greenhouseId !== "all") {
        const ghId = getRefId(cycle.greenhouse);
        if (ghId !== String(cascadeFilters.greenhouseId)) return false;
      }

      // 2. Cascading Bed filter
      if (cascadeFilters.bedId !== "all") {
        const bId = getRefId(cycle.bed);
        if (bId !== String(cascadeFilters.bedId)) return false;
      }

      // 4. Cascading Crop filter
      if (cascadeFilters.cropName !== "all") {
        const cName = cycle.crop?.name || (typeof cycle.crop === "string" ? cycle.crop : "");
        if (String(cName).toLowerCase() !== cascadeFilters.cropName.toLowerCase()) {
          return false;
        }
      }

      // 5. Status Filter
      if (cycleStatusFilter !== "all" && cycle.status !== cycleStatusFilter) {
        return false;
      }

      // 6. TC-CYC-033: Bộ lọc theo Quý và Năm dựa vào ngày bắt đầu trồng (start_date)
      const sDateStr = cycle.actualStartDate || cycle.plannedStartDate || cycle.createdAt;
      if (sDateStr) {
        const dObj = new Date(sDateStr);
        const cycleMonth = dObj.getMonth() + 1; // 1 - 12
        const cycleYear = dObj.getFullYear();
        const cycleQuarter = Math.ceil(cycleMonth / 3); // 1, 2, 3, 4

        if (cycleQuarterFilter !== "all" && String(cycleQuarter) !== String(cycleQuarterFilter)) {
          return false;
        }
        if (cycleYearFilter !== "all" && String(cycleYear) !== String(cycleYearFilter)) {
          return false;
        }
      }

      // 7. Text Search Query
      if (cycleSearch.trim()) {
        const q = cycleSearch.toLowerCase();
        const codeMatch = cycle.cycleCode?.toLowerCase().includes(q);
        const nameMatch = cycle.name?.toLowerCase().includes(q);
        const varietyMatch = cycle.variety?.toLowerCase().includes(q);
        const cropMatch = cycle.crop?.name?.toLowerCase().includes(q);
        const ghMatch = cycle.greenhouse?.name?.toLowerCase().includes(q);
        const bedMatch = cycle.bed?.name?.toLowerCase().includes(q);
        if (!codeMatch && !nameMatch && !varietyMatch && !cropMatch && !ghMatch && !bedMatch) {
          return false;
        }
      }
      return true;
    });
  }, [cycles, cascadeFilters, cycleStatusFilter, cycleQuarterFilter, cycleYearFilter, cycleSearch, beds]);

  // TC-CYC-032: Kiểm tra xem có bộ lọc nào đang được kích hoạt hay không
  const hasActiveCycleFilters = useMemo(() => {
    return (
      cycleStatusFilter !== "all" ||
      cycleQuarterFilter !== "all" ||
      cycleYearFilter !== "all" ||
      cycleSearch.trim() !== "" ||
      cascadeFilters.greenhouseId !== "all" ||
      cascadeFilters.bedId !== "all" ||
      cascadeFilters.cropName !== "all"
    );
  }, [cycleStatusFilter, cycleQuarterFilter, cycleYearFilter, cycleSearch, cascadeFilters]);

  // TC-CYC-032: Xóa tất cả bộ lọc, khôi phục danh sách mặc định và đặt lại phân trang
  const handleResetAllFilters = () => {
    setCycleStatusFilter("all");
    setCycleQuarterFilter("all");
    setCycleYearFilter("all");
    setCycleSearch("");
    if (cascadeState && cascadeState.resetAll) {
      cascadeState.resetAll();
    } else {
      setCascadeFilters({
        greenhouseId: "all",
        bedId: "all",
        cropName: "all",
        cropCycleId: "all",
      });
    }
    showToast("Đã xóa tất cả bộ lọc, khôi phục danh sách vụ trồng mặc định.", "info");
  };

  useEffect(() => {
    setCyclesPage(1);
  }, [activeTab, cycleSearch, cycleStatusFilter, cycleQuarterFilter, cycleYearFilter, cascadeFilters]);

  useEffect(() => {
    setSeedsPage(1);
  }, [activeTab, seedSearch, seedStatusFilter, cascadeFilters]);

  const filteredSeeds = useMemo(() => {
    return seedBatches.filter((seed) => {
      // 1. Cascading Crop filter
      if (cascadeFilters.cropName !== "all") {
        const cName = seed.crop?.name || (typeof seed.crop === "string" ? seed.crop : "");
        if (String(cName).toLowerCase() !== cascadeFilters.cropName.toLowerCase()) {
          return false;
        }
      }

      // 2. Status filter
      if (seedStatusFilter !== "all" && seed.status !== seedStatusFilter) {
        return false;
      }

      // 3. Text Search Query
      if (seedSearch.trim()) {
        const q = seedSearch.toLowerCase();
        const codeMatch = seed.batchCode?.toLowerCase().includes(q);
        const varietyMatch = seed.variety?.toLowerCase().includes(q);
        const supplierMatch = seed.supplier?.toLowerCase().includes(q);
        const cropMatch = seed.crop?.name?.toLowerCase().includes(q);
        if (!codeMatch && !varietyMatch && !supplierMatch && !cropMatch) {
          return false;
        }
      }
      return true;
    });
  }, [seedBatches, cascadeFilters.cropName, seedStatusFilter, seedSearch]);

  // Danh mục nhóm cây trồng duy nhất (TC-CROP-010)
  const cropCategories = useMemo(() => {
    const defaultCats = ["Rau", "Củ", "Quả"];
    const fromData = (crops || [])
      .map((c) => c.categoryName || (typeof c.category === "object" ? c.category?.name : null))
      .filter(Boolean);
    return Array.from(new Set([...defaultCats, ...fromData]));
  }, [crops]);

  // Danh sách giống cây sau khi lọc (TC-CROP-010 & TC-CROP-017)
  const filteredCrops = useMemo(() => {
    return (crops || []).filter((crop) => {
      // 1. Lọc theo danh mục
      if (cropCategoryFilter !== "all") {
        const cat = (crop.categoryName || (typeof crop.category === "object" ? crop.category?.name : "Rau")).toLowerCase();
        if (cat !== cropCategoryFilter.toLowerCase()) return false;
      }

      // 2. Lọc theo trạng thái sử dụng
      if (cropStatusFilter !== "all") {
        const st = (crop.status || (crop.isActive === false ? "inactive" : "active")).toLowerCase();
        if (st !== cropStatusFilter.toLowerCase()) return false;
      }

      // 3. Tìm kiếm theo tên hoặc tên khoa học
      if (cropSearch.trim()) {
        const q = cropSearch.toLowerCase();
        const nMatch = (crop.name || "").toLowerCase().includes(q);
        const sMatch = (crop.scientificName || "").toLowerCase().includes(q);
        const dMatch = (crop.description || "").toLowerCase().includes(q);
        if (!nMatch && !sMatch && !dMatch) return false;
      }
      return true;
    });
  }, [crops, cropCategoryFilter, cropStatusFilter, cropSearch]);

  // TC-SEED-008 & TC-SEED-009: Tính toán thông tin hạn sử dụng của lô hạt giống
  const getSeedExpiryInfo = (seed) => {
    if (!seed || !seed.expiryDate) {
      return { text: "--", isExpired: false, isNearExpiry: false, daysLeft: null, badgeClass: "", badgeText: null };
    }
    const expDate = new Date(seed.expiryDate);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    expDate.setHours(0, 0, 0, 0);
    const diffTime = expDate.getTime() - today.getTime();
    const daysLeft = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    if (daysLeft < 0) {
      return {
        text: `Đã hết hạn (${Math.abs(daysLeft)} ngày trước)`,
        isExpired: true,
        isNearExpiry: false,
        daysLeft,
        badgeClass: "seed-expiry-badge expired",
        badgeText: "❌ Đã hết hạn",
      };
    }
    if (daysLeft <= 30) {
      return {
        text: `Hết hạn sau ${daysLeft} ngày`,
        isExpired: false,
        isNearExpiry: true,
        daysLeft,
        badgeClass: "seed-expiry-badge near",
        badgeText: `⏳ Hết hạn sau ${daysLeft} ngày`,
      };
    }
    return {
      text: new Date(seed.expiryDate).toLocaleDateString("vi-VN"),
      isExpired: false,
      isNearExpiry: false,
      daysLeft,
      badgeClass: "",
      badgeText: null,
    };
  };

  // TC-SEED-003, TC-SEED-006: Kiểm tra số lượng gieo trồng so với tồn kho khả dụng
  const cycleQuantityError = useMemo(() => {
    if (cycleForm.plantedQuantity === "" || cycleForm.plantedQuantity === undefined || cycleForm.plantedQuantity === null) {
      return "";
    }
    const qty = Number(cycleForm.plantedQuantity);
    if (isNaN(qty) || qty <= 0) {
      return "Số lượng gieo trồng phải là số nguyên dương lớn hơn hoặc bằng 1.";
    }
    if (cycleForm.seedBatch) {
      const selSeed = seedBatches.find((s) => String(s._id || s.id) === String(cycleForm.seedBatch));
      if (selSeed) {
        const expInfo = getSeedExpiryInfo(selSeed);
        if (expInfo.isExpired || selSeed.status === "expired") {
          return "Không thể sử dụng lô hạt giống đã hết hạn để tạo vụ mùa. Vui lòng chọn lô hạt giống còn hạn sử dụng.";
        }
        if (selSeed.status === "disposed") {
          return `Lô hạt giống '${selSeed.batchCode}' đã bị thanh lý/hủy, không thể sử dụng để tạo vụ mùa mới.`;
        }
        const currentEditingCycle = editingCycleId
          ? (cycles || []).find((c) => String(c._id || c.id) === String(editingCycleId))
          : null;
        const oldSeedBatchId = currentEditingCycle
          ? String(currentEditingCycle.seedBatch?._id || currentEditingCycle.seedBatch || "")
          : "";
        const isSameBatchAsOriginal = editingCycleId && oldSeedBatchId === String(selSeed._id || selSeed.id);
        const originalPlantedQty = isSameBatchAsOriginal ? Number(currentEditingCycle?.plantedQuantity || 0) : 0;
        const maxPlantedAllowed = isSameBatchAsOriginal ? originalPlantedQty + Number(selSeed.quantity) : Number(selSeed.quantity);

        if (qty > maxPlantedAllowed) {
          return `Số lượng gieo trồng (${qty} ${selSeed.unit}) vượt quá số lượng tồn kho khả dụng của lô giống (${maxPlantedAllowed} ${selSeed.unit}). Vui lòng nhập số lượng nhỏ hơn hoặc bằng ${maxPlantedAllowed} ${selSeed.unit}.`;
        }
      }
    }
    return "";
  }, [cycleForm.plantedQuantity, cycleForm.seedBatch, seedBatches, editingCycleId, cycles]);

  // TC-CYC-004 & TC-CYC-006: Tính ngày dự kiến thu hoạch tự động theo ngày lịch
  const calculateHarvestDateFrontend = (startDateStr, harvestTime, unit = "ngày") => {
    if (!startDateStr || !harvestTime || Number(harvestTime) <= 0) return "";
    try {
      const [y, m, d] = startDateStr.split("-").map(Number);
      const u = String(unit).trim().toLowerCase();
      if (u === "tháng" || u === "thang" || u === "months" || u === "month") {
        const totalMonths = m - 1 + Math.round(Number(harvestTime));
        const targetYear = y + Math.floor(totalMonths / 12);
        const normalizedMonth = ((totalMonths % 12) + 12) % 12;
        const daysInTargetMonth = new Date(targetYear, normalizedMonth + 1, 0).getDate();
        const targetDay = Math.min(d, daysInTargetMonth);
        const mm = String(normalizedMonth + 1).padStart(2, "0");
        const dd = String(targetDay).padStart(2, "0");
        return `${targetYear}-${mm}-${dd}`;
      } else {
        const dt = new Date(Date.UTC(y, m - 1, d + Math.round(Number(harvestTime))));
        return dt.toISOString().slice(0, 10);
      }
    } catch {
      return "";
    }
  };

  // Tự động tính toán khi người dùng đổi ngày bắt đầu
  const handleStartDateChange = (newStart) => {
    let newEnd = cycleForm.plannedEndDate;
    if (cycleForm.expectedHarvestTime) {
      newEnd = calculateHarvestDateFrontend(newStart, cycleForm.expectedHarvestTime, cycleForm.harvestTimeUnit);
    }
    setCycleForm((prev) => ({
      ...prev,
      plannedStartDate: newStart,
      plannedEndDate: newEnd,
    }));
  };

  // Tự động tính toán khi đổi thời gian thu hoạch hoặc đơn vị
  const handleHarvestTimeChange = (newTime, newUnit) => {
    const unit = newUnit !== undefined ? newUnit : (cycleForm.harvestTimeUnit || "ngày");
    const time = newTime !== undefined ? newTime : cycleForm.expectedHarvestTime;
    const newEnd = calculateHarvestDateFrontend(cycleForm.plannedStartDate, time, unit);
    setCycleForm((prev) => ({
      ...prev,
      expectedHarvestTime: time,
      harvestTimeUnit: unit,
      plannedEndDate: newEnd,
    }));
  };

  // Tự động gợi ý thời gian sinh trưởng khi đổi giống cây
  const handleCropChange = (cropId) => {
    const selCrop = crops.find((c) => String(c._id || c.id) === String(cropId));
    let newExpectedTime = cycleForm.expectedHarvestTime;
    let newPlannedEnd = cycleForm.plannedEndDate;
    if (selCrop) {
      const gDays = selCrop.growthDays || selCrop.harvestTime;
      if (gDays) {
        newExpectedTime = gDays;
        newPlannedEnd = calculateHarvestDateFrontend(
          cycleForm.plannedStartDate || new Date().toISOString().slice(0, 10),
          gDays,
          cycleForm.harvestTimeUnit || "ngày"
        );
      }
    }
    setCycleForm((prev) => ({
      ...prev,
      crop: cropId,
      seedBatch: "",
      variety: selCrop?.variety || prev.variety,
      expectedHarvestTime: newExpectedTime,
      plannedEndDate: newPlannedEnd,
    }));
  };

  // TC-CYC-004: Validation mốc thời gian gieo trồng và thu hoạch
  const cycleTimeValidationError = useMemo(() => {
    if (cycleForm.expectedHarvestTime !== "" && cycleForm.expectedHarvestTime !== undefined && cycleForm.expectedHarvestTime !== null) {
      const t = Number(cycleForm.expectedHarvestTime);
      if (isNaN(t) || t <= 0) {
        return "Thời gian dự kiến thu hoạch phải là số dương lớn hơn 0.";
      }
    }
    if (cycleForm.plannedStartDate && cycleForm.plannedEndDate) {
      if (cycleForm.plannedEndDate <= cycleForm.plannedStartDate) {
        return "Ngày dự kiến thu hoạch phải sau ngày bắt đầu trồng (tối thiểu 15 ngày).";
      }
      const s = new Date(cycleForm.plannedStartDate).getTime();
      const e = new Date(cycleForm.plannedEndDate).getTime();
      const diffDays = Math.round((e - s) / 86400000);
      if (diffDays < 15) {
        return "Thời gian dự kiến thu hoạch tối thiểu phải từ 15 ngày trở lên.";
      }
    }
    return "";
  }, [cycleForm.plannedStartDate, cycleForm.plannedEndDate, cycleForm.expectedHarvestTime]);

  // TC-CYC-026: Tính toán tiến độ thời gian thực của vụ mùa
  const calculateCycleTimelineProgress = (cycle) => {
    const stageLabelsMap = {
      gieo_uom: "Gieo / Ươm hạt",
      cay_con: "Cây con",
      phat_trien: "Phát triển thân lá",
      ra_hoa: "Ra hoa",
      dau_qua: "Đậu quả",
      thu_hoach: "Thu hoạch",
    };
    if (!cycle) {
      return {
        elapsedDays: 0,
        totalDays: 75,
        progressPct: 0,
        percent: 0,
        stageLabel: "Chưa cập nhật",
        timeText: "Chưa cập nhật",
        isOverdue: false,
        isPlanned: true,
        isCompleted: false,
        isCancelled: false,
        startDateFormatted: "Chưa cập nhật",
        endDateFormatted: "Chưa cập nhật",
        startDateStr: "Chưa cập nhật",
        endDateStr: "Chưa cập nhật",
      };
    }
    const isPlanned = cycle.status === "PLANNED";
    const isCompleted = cycle.status === "COMPLETED";
    const isCancelled = cycle.status === "CANCELLED";

    const cropObj = cycle.crop && typeof cycle.crop === "object"
      ? cycle.crop
      : crops.find((c) => String(c._id || c.id) === String(cycle.crop));

    const growthDays = Number(cycle.expectedHarvestTime || cropObj?.growthDays || cropObj?.harvestTime || 75);

    const startStr = cycle.actualStartDate || cycle.plannedStartDate || cycle.createdAt;
    const rawStartDt = startStr ? new Date(startStr) : null;
    const startDt = rawStartDt && !isNaN(rawStartDt.getTime()) ? rawStartDt : null;

    const endStr = cycle.completedAt || cycle.actualEndDate || cycle.plannedEndDate;
    const rawEndDt = endStr
      ? new Date(endStr)
      : startDt
      ? new Date(startDt.getTime() + growthDays * 86400000)
      : null;
    const endDt = rawEndDt && !isNaN(rawEndDt.getTime()) ? rawEndDt : null;

    const totalDays = startDt && endDt
      ? Math.max(1, Math.round((endDt.getTime() - startDt.getTime()) / 86400000))
      : Math.max(1, growthDays);
    const now = new Date();

    let elapsedDays = 0;
    if (isPlanned || !startDt) {
      elapsedDays = 0;
    } else if (isCompleted) {
      const compStr = cycle.completedAt || cycle.actualEndDate || endStr;
      const compDt = compStr ? new Date(compStr) : now;
      elapsedDays = Math.max(0, Math.round((compDt.getTime() - startDt.getTime()) / 86400000));
    } else if (isCancelled) {
      const cancStr = cycle.cancelledAt || cycle.updatedAt;
      const cancDt = cancStr ? new Date(cancStr) : now;
      elapsedDays = Math.max(0, Math.round((cancDt.getTime() - startDt.getTime()) / 86400000));
    } else {
      elapsedDays = Math.max(0, Math.round((now.getTime() - startDt.getTime()) / 86400000));
    }

    const progressPct = isPlanned ? 0 : Math.min(100, Math.max(0, Math.round((elapsedDays / totalDays) * 100)));
    const isOverdue = !isPlanned && !isCompleted && !isCancelled && elapsedDays > totalDays;
    const stageLabel = stageLabelsMap[cycle.stage] || cycle.stage || "Chưa cập nhật";

    let timeText = `Ngày ${elapsedDays}/${totalDays}`;
    if (isPlanned) {
      timeText = "Chưa bắt đầu";
    } else if (isCompleted) {
      timeText = "Đã hoàn thành";
    } else if (isCancelled) {
      timeText = "Đã hủy";
    } else if (isOverdue) {
      timeText = `Quá hạn ${elapsedDays - totalDays} ngày`;
    }

    const startDateFormatted = startDt ? startDt.toLocaleDateString("vi-VN") : "Chưa cập nhật";
    const endDateFormatted = endDt ? endDt.toLocaleDateString("vi-VN") : "Chưa cập nhật";

    return {
      elapsedDays,
      totalDays,
      progressPct,
      percent: progressPct,
      stageLabel,
      timeText,
      isOverdue,
      isPlanned,
      isCompleted,
      isCancelled,
      startDateFormatted,
      endDateFormatted,
      startDateStr: startDateFormatted,
      endDateStr: endDateFormatted,
    };
  };

  // TC-CYC-025: Xuất Sổ nhật ký canh tác chuẩn VietGAP bằng Excel
  const handleExportVietGAP = (cycle) => {
    if (!cycle) return;
    try {
      const wb = XLSX.utils.book_new();

      // Sheet 1: THÔNG TIN VỤ MÙA
      const overviewRows = [
        ["HỒ SƠ SỔ NHẬT KÝ CANH TÁC VIETGAP"],
        ["Tiêu chuẩn áp dụng: TCVN 11892-1:2017 / VietGAP Trồng trọt"],
        ["Ngày trích xuất dữ liệu:", new Date().toLocaleDateString("vi-VN")],
        [],
        ["1. THÔNG TIN CHUNG VỤ MÙA"],
        ["Mã vụ mùa:", cycle.cycleCode || "—"],
        ["Tên vụ trồng:", cycle.name || "—"],
        ["Giống cây trồng:", cycle.crop?.name || cycle.variety || "—"],
        ["Tên khoa học:", cycle.crop?.scientificName || "—"],
        ["Lô hạt giống sử dụng:", cycle.seedBatch?.batchCode || "—"],
        ["Nhà cung cấp giống:", cycle.seedBatch?.supplier || "—"],
        ["Cơ sở nhà kính:", cycle.greenhouse?.name || "—"],
        ["Luống canh tác:", cycle.allocations?.map(a => a.bedName || a.bed?.name).filter(Boolean).join(", ") || cycle.bed?.name || "—"],
        ["Số lượng gieo trồng:", `${cycle.plantedQuantity || 0} cây`],
        ["Số lượng hao hụt:", `${cycle.deadQuantity || 0} cây`],
        ["Tỷ lệ sống sót:", `${cycle.plantedQuantity > 0 ? (((cycle.plantedQuantity - (cycle.deadQuantity || 0)) / cycle.plantedQuantity) * 100).toFixed(1) : 100}%`],
        ["Ngày bắt đầu gieo trồng:", cycle.actualStartDate ? new Date(cycle.actualStartDate).toLocaleDateString("vi-VN") : (cycle.plannedStartDate ? new Date(cycle.plannedStartDate).toLocaleDateString("vi-VN") : "—")],
        ["Ngày dự kiến thu hoạch:", cycle.plannedEndDate ? new Date(cycle.plannedEndDate).toLocaleDateString("vi-VN") : "—"],
        ["Ngày thu hoạch thực tế:", cycle.actualHarvestDate ? new Date(cycle.actualHarvestDate).toLocaleDateString("vi-VN") : (cycle.completedAt ? new Date(cycle.completedAt).toLocaleDateString("vi-VN") : "Chưa hoàn tất")],
        ["Sản lượng kỳ vọng:", `${cycle.targetYield || 0} ${cycle.yieldUnit || "kg"}`],
        ["Sản lượng thu hoạch thực tế:", cycle.actualYield ? `${cycle.actualYield} ${cycle.yieldUnit || "kg"}` : "Chưa thu hoạch"],
        ["Tỷ lệ hoàn thành mục tiêu:", cycle.actualYield && cycle.targetYield ? `${((cycle.actualYield / cycle.targetYield) * 100).toFixed(1)}%` : "—"],
        ["Đánh giá chất lượng nông sản:", cycle.harvestRating || "Đạt chuẩn VietGAP"],
        ["Trạng thái vụ mùa:", statusBadges[cycle.status]?.text || cycle.status],
        ["Ghi chú tổng kết:", cycle.notes || "—"],
      ];
      const wsOverview = XLSX.utils.aoa_to_sheet(overviewRows);
      wsOverview["!cols"] = [{ wch: 30 }, { wch: 45 }];
      XLSX.utils.book_append_sheet(wb, wsOverview, "Thong_Tin_Vu_Mua");

      // Sheet 2: LỊCH SỬ CHUYỂN TRẠNG THÁI
      const historyHeaders = ["STT", "Trạng thái", "Thời điểm (Giờ VN)", "Người thao tác", "Vai trò", "Ghi chú"];
      const historyRows = (cycle.statusHistory || []).map((h, idx) => [
        idx + 1,
        statusBadges[h.status]?.text || h.status,
        h.changedAt ? new Date(h.changedAt).toLocaleString("vi-VN") : "—",
        h.changedByName || "Hệ thống",
        h.changedByRole || "—",
        h.note || "—",
      ]);
      const wsHistory = XLSX.utils.aoa_to_sheet([["NHẬT KÝ CHUYỂN TRẠNG THÁI VỤ MÙA"], [], historyHeaders, ...historyRows]);
      wsHistory["!cols"] = [{ wch: 6 }, { wch: 18 }, { wch: 22 }, { wch: 20 }, { wch: 16 }, { wch: 40 }];
      XLSX.utils.book_append_sheet(wb, wsHistory, "Nhat_Ky_Trang_Thai");

      // Sheet 3: NHẬT KÝ SINH TRƯỞNG THỰC TẾ
      const growthHeaders = ["STT", "Thời điểm", "Giai đoạn sinh trưởng", "Số ngày từ khi trồng", "Mô tả tình trạng cây", "Người ghi nhận", "Ghi chú"];
      const growthRows = (cycle.growthLogs || []).map((g, idx) => [
        idx + 1,
        g.loggedAt ? new Date(g.loggedAt).toLocaleString("vi-VN") : "—",
        g.stageName || "—",
        `${g.daysSinceStart || 0} ngày`,
        g.condition || "Cây sinh trưởng tốt, phát triển đồng đều",
        g.loggedByName || "Kỹ thuật viên",
        g.notes || "—",
      ]);
      const wsGrowth = XLSX.utils.aoa_to_sheet([
        ["SỔ NHẬT KÝ THEO DÕI SINH TRƯỞNG CÂY TRỒNG"],
        [],
        growthHeaders,
        ...(growthRows.length > 0 ? growthRows : [[1, "—", "Chưa ghi nhận nhật ký sinh trưởng", "—", "—", "—", "—"]])
      ]);
      wsGrowth["!cols"] = [{ wch: 6 }, { wch: 20 }, { wch: 24 }, { wch: 20 }, { wch: 35 }, { wch: 20 }, { wch: 25 }];
      XLSX.utils.book_append_sheet(wb, wsGrowth, "Nhat_Ky_Sinh_Truong");

      // Sheet 4: THU HOẠCH & ĐÁNH GIÁ NĂNG SUẤT
      const harvestHeaders = ["STT", "Vị trí luống", "Sản lượng thu hoạch (kg)", "Tỷ lệ đóng góp (%)", "Ghi chú chất lượng"];
      const bedYields = (cycle.actualYieldDetails || []).map((d, idx) => [
        idx + 1,
        d.bedName || `Luống ${idx + 1}`,
        d.yield || 0,
        cycle.actualYield ? `${((Number(d.yield || 0) / Number(cycle.actualYield)) * 100).toFixed(1)}%` : "—",
        d.notes || "Đạt chuẩn thương phẩm",
      ]);
      const wsHarvest = XLSX.utils.aoa_to_sheet([
        ["BẢNG KÊ THU HOẠCH & ĐÁNH GIÁ NĂNG SUẤT VIETGAP"],
        ["Tổng sản lượng thực tế:", `${cycle.actualYield || 0} ${cycle.yieldUnit || "kg"}`],
        ["Chỉ tiêu ban đầu:", `${cycle.targetYield || 0} ${cycle.yieldUnit || "kg"}`],
        ["Chênh lệch:", cycle.actualYield && cycle.targetYield ? `${(cycle.actualYield - cycle.targetYield).toFixed(1)} kg` : "—"],
        [],
        harvestHeaders,
        ...(bedYields.length > 0 ? bedYields : [[1, cycle.bed?.name || "Luống chính", cycle.actualYield || 0, "100%", cycle.harvestRating || "Đạt chuẩn"]])
      ]);
      wsHarvest["!cols"] = [{ wch: 6 }, { wch: 22 }, { wch: 25 }, { wch: 20 }, { wch: 30 }];
      XLSX.utils.book_append_sheet(wb, wsHarvest, "Thu_Hoach_VietGAP");

      const fileName = `Nhat_Ky_Canh_Tac_Vu_${cycle.cycleCode || cycle._id}.xlsx`;
      XLSX.writeFile(wb, fileName);
      showToast(`Đã xuất sổ nhật ký canh tác VietGAP: ${fileName}`, "success");
    } catch (err) {
      console.error("Lỗi xuất Excel VietGAP:", err);
      showToast("Không thể xuất sổ nhật ký canh tác.", "error");
    }
  };

  // TC-HARV-008: Xử lý upload ảnh minh chứng đợt thu hoạch (hỗ trợ JPG 2.2MB - 5MB)
  const handleHarvestProofImageChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showToast("Dung lượng ảnh minh chứng tối đa là 5MB.", "error");
      return;
    }
    const reader = new FileReader();
    reader.onload = (uploadEvent) => {
      setHarvestModal((prev) => ({
        ...prev,
        proofImage: file,
        proofImagePreview: uploadEvent.target.result,
      }));
    };
    reader.readAsDataURL(file);
  };

  // TC-HARV-005, TC-HARV-006, TC-HARV-009, TC-HARV-013, TC-HARV-014, TC-HARV-015: Ghi nhận đợt thu hoạch
  const handleCreateHarvestBatch = async () => {
    const {
      cycle,
      harvestDate,
      totalYield,
      wasteYield,
      isGraded,
      gradeA,
      gradeB,
      gradeC,
      bedId,
      supervisorId,
      harvestTeam,
      proofImagePreview,
      containersCount,
      tareWeight,
      notes,
      harvestRating
    } = harvestModal;
    if (!cycle) return;

    // 1. Validate ngày thu hoạch (TC-HARV-013)
    const todayStr = new Date().toISOString().slice(0, 10);
    if (harvestDate > todayStr) {
      setHarvestModal((prev) => ({ ...prev, error: "Ngày thu hoạch thực tế không thể lớn hơn ngày hiện tại." }));
      return;
    }

    // 2. Validate khối lượng tổng trước hao hụt (TC-HARV-014)
    const totalNum = Number(totalYield);
    if (!totalYield || isNaN(totalNum) || totalNum <= 0) {
      setHarvestModal((prev) => ({ ...prev, error: "Sản lượng thu hoạch phải là số dương lớn hơn 0 kg." }));
      return;
    }

    // 3. Validate khối lượng hao hụt (TC-HARV-005)
    const wasteNum = Number(wasteYield || 0);
    if (isNaN(wasteNum) || wasteNum < 0) {
      setHarvestModal((prev) => ({ ...prev, error: "Khối lượng hao hụt không được là số âm." }));
      return;
    }
    if (wasteNum > totalNum) {
      setHarvestModal((prev) => ({ ...prev, error: "Khối lượng hao hụt không được lớn hơn tổng sản lượng thu hoạch." }));
      return;
    }

    const netNum = Math.round((totalNum - wasteNum) * 100) / 100;

    // 4. Validate phân loại phẩm cấp chi tiết A/B/C (TC-HARV-006, TC-HARV-022)
    if (isGraded) {
      const a = Number(gradeA || 0);
      const b = Number(gradeB || 0);
      const c = Number(gradeC || 0);
      if (a < 0 || b < 0 || c < 0) {
        setHarvestModal((prev) => ({ ...prev, error: "Khối lượng từng phẩm cấp phải lớn hơn hoặc bằng 0." }));
        return;
      }
      const sumGrades = Math.round((a + b + c) * 100) / 100;
      if (Math.abs(sumGrades - netNum) > 0.05) {
        setHarvestModal((prev) => ({
          ...prev,
          error: `Tổng khối lượng các phẩm cấp (${sumGrades} kg) phải khớp với khối lượng thành phẩm sau hao hụt (${netNum} kg).`,
        }));
        return;
      }
    }

    setHarvestModal((prev) => ({ ...prev, submitting: true, error: "" }));
    try {
      const payload = {
        harvestDate,
        totalYield: totalNum,
        wasteYield: wasteNum,
        isGraded,
        gradeA: Number(gradeA || 0),
        gradeB: Number(gradeB || 0),
        gradeC: Number(gradeC || 0),
        bedId: bedId || (cycle.bed?._id || cycle.bed),
        supervisorId: supervisorId || null,
        harvestTeam: harvestTeam || "",
        proofImages: proofImagePreview ? [proofImagePreview] : [],
        containersCount: Number(containersCount || 0),
        tareWeight: Number(tareWeight || 0),
        notes,
        harvestRating,
      };

      const res = await api.post(`/crop-cycle/${cycle._id}/harvest-batch`, payload);
      const updatedCycle = res.data?.cycle;
      if (updatedCycle) {
        setCycles((prev) => prev.map((c) => ((c._id || c.id) === cycle._id ? { ...c, ...updatedCycle } : c)));
      }
      showToast(res.data?.message || "Ghi nhận đợt thu hoạch thành công!", "success");
      setHarvestModal((prev) => ({
        ...prev,
        cycle: updatedCycle || cycle,
        activeTab: "batches",
        totalYield: "",
        wasteYield: "0",
        wasteRate: 0,
        netYield: 0,
        gradeA: "",
        gradeB: "",
        gradeC: "",
        proofImage: null,
        proofImagePreview: "",
        containersCount: "",
        tareWeight: "",
        notes: "",
        submitting: false,
        error: "",
      }));
      loadData(false);
    } catch (err) {
      setHarvestModal((prev) => ({
        ...prev,
        error: err?.response?.data?.message || "Không thể lưu đợt thu hoạch.",
        submitting: false,
      }));
    }
  };

  // TC-HARV-016, TC-HARV-023: Hủy đợt thu hoạch ghi nhầm số cân
  const handleCancelHarvestBatch = async () => {
    const { cycle, batch, reason } = cancelBatchModal;
    if (!cycle || !batch) return;
    if (!reason || !reason.trim()) {
      setCancelBatchModal((prev) => ({ ...prev, error: "Vui lòng nhập lý do hủy đợt thu hoạch (Bắt buộc theo quy trình VietGAP)." }));
      return;
    }

    setCancelBatchModal((prev) => ({ ...prev, submitting: true, error: "" }));
    try {
      const res = await api.post(`/crop-cycle/${cycle._id}/harvest-batch/${batch.batchId}/cancel`, {
        reason: reason.trim(),
      });
      const updatedCycle = res.data?.cycle;
      if (updatedCycle) {
        setCycles((prev) => prev.map((c) => ((c._id || c.id) === cycle._id ? { ...c, ...updatedCycle } : c)));
        if (harvestModal.cycle && (harvestModal.cycle._id || harvestModal.cycle.id) === (cycle._id || cycle.id)) {
          setHarvestModal((prev) => ({ ...prev, cycle: updatedCycle }));
        }
      }
      showToast(res.data?.message || `Đã hủy đợt thu hoạch ${batch.batchId}!`, "success");
      setCancelBatchModal({ isOpen: false, cycle: null, batch: null, reason: "", submitting: false, error: "" });
      loadData(false);
    } catch (err) {
      setCancelBatchModal((prev) => ({
        ...prev,
        error: err?.response?.data?.message || "Không thể hủy đợt thu hoạch.",
        submitting: false,
      }));
    }
  };

  // TC-HARV-017: Xem & In biên bản bàn giao nông sản từ vườn vào kho
  const handleOpenHandover = async (cycle, batch) => {
    try {
      const res = await api.get(`/crop-cycle/${cycle._id}/harvest-batch/${batch.batchId}/handover`);
      setHandoverModal({
        isOpen: true,
        data: res.data?.data,
      });
    } catch (err) {
      setHandoverModal({
        isOpen: true,
        data: {
          farmName: "Nông trại GHGreenhouseFarm",
          batchId: batch.batchId,
          cropName: cycle.crop?.name || "Nông sản sạch",
          variety: cycle.variety || "F1",
          cycleCode: cycle.cycleCode,
          cycleName: cycle.name,
          greenhouseName: batch.greenhouseName || "Nhà kính",
          bedName: batch.bedName || "Luống canh tác",
          harvestDate: batch.harvestDate,
          handoverTime: batch.createdAt || new Date().toISOString(),
          containersCount: batch.containersCount || 0,
          totalYield: batch.totalYield || 0,
          tareWeight: batch.tareWeight || 0,
          netYield: batch.netYield || 0,
          wasteYield: batch.wasteYield || 0,
          wasteRate: batch.wasteRate || 0,
          grades: {
            isGraded: batch.isGraded,
            gradeA: batch.gradeA || 0,
            gradeB: batch.gradeB || 0,
            gradeC: batch.gradeC || 0,
          },
          deliveredBy: batch.supervisorName || user?.name || "Kỹ thuật viên vườn",
          receivedBy: "Thủ kho tiếp nhận",
          notes: batch.notes || "",
          status: batch.status || "VALID"
        }
      });
    }
  };

  // TC-CYC-009: Xác nhận hoàn thành thu hoạch vụ mùa
  const handleConfirmHarvest = async () => {
    const { cycle, actualYield, harvestDate, harvestRating, notes, bedYields } = harvestModal;
    if (!cycle) return;

    if (actualYield === "" || actualYield === null || actualYield === undefined) {
      setHarvestModal((prev) => ({ ...prev, error: "Vui lòng nhập sản lượng thu hoạch thực tế." }));
      return;
    }
    const yieldNum = Number(actualYield);
    if (isNaN(yieldNum) || yieldNum <= 0) {
      setHarvestModal((prev) => ({ ...prev, error: "Sản lượng thu hoạch thực tế phải là số dương lớn hơn 0 kg." }));
      return;
    }

    setHarvestModal((prev) => ({ ...prev, submitting: true, error: "" }));

    const actualYieldDetails = (cycle.allocations || []).map((a) => {
      const bId = a.bed?._id || a.bed || a.bedId;
      return {
        bed: bId,
        bedName: a.bedName || a.bed?.name || "Luống",
        yield: bedYields[bId] !== undefined ? Number(bedYields[bId]) : Math.round((yieldNum / cycle.allocations.length) * 10) / 10,
        notes: "Đạt chuẩn thu hoạch",
      };
    });

    try {
      const payload = {
        actualYield: yieldNum,
        harvestDate,
        harvestRating,
        notes,
        actualYieldDetails,
        status: "COMPLETED",
      };
      const res = await api.post(`/crop-cycle/${cycle._id}/harvest`, payload).catch(() => {
        return api.put(`/crop-cycle/${cycle._id}`, payload);
      });

      const updated = res.data?.data;
      if (updated) {
        setCycles((prev) => prev.map((c) => ((c._id || c.id) === cycle._id ? { ...c, ...updated } : c)));
      }
      showToast("Hoàn thành vụ mùa thành công.", "success");
      setHarvestModal({
        isOpen: false,
        cycle: null,
        actualYield: "",
        harvestDate: new Date().toISOString().slice(0, 10),
        harvestRating: "loai_1",
        notes: "",
        bedYields: {},
        submitting: false,
        error: "",
      });
      loadData(false);
    } catch (err) {
      setHarvestModal((prev) => ({
        ...prev,
        error: err?.response?.data?.message || "Không thể lưu kết quả thu hoạch vụ mùa.",
        submitting: false,
      }));
    }
  };

  // TC-CYC-027: Tải ảnh minh họa cho 4-5 mức độ phát triển của cây
  const handleUploadStageImage = async (cycleId, stageIndex, stageName, file) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showToast("Dung lượng ảnh không được vượt quá 5MB.", "error");
      return;
    }
    const allowed = ["image/jpeg", "image/png", "image/webp"];
    if (!allowed.includes(file.type)) {
      showToast("Chỉ hỗ trợ ảnh JPG, PNG hoặc WebP.", "error");
      return;
    }
    try {
      showToast(`Đang tải ảnh giai đoạn ${stageName}...`, "info");
      let imageUrl = "";
      const fd = new FormData();
      fd.append("image", file);
      try {
        const upRes = await api.post("/upload", fd, {
          headers: { "Content-Type": "multipart/form-data" },
        });
        imageUrl = upRes.data?.imageUrl || upRes.data?.url || "";
      } catch (uploadErr) {
        // Fallback base64
        imageUrl = await new Promise((res) => {
          const reader = new FileReader();
          reader.onload = () => res(reader.result);
          reader.readAsDataURL(file);
        });
      }

      const res = await api.post(`/crop-cycle/${cycleId}/growth-images`, {
        stageIndex,
        stageName,
        imageUrl,
      });
      const updatedCycle = res.data?.cycle || res.data?.data;
      if (updatedCycle) {
        setCycles((prev) => prev.map((c) => (c._id === cycleId ? { ...c, ...updatedCycle } : c)));
        if (historyModalCycle && historyModalCycle._id === cycleId) {
          setHistoryModalCycle((prev) => ({ ...prev, ...updatedCycle }));
        }
      } else {
        loadData(false);
      }
      showToast(`Đã lưu ảnh giai đoạn: ${stageName}`, "success");
    } catch (err) {
      showToast(err?.response?.data?.message || "Không thể tải lên ảnh giai đoạn sinh trưởng.", "error");
    }
  };

  // TC-CYC-025: Thêm nhật ký sinh trưởng cây trồng
  const handleAddNewGrowthLog = async (cycleId) => {
    if (!growthLogForm.condition && !growthLogForm.stageName) {
      showToast("Vui lòng nhập thông tin tình trạng sinh trưởng.", "error");
      return;
    }
    try {
      const res = await api.post(`/crop-cycle/${cycleId}/growth-log`, {
        stageName: growthLogForm.stageName,
        condition: growthLogForm.condition,
        imageUrl: growthLogForm.imageUrl,
      });
      const updatedCycle = res.data?.cycle || res.data?.data;
      if (updatedCycle) {
        setCycles((prev) => prev.map((c) => (c._id === cycleId ? { ...c, ...updatedCycle } : c)));
        if (historyModalCycle && historyModalCycle._id === cycleId) {
          setHistoryModalCycle((prev) => ({ ...prev, ...updatedCycle }));
        }
      } else {
        loadData(false);
      }
      setGrowthLogForm({
        stageName: "Gieo hạt / Cây con",
        condition: "",
        imageUrl: "",
      });
      showToast("Ghi nhận nhật ký sinh trưởng thành công.", "success");
    } catch (err) {
      showToast(err?.response?.data?.message || "Không thể ghi nhật ký sinh trưởng.", "error");
    }
  };

  const handleCreateCycle = async (e) => {
    e.preventDefault();
    if (!isStaffOrHigher) {
      showToast("Bạn cần quyền Kỹ thuật viên trở lên.", "error");
      return;
    }
    if (cycleTimeValidationError) {
      showToast(cycleTimeValidationError, "error");
      return;
    }
    if (!cycleForm.name || !cycleForm.greenhouse || !cycleForm.crop || !cycleForm.seedBatch) {
      showToast("Vui lòng nhập Tên vụ, Cây trồng, Lô hạt giống và chọn Nhà kính.", "error");
      return;
    }

    // TC-GH-011: Chặn tạo vụ mùa tại nhà kính đang bảo trì
    const targetGH = greenhouses.find(g => (g._id || g.id) === cycleForm.greenhouse);
    if (targetGH && (targetGH.status || "").toUpperCase() === "MAINTENANCE") {
      showToast("Không thể tạo vụ mùa tại nhà kính đang bảo trì.", "error");
      return;
    }

    // TC-CROP-017A: Chặn tạo vụ mùa với giống cây hoặc lô giống đã ngưng sử dụng
    const selCropObj = crops.find(c => String(c._id || c.id) === String(cycleForm.crop));
    if (selCropObj && (selCropObj.status === "inactive" || selCropObj.isActive === false)) {
      showToast(`Không thể tạo vụ mùa vì giống cây "${selCropObj.name}" đã ngưng sử dụng.`, "error");
      return;
    }
    const selSeedObj = seedBatches.find(s => String(s._id || s.id) === String(cycleForm.seedBatch));
    if (selSeedObj) {
      if (selSeedObj.status === "inactive") {
        showToast(`Không thể tạo vụ mùa vì lô hạt giống "${selSeedObj.batchCode}" đã ngưng sử dụng.`, "error");
        return;
      }
      if (selSeedObj.status === "disposed") {
        showToast(`Không thể tạo vụ mùa vì lô hạt giống "${selSeedObj.batchCode}" đã bị thanh lý/hủy.`, "error");
        return;
      }
      const expInfo = getSeedExpiryInfo(selSeedObj);
      if (expInfo.isExpired || selSeedObj.status === "expired") {
        showToast("Không thể sử dụng lô hạt giống đã hết hạn để tạo vụ mùa. Vui lòng chọn lô hạt giống còn hạn sử dụng.", "error");
        return;
      }
    }

    if (cycleQuantityError) {
      showToast(cycleQuantityError, "error");
      return;
    }

    let payload = { ...cycleForm };

    if (allocationMode === "multi") {
      if (!allocations || allocations.length === 0) {
        showToast("Chế độ Đa luống: Vui lòng chọn ít nhất 1 luống canh tác hoặc chạy Gợi ý phân bổ.", "error");
        return;
      }
      const totalAllocated = allocations.reduce((sum, a) => sum + (Number(a.allocatedQuantity) || 0), 0);
      if (totalAllocated <= 0) {
        showToast("Tổng số lượng cây phân bổ trên các luống phải lớn hơn 0.", "error");
        return;
      }

      const primaryAlloc = allocations.find((a) => a.isPrimary) || allocations[0];
      const primaryBedId = primaryAlloc.bed || primaryAlloc.bedId;

      payload.bed = primaryBedId;
      payload.plantedQuantity = totalAllocated;
      payload.allocations = allocations.map((a) => ({
        bed: a.bed || a.bedId,
        allocatedQuantity: Number(a.allocatedQuantity) || 0,
        density: Number(a.density) || 0,
        isPrimary: Boolean(a.isPrimary),
        notes: a.notes || "",
        areaUsed: Number(a.bedAreaM2 || a.areaUsed) || 0,
      }));
    } else {
      if (!cycleForm.greenhouse || !cycleForm.bed) {
        showToast("Vui lòng chọn Nhà kính và Luống canh tác.", "error");
        return;
      }
      payload.allocations = [
        {
          bed: cycleForm.bed,
          allocatedQuantity: Number(cycleForm.plantedQuantity) || 1,
          isPrimary: true,
        },
      ];
    }

    // TC-SEED-004: Kiểm tra tồn kho của lô hạt giống được chọn
    const selectedSeedObj = seedBatches.find(
      (s) => String(s._id || s.id) === String(cycleForm.seedBatch)
    );
    if (selectedSeedObj) {
      const neededQty = Number(payload.plantedQuantity) || 0;
      const currentEditingCycle = editingCycleId
        ? (cycles || []).find((c) => String(c._id) === String(editingCycleId))
        : null;
      const oldSeedBatchId = currentEditingCycle
        ? String(currentEditingCycle.seedBatch?._id || currentEditingCycle.seedBatch || "")
        : "";
      const isSameBatchAsOriginal = editingCycleId && oldSeedBatchId === String(selectedSeedObj._id || selectedSeedObj.id);
      const originalPlantedQty = isSameBatchAsOriginal ? Number(currentEditingCycle?.plantedQuantity || 0) : 0;

      if (isSameBatchAsOriginal) {
        // Cùng lô giống ban đầu: chỉ cần kiểm tra số lượng tăng thêm so với số lượng đã gieo
        const deltaQty = neededQty - originalPlantedQty;
        if (deltaQty > 0) {
          if (deltaQty > Number(selectedSeedObj.quantity)) {
            showToast(
              `Số lượng gieo trồng tăng thêm (${deltaQty} ${selectedSeedObj.unit}) vượt quá tồn kho khả dụng của lô giống '${selectedSeedObj.batchCode}' (còn ${selectedSeedObj.quantity} ${selectedSeedObj.unit}). Tối đa có thể gieo: ${originalPlantedQty + Number(selectedSeedObj.quantity)} ${selectedSeedObj.unit}.`,
              "error"
            );
            return;
          }
        }
      } else {
        // Tạo vụ mới hoặc đổi sang lô giống khác: Kiểm tra toàn bộ số lượng gieo trồng
        if (selectedSeedObj.status === "depleted" || Number(selectedSeedObj.quantity) <= 0) {
          showToast(
            `Lô giống '${selectedSeedObj.batchCode}' đã hết kho (depleted), vui lòng chọn lô hạt giống khác.`,
            "error"
          );
          return;
        }
        if (neededQty > Number(selectedSeedObj.quantity)) {
          showToast(
            `Số lượng gieo trồng (${neededQty} ${selectedSeedObj.unit}) vượt quá tồn kho còn lại của lô giống '${selectedSeedObj.batchCode}' (còn ${selectedSeedObj.quantity} ${selectedSeedObj.unit}).`,
            "error"
          );
          return;
        }
      }
    }

    setSaving(true);
    try {
      const endpoint = editingCycleId
        ? `/crop-cycle/${editingCycleId}`
        : "/crop-cycle";
      const res = await api[editingCycleId ? "put" : "post"](endpoint, payload);
      const savedCycle = res.data?.data;
      if (savedCycle) {
        if (editingCycleId) {
          setCycles((prev) => prev.map((c) => ((c._id || c.id) === editingCycleId ? { ...c, ...savedCycle } : c)));
        } else {
          setCycles((prev) => [savedCycle, ...prev]);
        }
      }
      showToast(
        editingCycleId ? "Cập nhật vụ trồng thành công!" : "Lập kế hoạch vụ trồng thành công!",
        "success"
      );
      setShowCycleForm(false);
      setEditingCycleId(null);
      setAllocationMode("single");
      setAllocations([]);
      setCycleForm({
        name: "",
        greenhouse: "",
        bed: "",
        crop: "",
        variety: "",
        seedBatch: "",
        plannedStartDate: new Date().toISOString().slice(0, 10),
        plannedEndDate: "",
        targetYield: 100,
        yieldUnit: "kg",
        plantedQuantity: 50,
        stage: "gieo_uom",
        status: "PLANNED",
        notes: "",
      });
      loadData(false);
    } catch (err) {
      showToast(err?.response?.data?.message || "Không thể lưu vụ trồng.", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleCreateSeedBatch = async (e) => {
    e.preventDefault();
    if (!isStaffOrHigher) {
      showToast("Bạn cần quyền Kỹ thuật viên trở lên.", "error");
      return;
    }
    let cropId = seedForm.crop;

    if (!cropId && newCropName.trim()) {
      try {
        const cropRes = await api.post("/crop", {
          name: newCropName.trim(),
          description: "",
          soilType: "Loamy",
        });
        const created = cropRes.data?.data;
        if (created?._id) {
          cropId = created._id;
          setCrops((prev) =>
            prev.some((c) => c._id === created._id) ? prev : [...prev, created]
          );
          setSeedForm((prev) => ({ ...prev, crop: created._id }));
          setNewCropName("");
          setShowNewCropForm(false);
        }
      } catch (cropErr) {
        console.error("Lỗi tự động tạo cây trồng:", cropErr);
      }
    }

    if (!cropId) {
      showToast("Vui lòng chọn loại cây trồng hoặc nhập tên cây trồng mới.", "error");
      return;
    }
    if (!seedForm.variety) {
      showToast("Vui lòng nhập tên giống chi tiết.", "error");
      return;
    }

    if (seedForm.quantity === "" || isNaN(Number(seedForm.quantity)) || Number(seedForm.quantity) <= 0) {
      setSeedFormErrors((prev) => ({ ...prev, quantity: "Số lượng hạt giống phải lớn hơn 0." }));
      showToast("Vui lòng nhập số lượng hạt giống hợp lệ.", "error");
      return;
    }

    // TC-SEED-005: Validation tỷ lệ nảy mầm (0 - 100%)
    if (seedForm.germinationRate !== "" && seedForm.germinationRate !== undefined && seedForm.germinationRate !== null) {
      const gRate = Number(seedForm.germinationRate);
      if (isNaN(gRate) || gRate < 0 || gRate > 100) {
        setSeedFormErrors((prev) => ({ ...prev, germinationRate: "Tỷ lệ nảy mầm phải là giá trị phần trăm từ 0% đến 100%." }));
        showToast("Tỷ lệ nảy mầm phải là giá trị phần trăm từ 0% đến 100%.", "error");
        return;
      }
    }

    // TC-SEED-005: Ràng buộc ngày hết hạn phải sau ngày nhập kho
    if (seedForm.importDate && seedForm.expiryDate) {
      const dImp = new Date(seedForm.importDate);
      const dExp = new Date(seedForm.expiryDate);
      if (dExp <= dImp) {
        showToast("Ngày hết hạn sử dụng của hạt giống phải diễn ra sau ngày nhập kho.", "error");
        return;
      }
    }

    setSaving(true);
    try {
      const payload = {
        ...seedForm,
        crop: cropId,
        quantity: Number(seedForm.quantity),
        germinationRate:
          seedForm.germinationRate !== "" && seedForm.germinationRate !== null && !isNaN(Number(seedForm.germinationRate))
            ? Number(seedForm.germinationRate)
            : null,
        importDate: seedForm.importDate || undefined,
        expiryDate: seedForm.expiryDate || undefined,
        growthDuration:
          seedForm.growthDuration !== "" && seedForm.growthDuration !== null && !isNaN(Number(seedForm.growthDuration))
            ? Number(seedForm.growthDuration)
            : null,
      };
      const endpoint = editingSeedId
        ? `/seed-batch/${editingSeedId}`
        : "/seed-batch";
      const res = await api[editingSeedId ? "put" : "post"](endpoint, payload);
      const savedSeed = res.data?.data;
      if (savedSeed) {
        if (editingSeedId) {
          setSeedBatches((prev) => prev.map((s) => ((s._id || s.id) === editingSeedId ? { ...s, ...savedSeed } : s)));
        } else {
          setSeedBatches((prev) => [savedSeed, ...prev]);
        }
      }
      showToast(
        editingSeedId ? "Cập nhật lô giống thành công!" : "Nhập lô giống mới thành công!",
        "success"
      );
      setShowSeedForm(false);
      setEditingSeedId(null);
      setSeedFormErrors({});
      setSeedForm({
        batchCode: "",
        crop: "",
        variety: "",
        supplier: "Viện Nông nghiệp / Công ty giống",
        quantity: "",
        unit: "hạt",
        origin: "Việt Nam",
        qualityStatus: "passed",
        status: "available",
        growthDuration: "",
        germinationRate: "",
        importDate: new Date().toISOString().slice(0, 10),
        expiryDate: "",
        description: "",
        notes: "",
      });
      loadData(false);
    } catch (err) {
      showToast(err?.response?.data?.message || "Không thể tạo lô giống.", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleCreateCrop = async () => {
    const name = newCropName.trim();
    if (!name) {
      showToast("Vui lòng nhập tên cây trồng mới.", "error");
      return;
    }

    setSaving(true);
    try {
      const response = await api.post("/crop", {
        name,
        description: "",
        soilType: "Loamy",
      });
      const createdCrop = response.data?.data;
      if (createdCrop?._id) {
        setCrops((prev) =>
          prev.some((c) => c._id === createdCrop._id) ? prev : [...prev, createdCrop]
        );
        setSeedForm((current) => ({ ...current, crop: createdCrop._id }));
        setNewCropName("");
        setShowNewCropForm(false);
        showToast(`Đã chọn cây "${createdCrop.name}" cho lô giống!`, "success");
      }
      await loadData();
    } catch (err) {
      showToast(err?.response?.data?.message || "Không thể tạo cây trồng mới.", "error");
    } finally {
      setSaving(false);
    }
  };

  // ── TC-CROP-006 & TC-CROP-005: VALIDATE FORM GIỐNG CÂY TRỒNG ──
  const validateCropForm = () => {
    const errs = {};
    const trimmedName = (cropForm.name || "").trim();

    // 1. Tên bắt buộc
    if (!trimmedName) {
      errs.name = "Trường này là bắt buộc.";
    } else {
      // 2. Chặn trùng tên (không phân biệt chữ hoa/thường)
      const dup = (crops || []).find(
        (c) =>
          c.name?.trim().toLowerCase() === trimmedName.toLowerCase() &&
          String(c._id || c.id) !== String(editingCropId || "")
      );
      if (dup) {
        errs.name = "Tên giống cây này đã tồn tại trong danh mục. Vui lòng nhập tên khác.";
      }
    }

    // 3. Thời gian sinh trưởng
    const gVal = cropForm.growthDays;
    if (gVal === "" || gVal === null || gVal === undefined) {
      errs.growthDays = "Trường này là bắt buộc.";
    } else {
      const num = Number(gVal);
      if (isNaN(num) || num < 1 || !Number.isInteger(num)) {
        errs.growthDays = "Thời gian sinh trưởng phải là số nguyên dương lớn hơn hoặc bằng 1 ngày.";
      }
    }

    return errs;
  };

  const handleStartCreateCrop = () => {
    setCropForm(initialCropForm);
    setEditingCropId(null);
    setCropFormErrors({});
    setCropImageFile(null);
    setCropImagePreview(null);
    setShowCropForm(true);
  };

  const handleStartEditCrop = (crop) => {
    setEditingCropId(crop._id || crop.id);
    setCropForm({
      name: crop.name || "",
      scientificName: crop.scientificName || "",
      categoryName: crop.categoryName || "Rau",
      quantity: crop.quantity != null ? String(crop.quantity) : "",
      growthDays: crop.growthDays || (crop.harvestTime ? String(Math.round(crop.harvestTime)) : ""),
      soilType: crop.soilType || "Loamy",
      minTemp: crop.minTemp != null ? String(crop.minTemp) : "",
      maxTemp: crop.maxTemp != null ? String(crop.maxTemp) : "",
      minHumidity: crop.minHumidity != null ? String(crop.minHumidity) : "",
      maxHumidity: crop.maxHumidity != null ? String(crop.maxHumidity) : "",
      expectedYield: crop.expectedYield != null ? String(crop.expectedYield) : "",
      yieldUnit: crop.yieldUnit || "kg/m²",
      description: crop.description || "",
      status: crop.status || "active",
      stages: Array.isArray(crop.stages) && crop.stages.length > 0 ? crop.stages : initialCropForm.stages,
    });
    setCropFormErrors({});
    setCropImageFile(null);
    setCropImagePreview(crop.image || null);
    setShowCropForm(true);
  };

  const handleSaveCrop = async (e) => {
    e.preventDefault();
    if (!isStaffOrHigher) {
      showToast("Bạn cần quyền Kỹ thuật viên trở lên.", "error");
      return;
    }

    const errs = validateCropForm();
    if (Object.keys(errs).length > 0) {
      setCropFormErrors(errs);
      return;
    }

    setSaving(true);
    try {
      if (cropImageFile) {
        const formData = new FormData();
        formData.append("name", cropForm.name.trim());
        formData.append("scientificName", (cropForm.scientificName || "").trim());
        formData.append("categoryName", cropForm.categoryName || "Rau");
        formData.append("growthDays", cropForm.growthDays);
        formData.append("harvestTime", cropForm.growthDays);
        formData.append("soilType", cropForm.soilType || "Loamy");
        if (cropForm.quantity !== "" && cropForm.quantity !== null) {
          formData.append("quantity", cropForm.quantity);
        }
        if (cropForm.minTemp !== "") formData.append("minTemp", cropForm.minTemp);
        if (cropForm.maxTemp !== "") formData.append("maxTemp", cropForm.maxTemp);
        if (cropForm.minHumidity !== "") formData.append("minHumidity", cropForm.minHumidity);
        if (cropForm.maxHumidity !== "") formData.append("maxHumidity", cropForm.maxHumidity);
        if (cropForm.expectedYield !== "") formData.append("expectedYield", cropForm.expectedYield);
        formData.append("yieldUnit", cropForm.yieldUnit || "kg/m²");
        formData.append("description", cropForm.description || "");
        formData.append("status", cropForm.status || "active");
        formData.append("image", cropImageFile);

        if (editingCropId) {
          await api.put(`/crop/${editingCropId}`, formData);
        } else {
          await api.post("/crop", formData);
        }
      } else {
        const payload = {
          name: cropForm.name.trim(),
          scientificName: (cropForm.scientificName || "").trim(),
          categoryName: cropForm.categoryName || "Rau",
          growthDays: Number(cropForm.growthDays),
          harvestTime: Number(cropForm.growthDays),
          soilType: cropForm.soilType || "Loamy",
          quantity: (cropForm.quantity !== "" && cropForm.quantity !== null) ? Number(cropForm.quantity) : null,
          minTemp: cropForm.minTemp !== "" ? Number(cropForm.minTemp) : null,
          maxTemp: cropForm.maxTemp !== "" ? Number(cropForm.maxTemp) : null,
          minHumidity: cropForm.minHumidity !== "" ? Number(cropForm.minHumidity) : null,
          maxHumidity: cropForm.maxHumidity !== "" ? Number(cropForm.maxHumidity) : null,
          expectedYield: cropForm.expectedYield !== "" ? Number(cropForm.expectedYield) : null,
          yieldUnit: cropForm.yieldUnit || "kg/m²",
          description: cropForm.description || "",
          status: cropForm.status || "active",
          stages: cropForm.stages || [],
        };

        if (editingCropId) {
          await api.put(`/crop/${editingCropId}`, payload);
        } else {
          await api.post("/crop", payload);
        }
      }

      showToast(
        editingCropId
          ? `Đã cập nhật giống cây "${cropForm.name.trim()}" thành công!`
          : `Đã tạo giống cây "${cropForm.name.trim()}" thành công!`,
        "success"
      );
      setShowCropForm(false);
      setEditingCropId(null);
      setCropImageFile(null);
      setCropImagePreview(null);
      setCropForm(initialCropForm);
      setCropFormErrors({});
      await loadData();
    } catch (err) {
      console.error("Lỗi khi lưu giống cây:", err);
      const serverMsg = err.response?.data?.message || err.message || "Không thể lưu giống cây trồng.";
      if (err.response?.status === 409 || serverMsg.includes("đã tồn tại")) {
        setCropFormErrors((prev) => ({
          ...prev,
          name: "Tên giống cây này đã tồn tại trong danh mục. Vui lòng nhập tên khác.",
        }));
      }
      showToast(serverMsg, "error");
    } finally {
      setSaving(false);
    }
  };

  // ── TC-CROP-003: XÓA GIỐNG CÂY TRỒNG VỚI RÀNG BUỘC TOÀN VẸN ──
  const handleConfirmDeleteCrop = async () => {
    if (!deleteCropModal.crop) return;
    const crop = deleteCropModal.crop;
    setDeleteCropModal((prev) => ({ ...prev, isLoading: true }));
    try {
      const res = await api.delete(`/crop/${crop._id || crop.id}`);
      showToast(res.data?.message || `Đã xóa giống cây "${crop.name}" thành công!`, "success");
      setDeleteCropModal({ isOpen: false, crop: null, isLoading: false });
      await loadData();
    } catch (err) {
      console.error("Lỗi xóa giống cây:", err);
      const msg = err.response?.data?.message || "Không thể xóa giống cây trồng.";
      showToast(msg, "error");
      setDeleteCropModal((prev) => ({ ...prev, isLoading: false }));
    }
  };

  // ── TC-CROP-017: TẠM NGƯNG SỬ DỤNG VÀ KÍCH HOẠT LẠI ──
  const handleOpenDeactivate = (item, type = "crop") => {
    setDeactivateModal({
      isOpen: true,
      item,
      type,
      reason: "Không còn phù hợp với kế hoạch canh tác",
      note: "",
      isLoading: false,
    });
  };

  const handleConfirmDeactivate = async () => {
    const { item, type, reason, note } = deactivateModal;
    if (!item) return;
    setDeactivateModal((prev) => ({ ...prev, isLoading: true }));
    try {
      if (type === "crop") {
        await api.post(`/crop/${item._id || item.id}/toggle-status`, {
          status: "inactive",
          reason: reason || "Không còn phù hợp với kế hoạch canh tác",
          note: note || "",
        });
        showToast(`Đã chuyển giống cây "${item.name}" sang trạng thái Ngưng sử dụng.`, "success");
      } else if (type === "seed") {
        await api.put(`/seed-batch/${item._id || item.id}`, {
          status: "inactive",
          deactivationReason: reason || "Không còn phù hợp với kế hoạch canh tác",
          deactivationNote: note || "",
        });
        showToast(`Đã chuyển lô hạt giống "${item.batchCode}" sang trạng thái Ngưng sử dụng.`, "success");
      }
      setDeactivateModal({ isOpen: false, item: null, type: "crop", reason: "", note: "", isLoading: false });
      await loadData();
    } catch (err) {
      console.error("Lỗi ngưng sử dụng:", err);
      showToast(err.response?.data?.message || "Không thể chuyển trạng thái ngưng sử dụng.", "error");
      setDeactivateModal((prev) => ({ ...prev, isLoading: false }));
    }
  };

  const handleReactivateItem = async (item, type = "crop") => {
    try {
      if (type === "crop") {
        await api.post(`/crop/${item._id || item.id}/toggle-status`, {
          status: "active",
        });
        showToast(`Đã kích hoạt lại giống cây "${item.name}".`, "success");
      } else if (type === "seed") {
        await api.put(`/seed-batch/${item._id || item.id}`, {
          status: "available",
        });
        showToast(`Đã kích hoạt lại lô hạt giống "${item.batchCode}".`, "success");
      }
      await loadData();
    } catch (err) {
      showToast(err.response?.data?.message || "Không thể kích hoạt lại.", "error");
    }
  };

  // ── TC-CROP-016 & TC-CROP-016A: XUẤT DANH MỤC GIỐNG CÂY RA EXCEL ──
  const handleExportCropExcel = () => {
    if (!filteredCrops || filteredCrops.length === 0) {
      showToast("Không có dữ liệu giống cây trồng để xuất Excel.", "error");
      return;
    }

    try {
      const now = new Date();
      const exportTime = now.toLocaleString("vi-VN", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });

      const todayStr = now.toISOString().slice(0, 10).replace(/-/g, ""); // YYYYMMDD format

      const headerTitle = [["DANH MỤC GIỐNG CÂY TRỒNG - HỆ THỐNG NÔNG TRẠI GHGREENHOUSE"]];
      const headerSubtitle = [[`Thời điểm xuất: ${exportTime} | Tổng số giống cây: ${filteredCrops.length}`]];
      const headerFilter = [[`Bộ lọc: Danh mục = ${cropCategoryFilter === 'all' ? 'Tất cả' : cropCategoryFilter} | Trạng thái = ${cropStatusFilter === 'all' ? 'Tất cả' : (cropStatusFilter === 'active' ? 'Đang sử dụng' : 'Ngưng sử dụng')} | Tìm kiếm = "${cropSearch || 'Tất cả'}"`]];
      const emptyRow = [[]];

      const columns = [
        "STT",
        "Tên giống cây",
        "Tên khoa học",
        "Danh mục / Nhóm cây",
        "Số lượng tồn kho",
        "Số ngày sinh trưởng",
        "Nhiệt độ thích hợp (°C)",
        "Độ ẩm thích hợp (%)",
        "Năng suất dự kiến",
        "Trạng thái sử dụng",
        "Lý do ngưng (nếu có)",
        "Ngày tạo"
      ];

      const rows = filteredCrops.map((c, idx) => {
        const tempRange = (c.minTemp != null || c.maxTemp != null)
          ? `${c.minTemp ?? "—"}°C - ${c.maxTemp ?? "—"}°C`
          : "—";
        const humRange = (c.minHumidity != null || c.maxHumidity != null)
          ? `${c.minHumidity ?? "—"}% - ${c.maxHumidity ?? "—"}%`
          : "—";
        const yieldStr = c.expectedYield ? `${c.expectedYield} ${c.yieldUnit || "kg/m²"}` : "—";
        const stText = (c.status === "inactive" || c.isActive === false) ? "Ngưng sử dụng" : "Đang sử dụng";
        const createdDate = c.createdAt ? new Date(c.createdAt).toLocaleDateString("vi-VN") : "—";
        const gDays = c.growthDays || (c.harvestTime ? Math.round(c.harvestTime) : "—");

        return [
          idx + 1,
          c.name || "—",
          c.scientificName || "—",
          c.categoryName || "Rau",
          c.quantity != null ? c.quantity : "—",
          gDays,
          tempRange,
          humRange,
          yieldStr,
          stText,
          c.deactivationReason || "—",
          createdDate
        ];
      });

      const sheetData = [
        ...headerTitle,
        ...headerSubtitle,
        ...headerFilter,
        ...emptyRow,
        columns,
        ...rows
      ];

      const ws = XLSX.utils.aoa_to_sheet(sheetData);

      ws["!cols"] = [
        { wch: 6 },  // STT
        { wch: 26 }, // Tên giống cây
        { wch: 22 }, // Tên khoa học
        { wch: 18 }, // Danh mục
        { wch: 18 }, // Số lượng tồn kho
        { wch: 20 }, // Số ngày sinh trưởng
        { wch: 24 }, // Nhiệt độ
        { wch: 22 }, // Độ ẩm
        { wch: 20 }, // Năng suất
        { wch: 20 }, // Trạng thái
        { wch: 28 }, // Lý do ngưng
        { wch: 16 }, // Ngày tạo
      ];

      const lastRow = sheetData.length;
      ws["!autofilter"] = { ref: `A5:L${lastRow}` };

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Crop_Catalog");

      const filename = `Crop_Catalog_${todayStr}.xlsx`;
      XLSX.writeFile(wb, filename);

      showToast(`Đã xuất ${filteredCrops.length} giống cây sang tệp "${filename}" thành công!`, "success");
    } catch (err) {
      console.error("Lỗi xuất Excel giống cây:", err);
      showToast("Không thể xuất file Excel. Vui lòng thử lại sau.", "error");
    }
  };

  // ── TC-SEED-018 & TC-SEED-018A: XUẤT DANH SÁCH LÔ HẠT GIỐNG RA EXCEL ──
  const handleExportSeedExcel = () => {
    if (!filteredSeeds || filteredSeeds.length === 0) {
      showToast("Không có dữ liệu lô hạt giống để xuất Excel.", "error");
      return;
    }

    try {
      const now = new Date();
      const exportTime = now.toLocaleString("vi-VN", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });

      const todayStr = now.toISOString().slice(0, 10).replace(/-/g, ""); // YYYYMMDD format

      const headerTitle = [["BÁO CÁO TỒN KHO LÔ HẠT GIỐNG F1 - HỆ THỐNG NÔNG TRẠI GHGREENHOUSE"]];
      const headerSubtitle = [[`Thời điểm xuất: ${exportTime} | Tổng số lô giống: ${filteredSeeds.length}`]];
      const headerFilter = [[`Bộ lọc: Cây trồng = ${cascadeFilters.cropName === 'all' ? 'Tất cả' : cascadeFilters.cropName} | Tình trạng kho = ${seedStatusFilter === 'all' ? 'Tất cả' : seedStatusFilter} | Tìm kiếm = "${seedSearch || 'Tất cả'}"`]];
      const emptyRow = [[]];

      const columns = [
        "STT",
        "Mã lô hạt giống",
        "Tên giống cây",
        "Giống chi tiết",
        "Nhà cung cấp",
        "Xuất xứ",
        "Ngày nhập kho",
        "Ngày hết hạn",
        "Tổng số lượng nhập",
        "Số lượng còn lại",
        "Đơn vị tính",
        "Tỷ lệ nảy mầm (%)",
        "Chu kỳ sinh trưởng (ngày)",
        "Tình trạng kiểm định",
        "Trạng thái kho",
        "Cảnh báo hạn dùng",
        "Số lượng đã thanh lý",
        "Lý do thanh lý / ngưng dùng",
        "Ghi chú",
      ];

      const rows = filteredSeeds.map((s, idx) => {
        const expInfo = getSeedExpiryInfo(s);
        const importDateStr = s.importDate || s.receivedDate ? new Date(s.importDate || s.receivedDate).toLocaleDateString("vi-VN") : "—";
        const expiryDateStr = s.expiryDate ? new Date(s.expiryDate).toLocaleDateString("vi-VN") : "—";
        const initialQty = s.initialQuantity != null ? s.initialQuantity : (s.quantity ?? "—");
        const germRateStr = s.germinationRate != null ? `${s.germinationRate}%` : "—";
        const growthDurStr = s.growthDuration ? `${s.growthDuration} ngày` : "—";
        const qualityStr = s.qualityStatus === "passed" ? "Đạt chuẩn F1" : s.qualityStatus === "testing" ? "Đang thử nghiệm" : "Không đạt";

        let statusStr = "Còn hàng";
        if (s.status === "disposed") statusStr = "Đã thanh lý";
        else if (s.status === "inactive") statusStr = "Ngưng sử dụng";
        else if (s.status === "expired" || expInfo.isExpired) statusStr = "Đã hết hạn";
        else if (s.status === "depleted" || Number(s.quantity) <= 0) statusStr = "Hết kho";
        else if (s.status === "reserved") statusStr = "Đã giữ";

        let alertExpiry = "Bình thường";
        if (expInfo.isExpired) alertExpiry = `Đã hết hạn (${Math.abs(expInfo.daysLeft)} ngày trước)`;
        else if (expInfo.isNearExpiry) alertExpiry = `Sắp hết hạn (còn ${expInfo.daysLeft} ngày)`;

        const reason = s.disposalReason || s.deactivationReason || "—";
        const notes = s.disposalNote || s.deactivationNote || s.notes || s.description || "—";

        return [
          idx + 1,
          s.batchCode || "—",
          s.crop?.name || "—",
          s.variety || "—",
          s.supplier || "—",
          s.origin || "—",
          importDateStr,
          expiryDateStr,
          initialQty,
          s.quantity ?? 0,
          s.unit || "hạt",
          germRateStr,
          growthDurStr,
          qualityStr,
          statusStr,
          alertExpiry,
          s.disposedQuantity || 0,
          reason,
          notes,
        ];
      });

      const sheetData = [
        ...headerTitle,
        ...headerSubtitle,
        ...headerFilter,
        ...emptyRow,
        columns,
        ...rows
      ];

      const ws = XLSX.utils.aoa_to_sheet(sheetData);
      ws["!cols"] = [
        { wch: 6 },  // STT
        { wch: 18 }, // Mã lô
        { wch: 22 }, // Tên cây
        { wch: 24 }, // Giống chi tiết
        { wch: 25 }, // NCC
        { wch: 14 }, // Xuất xứ
        { wch: 14 }, // Ngày nhập
        { wch: 14 }, // Ngày hết hạn
        { wch: 18 }, // Tổng nhập
        { wch: 16 }, // Còn lại
        { wch: 12 }, // Đơn vị
        { wch: 18 }, // Tỷ lệ nảy mầm
        { wch: 22 }, // Chu kỳ
        { wch: 20 }, // Kiểm định
        { wch: 18 }, // Trạng thái
        { wch: 24 }, // Cảnh báo hạn
        { wch: 20 }, // Đã thanh lý
        { wch: 30 }, // Lý do
        { wch: 30 }, // Ghi chú
      ];

      const lastRow = sheetData.length;
      ws["!autofilter"] = { ref: `A5:S${lastRow}` };

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Seed_Inventory");

      const filename = `Seed_Inventory_${todayStr}.xlsx`;
      XLSX.writeFile(wb, filename);

      showToast(`Đã xuất ${filteredSeeds.length} lô giống sang tệp "${filename}" thành công!`, "success");
    } catch (err) {
      console.error("Lỗi xuất Excel lô giống:", err);
      showToast("Lỗi khi xuất file Excel lô hạt giống.", "error");
    }
  };

  // ── TC-SEED-017 & TC-SEED-017A: QUẢN LÝ THANH LÝ LÔ HẠT GIỐNG ──
  const handleOpenDispose = (seed) => {
    setDisposeModal({
      isOpen: true,
      seed,
      reason: "Hạt giống hết hạn",
      customReason: "",
      isFullDisposal: true,
      disposedQuantity: seed.quantity,
      notes: "",
      error: "",
      submitting: false,
    });
  };

  const handleCloseDispose = () => {
    setDisposeModal((prev) => ({ ...prev, isOpen: false, seed: null, error: "" }));
  };

  const handleConfirmDispose = async () => {
    const { seed, reason, customReason, isFullDisposal, disposedQuantity, notes } = disposeModal;
    if (!seed) return;

    const finalReason = reason === "Lý do khác" ? customReason.trim() : reason;
    if (!finalReason) {
      setDisposeModal((prev) => ({ ...prev, error: "Vui lòng chọn hoặc nhập lý do hủy/thanh lý lô giống." }));
      return;
    }

    let qtyToDispose = Number(seed.quantity);
    if (!isFullDisposal) {
      if (disposedQuantity === "" || disposedQuantity === undefined || disposedQuantity === null) {
        setDisposeModal((prev) => ({ ...prev, error: "Vui lòng nhập số lượng cần thanh lý." }));
        return;
      }
      qtyToDispose = Number(disposedQuantity);
      if (isNaN(qtyToDispose) || qtyToDispose <= 0) {
        setDisposeModal((prev) => ({ ...prev, error: "Số lượng thanh lý phải lớn hơn 0." }));
        return;
      }
      if (qtyToDispose > Number(seed.quantity)) {
        setDisposeModal((prev) => ({
          ...prev,
          error: `Số lượng thanh lý (${qtyToDispose} ${seed.unit}) vượt quá số lượng tồn kho khả dụng (${seed.quantity} ${seed.unit}).`,
        }));
        return;
      }
    }

    setDisposeModal((prev) => ({ ...prev, submitting: true, error: "" }));
    try {
      const res = await api.post(`/seed-batch/${seed._id || seed.id}/dispose`, {
        reason: finalReason,
        isFullDisposal,
        disposedQuantity: qtyToDispose,
        notes: (notes || "").trim(),
      });
      const updated = res.data?.data;
      if (updated) {
        setSeedBatches((prev) =>
          prev.map((s) => ((s._id || s.id) === (seed._id || seed.id) ? { ...s, ...updated } : s))
        );
      }
      showToast(`Đã thanh lý ${qtyToDispose} ${seed.unit} từ lô giống "${seed.batchCode}" thành công!`, "success");
      handleCloseDispose();
      loadData(false);
    } catch (err) {
      setDisposeModal((prev) => ({
        ...prev,
        error: err?.response?.data?.message || "Không thể thực hiện thanh lý lô giống.",
        submitting: false,
      }));
    }
  };

  // ── TC-CROP-012 & TC-CROP-012A: TÍNH TOÁN VÀ KIỂM TRA TIMELINE GIAI ĐOẠN SINH TRƯỞNG ──
  const calculateCycleStagesTimeline = (cycle) => {
    if (!cycle) return { stages: [], totalDays: 0, growthDays: 0, hasMismatch: false };
    const cropObj = cycle.crop && typeof cycle.crop === "object"
      ? cycle.crop
      : crops.find((c) => String(c._id || c.id) === String(cycle.crop));

    const growthDays = Number(cropObj?.growthDays || cropObj?.harvestTime || 75);
    const configuredStages = (cropObj?.stages && cropObj.stages.length > 0)
      ? cropObj.stages
      : [
          { name: "Gieo hạt / Gieo mạ", durationDays: Math.max(3, Math.round(growthDays * 0.1)), order: 1 },
          { name: "Cây con", durationDays: Math.max(5, Math.round(growthDays * 0.2)), order: 2 },
          { name: "Sinh trưởng thân lá", durationDays: Math.max(10, Math.round(growthDays * 0.35)), order: 3 },
          { name: "Ra hoa đậu quả & Nuôi quả", durationDays: Math.max(10, Math.round(growthDays * 0.25)), order: 4 },
          { name: "Thu hoạch & Hoàn tất", durationDays: Math.max(5, growthDays - (Math.round(growthDays * 0.1) + Math.round(growthDays * 0.2) + Math.round(growthDays * 0.35) + Math.round(growthDays * 0.25))), order: 5 },
        ];

    const totalDays = configuredStages.reduce((sum, s) => sum + (Number(s.durationDays) || 0), 0);
    const hasMismatch = totalDays !== growthDays;

    const baseStart = new Date(cycle.actualStartDate || cycle.plannedStartDate || Date.now());
    let currentOffset = 0;
    const now = new Date();

    const computedStages = configuredStages.map((s, idx) => {
      const dur = Number(s.durationDays) || 0;
      const sDate = new Date(baseStart.getTime() + currentOffset * 86400000);
      const eDate = new Date(sDate.getTime() + dur * 86400000);
      currentOffset += dur;

      let st = "upcoming";
      if (cycle.status === "COMPLETED") {
        st = "completed";
      } else if (cycle.status === "CANCELLED") {
        st = "upcoming";
      } else if (now > eDate) {
        st = "completed";
      } else if (now >= sDate && now <= eDate) {
        st = "active";
      } else {
        st = "upcoming";
      }

      return {
        ...s,
        index: idx + 1,
        startDateStr: sDate.toLocaleDateString("vi-VN"),
        endDateStr: eDate.toLocaleDateString("vi-VN"),
        status: st,
      };
    });

    return {
      stages: computedStages,
      totalDays,
      growthDays,
      hasMismatch,
      cropName: cropObj?.name || cycle.variety || "Giống cây",
    };
  };

  const updateCycleStatus = async (id, status, stage = null, note = "") => {
    if (!isStaffOrHigher) {
      showToast("Bạn cần quyền Kỹ thuật viên trở lên.", "error");
      return;
    }
    setActionLoadingId(id);
    try {
      const payload = { status };
      if (stage) payload.stage = stage;
      if (note) payload.statusNote = note;
      const res = await api.put(`/crop-cycle/${id}`, payload);
      const updated = res.data?.data;
      setCycles((prev) =>
        prev.map((c) => ((c._id || c.id) === id ? { ...c, ...(updated || payload) } : c))
      );
      loadData(false);

      let successMsg = `Đã cập nhật trạng thái vụ mùa sang "${status}".`;
      if (status === "ACTIVE") {
        successMsg = "Bắt đầu vụ mùa thành công.";
      } else if (status === "HARVESTING") {
        successMsg = "Chuyển sang giai đoạn thu hoạch thành công.";
      } else if (status === "COMPLETED") {
        successMsg = "Hoàn thành vụ mùa thành công.";
      } else if (status === "CANCELLED") {
        successMsg = "Hủy vụ mùa thành công.";
      }
      showToast(successMsg, "success");
    } catch (err) {
      showToast(err?.response?.data?.message || "Lỗi cập nhật trạng thái vụ trồng.", "error");
      throw err;
    } finally {
      setActionLoadingId(null);
    }
  };

  const triggerHarvestCycle = (cycle) => {
    if (!isStaffOrHigher) {
      showToast("Bạn không có quyền chuyển trạng thái thu hoạch.", "error");
      return;
    }
    setConfirmModal({
      isOpen: true,
      type: "harvest_cycle",
      data: cycle,
      title: "Xác nhận bắt đầu thu hoạch vụ mùa",
      message: `Chuyển trạng thái vụ "${cycle.name}" sang giai đoạn THU HOẠCH. Nhập ghi chú bắt đầu thu hoạch:`,
      confirmText: "🌾 Bắt đầu thu hoạch",
      confirmClass: "primary",
      inputValue: "Bắt đầu thu hoạch theo tiêu chuẩn VietGAP",
    });
  };

  // TC-HARV-005 -> TC-HARV-027: Mở form thu hoạch đợt / quản lý đợt / hoàn tất vụ
  const triggerOpenHarvestBatchModal = (cycle, tab = "record") => {
    if (!isManagerOrHigher) {
      showToast("Chỉ Quản lý hoặc Quản trị viên mới có quyền quản lý và ghi nhận thu hoạch.", "error");
      return;
    }
    const primaryBedId = String(cycle.bed?._id || cycle.bed || (cycle.allocations?.[0]?.bed?._id || cycle.allocations?.[0]?.bed) || "");
    const initialBedYields = {};
    if (Array.isArray(cycle.allocations) && cycle.allocations.length > 0) {
      cycle.allocations.forEach((a) => {
        const bId = String(a.bed?._id || a.bed || a.bedId);
        initialBedYields[bId] = "";
      });
    }

    let storedUser = null;
    try {
      storedUser = JSON.parse(localStorage.getItem("user") || "null");
    } catch {
      storedUser = null;
    }
    const defaultSupervisor = storedUser?._id || storedUser?.id || "";

    setHarvestModal({
      isOpen: true,
      cycle,
      activeTab: tab,
      harvestDate: new Date().toISOString().slice(0, 10),
      totalYield: "",
      wasteYield: "0",
      wasteRate: 0,
      netYield: 0,
      isGraded: false,
      gradeA: "",
      gradeB: "",
      gradeC: "",
      bedId: primaryBedId,
      supervisorId: defaultSupervisor,
      harvestTeam: "",
      proofImage: null,
      proofImagePreview: "",
      containersCount: "",
      tareWeight: "",
      harvestRating: cycle.harvestRating || "Tốt",
      notes: "",
      actualYield: cycle.actualYield ? String(cycle.actualYield) : "",
      bedYields: initialBedYields,
      submitting: false,
      error: "",
    });
  };

  // TC-CYC-009, TC-CYC-009A, TC-CYC-024: Mở form xác nhận hoàn tất thu hoạch và đánh giá sản lượng
  const triggerCompleteCycle = (cycle) => {
    triggerOpenHarvestBatchModal(cycle, "complete");
  };

  // TC-CYC-005: Hủy vụ trồng do sự cố bất khả kháng / thiên tai
  const triggerCancelCycle = (cycle) => {
    if (!isStaffOrHigher) {
      showToast("Bạn không có quyền hủy vụ mùa.", "error");
      return;
    }
    setConfirmModal({
      isOpen: true,
      type: "cancel_cycle",
      data: cycle,
      title: "Xác nhận hủy vụ trồng (Bất khả kháng)",
      message: `Hủy vụ mùa "${cycle.name}" (${cycle.cycleCode}) do sự cố thiên tai hoặc sâu bệnh nặng. Trạng thái vụ mùa sẽ đổi thành "CANCELLED" và toàn bộ luống canh tác liên kết sẽ tự động được giải phóng về trạng thái "Đang cải tạo".`,
      confirmText: "🚫 Xác nhận hủy vụ",
      confirmClass: "danger",
      inputValue: "Ngập úng cục bộ do mưa bão",
    });
  };

  const triggerDeleteCycle = (cycle) => {
    if (!isStaffOrHigher) {
      showToast("Bạn không có quyền xóa vụ trồng.", "error");
      return;
    }
    setConfirmModal({
      isOpen: true,
      type: "delete_cycle",
      data: cycle,
      title: "Xác nhận xóa vụ trồng",
      message: `Bạn có chắc chắn muốn xóa vụ trồng "${cycle.name}" (${cycle.cycleCode})? Dữ liệu vụ trồng và vị trí luống liên kết sẽ được giải phóng.`,
      confirmText: "🗑️ Xóa vĩnh viễn",
      confirmClass: "danger",
      inputValue: "",
    });
  };

  const triggerDeleteSeed = (seed) => {
    if (!isStaffOrHigher) {
      showToast("Bạn không có quyền xóa lô giống.", "error");
      return;
    }
    setConfirmModal({
      isOpen: true,
      type: "delete_seed",
      data: seed,
      title: "Xác nhận xóa lô hạt giống",
      message: `Bạn có chắc chắn muốn xóa lô giống "${seed.variety}" (Mã: ${seed.batchCode}) khỏi kho?`,
      confirmText: "🗑️ Xóa lô giống",
      confirmClass: "danger",
      inputValue: "",
    });
  };

  const triggerRecordLoss = (cycle) => {
    if (!isStaffOrHigher) {
      showToast("Bạn không có quyền cập nhật hao hụt.", "error");
      return;
    }
    setConfirmModal({
      isOpen: true,
      type: "record_loss",
      data: cycle,
      title: "Ghi nhận cây bị chết / hao hụt",
      message: `Nhập số lượng cây bị hao hụt cần cộng thêm vào vụ "${cycle.name}":`,
      confirmText: "📉 Ghi nhận hao hụt",
      confirmClass: "warning",
      inputValue: "1",
    });
  };

  const handleModalConfirm = async () => {
    const { type, data, inputValue } = confirmModal;
    if (!data) return;

    setConfirmModal((prev) => ({ ...prev, isLoading: true }));

    try {
      if (type === "delete_cycle") {
        await api.delete(`/crop-cycle/${data._id}`);
        setCycles((prev) => prev.filter((c) => (c._id || c.id) !== data._id));
        showToast("Xóa vụ trồng thành công.", "success");
        loadData(false);
      } else if (type === "delete_seed") {
        await api.delete(`/seed-batch/${data._id}`);
        setSeedBatches((prev) => prev.filter((s) => (s._id || s.id) !== data._id));
        showToast("Xóa lô giống thành công.", "success");
        loadData(false);
      } else if (type === "record_loss") {
        const addCount = Number(inputValue);
        if (isNaN(addCount) || addCount <= 0) {
          showToast("Vui lòng nhập số lượng hợp lệ.", "error");
          setConfirmModal((prev) => ({ ...prev, isLoading: false }));
          return;
        }
        const deadQuantity = Number(data.deadQuantity || 0) + addCount;
        await api.put(`/crop-cycle/${data._id}`, { deadQuantity });
        setCycles((prev) =>
          prev.map((c) => ((c._id || c.id) === data._id ? { ...c, deadQuantity } : c))
        );
        showToast(`Đã ghi nhận thêm ${addCount} cây hao hụt cho vụ ${data.cycleCode}.`, "success");
        loadData(false);
      } else if (type === "harvest_cycle") {
        await updateCycleStatus(data._id, "HARVESTING", "thu_hoach", inputValue);
      } else if (type === "complete_cycle") {
        await updateCycleStatus(data._id, "COMPLETED", null, inputValue);
      } else if (type === "cancel_cycle") {
        const reason = (inputValue || "").trim() || "Ngập úng cục bộ do mưa bão";
        const wasPlanned = data.status === "PLANNED";
        await api.put(`/crop-cycle/${data._id}`, {
          status: "CANCELLED",
          cancellationReason: reason,
          reason: reason,
          statusNote: reason,
        });
        setCycles((prev) =>
          prev.map((c) => ((c._id || c.id) === data._id ? { ...c, status: "CANCELLED", cancellationReason: reason } : c))
        );
        if (wasPlanned && data.plantedQuantity && data.seedBatch) {
          showToast(`Đã hủy kế hoạch vụ mùa "${data.name}". Tồn kho lô giống (${data.plantedQuantity} hạt) đã được hoàn trả lại thành công!`, "success");
        } else {
          showToast(`Đã hủy vụ mùa "${data.name}". Luống canh tác đã chuyển sang trạng thái đang cải tạo.`, "success");
        }
        loadData(false);
      }
      setConfirmModal({
        isOpen: false,
        isLoading: false,
        type: "",
        data: null,
        title: "",
        message: "",
        confirmText: "",
        confirmClass: "danger",
        inputValue: "",
      });
    } catch (err) {
      setConfirmModal((prev) => ({ ...prev, isLoading: false }));
      showToast(err?.response?.data?.message || "Thao tác không thành công.", "error");
    }
  };

  const editCycle = (cycle) => {
    if (cycle.status !== "PLANNED" || cycle.actualStartDate) {
      showToast("Vụ trồng đã bắt đầu canh tác hoặc hoàn tất, không thể chỉnh sửa kế hoạch ban đầu.", "warning");
      return;
    }
    setEditingCycleId(cycle._id);
    const hasAllocations = Array.isArray(cycle.allocations) && cycle.allocations.length > 0;
    setAllocationMode(hasAllocations && cycle.allocations.length > 1 ? "multi" : "single");
    if (hasAllocations) {
      setAllocations(
        cycle.allocations.map((a, idx) => ({
          bed: a.bed?._id || a.bed || a.bedId,
          bedName: a.bedName || a.bed?.name || `Luống ${idx + 1}`,
          bedAreaM2: a.bedSize || a.areaUsed || 20,
          allocatedQuantity: a.allocatedQuantity || 0,
          density: a.density || 6,
          isPrimary: a.isPrimary !== undefined ? Boolean(a.isPrimary) : idx === 0,
          notes: a.notes || "",
        }))
      );
    } else {
      setAllocations([]);
    }

    const calcExpected = (cycle.expectedHarvestTime !== undefined && cycle.expectedHarvestTime !== null && cycle.expectedHarvestTime !== "")
      ? cycle.expectedHarvestTime
      : (cycle.plannedStartDate && cycle.plannedEndDate
          ? Math.max(1, Math.round((new Date(cycle.plannedEndDate) - new Date(cycle.plannedStartDate)) / (1000 * 3600 * 24)))
          : "");

    setCycleForm({
      name: cycle.name,
      greenhouse: cycle.greenhouse?._id || cycle.greenhouse || "",
      bed: cycle.bed?._id || cycle.bed || "",
      crop: cycle.crop?._id || cycle.crop || "",
      variety: cycle.variety || "",
      seedBatch: cycle.seedBatch?._id || cycle.seedBatch || "",
      plannedStartDate: cycle.plannedStartDate?.slice(0, 10) || "",
      expectedHarvestTime: calcExpected,
      harvestTimeUnit: cycle.harvestTimeUnit || "ngày",
      plannedEndDate: cycle.plannedEndDate?.slice(0, 10) || "",
      targetYield: cycle.targetYield || 100,
      yieldUnit: cycle.yieldUnit || "kg",
      plantedQuantity: cycle.plantedQuantity || 50,
      stage: cycle.stage || "gieo_uom",
      status: cycle.status || "PLANNED",
      notes: cycle.notes || "",
    });
    setShowCycleForm(true);
    window.scrollTo({ top: 350, behavior: "smooth" });
  };

  const editSeed = (seed) => {
    setEditingSeedId(seed._id);
    setSeedForm({
      batchCode: seed.batchCode,
      crop: seed.crop?._id || seed.crop || "",
      variety: seed.variety,
      supplier: seed.supplier,
      quantity: seed.quantity ?? "",
      unit: seed.unit,
      origin: seed.origin,
      qualityStatus: seed.qualityStatus,
      status: seed.status,
      growthDuration: seed.growthDuration || "",
      germinationRate: seed.germinationRate ?? "",
      importDate: (seed.importDate || seed.receivedDate || "").slice(0, 10) || new Date().toISOString().slice(0, 10),
      expiryDate: (seed.expiryDate || "").slice(0, 10),
      description: seed.description || "",
      notes: seed.notes || "",
    });
    setShowSeedForm(true);
    window.scrollTo({ top: 350, behavior: "smooth" });
  };

  const stageLabels = {
    gieo_uom: "Gieo / Ươm hạt",
    cay_con: "Cây con",
    phat_trien: "Phát triển thân lá",
    ra_hoa: "Ra hoa",
    dau_qua: "Đậu quả",
    thu_hoach: "Thu hoạch",
  };

  const stageProgress = {
    gieo_uom: 15,
    cay_con: 30,
    phat_trien: 50,
    ra_hoa: 70,
    dau_qua: 85,
    thu_hoach: 100,
  };

  const statusBadges = {
    PLANNED: { text: "Dự kiến", cls: "PLANNED" },
    ACTIVE: { text: "Đang trồng", cls: "ACTIVE" },
    HARVESTING: { text: "Đang thu hoạch", cls: "HARVESTING" },
    COMPLETED: { text: "Hoàn thành", cls: "COMPLETED" },
    CANCELLED: { text: "Đã hủy", cls: "CANCELLED" },
  };

  const selectedBeds = cycleForm.greenhouse
    ? beds.filter((b) => String(b.greenhouse?._id || b.greenhouse) === String(cycleForm.greenhouse))
    : [];

  // TC-CYC-003: Bản đồ các luống đang có vụ trồng hoạt động (ACTIVE hoặc HARVESTING)
  const busyBedMap = useMemo(() => {
    const map = {};
    (cycles || []).forEach((c) => {
      if (editingCycleId && String(c._id) === String(editingCycleId)) return;
      if (c.status === "ACTIVE" || c.status === "HARVESTING") {
        const bId = c.bed?._id || c.bed;
        if (bId) map[String(bId)] = c;
        if (Array.isArray(c.allocations)) {
          c.allocations.forEach((a) => {
            const aBedId = a.bed?._id || a.bed;
            if (aBedId) map[String(aBedId)] = c;
          });
        }
      }
    });
    return map;
  }, [cycles, editingCycleId]);

  const currentEditingCycle = useMemo(() => {
    if (!editingCycleId) return null;
    return (cycles || []).find((c) => String(c._id) === String(editingCycleId));
  }, [cycles, editingCycleId]);

  // Kiểm tra xem 1 luống có phải là luống thuộc chính vụ mùa đang được chỉnh sửa hay không
  const isBedOfCurrentEditingCycle = useCallback((bedId) => {
    if (!currentEditingCycle || !bedId) return false;
    const primaryBedId = String(currentEditingCycle.bed?._id || currentEditingCycle.bed || "");
    if (primaryBedId === String(bedId)) return true;
    if (Array.isArray(currentEditingCycle.allocations)) {
      return currentEditingCycle.allocations.some(
        (a) => String(a.bed?._id || a.bed || a.bedId || "") === String(bedId)
      );
    }
    return false;
  }, [currentEditingCycle]);

  const currentSelectedBedObj = useMemo(() => {
    if (!cycleForm.bed) return null;
    return beds.find((b) => String(b._id) === String(cycleForm.bed));
  }, [beds, cycleForm.bed]);

  const currentBusyCycle = useMemo(() => {
    if (!cycleForm.bed) return null;
    return busyBedMap[String(cycleForm.bed)];
  }, [busyBedMap, cycleForm.bed]);

  const isSelectedBedSelf = isBedOfCurrentEditingCycle(cycleForm.bed);
  const isCurrentBedBusy = !isSelectedBedSelf && (!!currentBusyCycle || (currentSelectedBedObj && currentSelectedBedObj.status === "planted"));

  const cropSeedOptions = seedBatches.filter(
    (seed) => !cycleForm.crop || (seed.crop?._id || seed.crop) === cycleForm.crop
  );

  return (
    <div className="crop-page-container">
      {/* ── 1. HEADER BANNER ── */}
      <div className="crop-header-banner">
        <div className="crop-banner-left">
          <div className="crop-eyebrow">
            <span className="pulse-dot" />
            QUY TRÌNH CANH TÁC & PHÂN BỔ MÙA VỤ
          </div>
          <h1 className="crop-banner-title">Vụ trồng & Quản lý giống cây trồng</h1>
          <p className="crop-banner-desc">
            Lập kế hoạch chu kỳ canh tác, phân bổ không gian luống trồng thông minh, giám sát 6 giai đoạn sinh trưởng và quản trị kho hạt giống F1 chuẩn VietGAP.
          </p>
        </div>
        <div className="crop-banner-actions">
          <button className="crop-btn-ghost" onClick={loadData} title="Làm mới dữ liệu">
            🔄 Làm mới
          </button>
          {activeTab === "cycles" ? (
            <button
              className="crop-btn-primary"
              onClick={() => {
                if (!isStaffOrHigher) {
                  showToast("Bạn cần quyền Kỹ thuật viên trở lên.", "info");
                  return;
                }
                setShowCycleForm(!showCycleForm);
                setEditingCycleId(null);
              }}
            >
              {showCycleForm ? "✕ Đóng form" : "+ Lập kế hoạch vụ trồng"}
            </button>
          ) : (
            <div style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
              <button
                className="crop-btn-excel"
                onClick={handleExportSeedExcel}
                title="Xuất danh sách tồn kho lô hạt giống ra file Excel (.xlsx)"
              >
                📊 Xuất Excel
              </button>
              <button
                className="crop-btn-primary"
                onClick={() => {
                  if (!isStaffOrHigher) {
                    showToast("Bạn cần quyền Kỹ thuật viên trở lên.", "info");
                    return;
                  }
                  setShowSeedForm(!showSeedForm);
                  setEditingSeedId(null);
                }}
              >
                {showSeedForm ? "✕ Đóng form" : "+ Nhập lô giống mới"}
              </button>
              <button
                className="crop-btn-primary"
                style={{ background: "#059669", borderColor: "#059669" }}
                onClick={() => {
                  if (!isStaffOrHigher) {
                    showToast("Bạn cần quyền Kỹ thuật viên trở lên.", "info");
                    return;
                  }
                  if (showCropForm) {
                    setShowCropForm(false);
                    setEditingCropId(null);
                  } else {
                    handleStartCreateCrop();
                  }
                }}
                title="Thêm giống cây trồng mới vào hệ thống"
              >
                {showCropForm ? "✕ Đóng form" : "+ Thêm giống cây mới"}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Toast Notification */}
      {message && (
        <div className={`toast-message ${messageType === "error" ? "toast-error" : ""}`}>
          {messageType === "error" ? "⚠️ " : "✅ "}
          {message}
        </div>
      )}

      {/* ── 2. EXECUTIVE KPI CARDS ── */}
      <div className="crop-kpi-grid">
        <div className="crop-kpi-card">
          <div className="crop-kpi-icon emerald">🌾</div>
          <div className="crop-kpi-body">
            <span className="crop-kpi-label">Tổng số vụ mùa</span>
            <span className="crop-kpi-value">{stats.totalCycles}</span>
            <span className="crop-kpi-sub">
              {stats.activeCycles} đang trồng, {stats.plannedCycles} dự kiến
            </span>
          </div>
        </div>

        <div className="crop-kpi-card">
          <div className="crop-kpi-icon amber">🧺</div>
          <div className="crop-kpi-body">
            <span className="crop-kpi-label">Thu hoạch & Hoàn thành</span>
            <span className="crop-kpi-value">{stats.harvestingCycles + stats.completedCycles}</span>
            <span className="crop-kpi-sub">
              {stats.harvestingCycles} đang rộ vụ, {stats.completedCycles} đã kết thúc
            </span>
          </div>
        </div>

        <div className="crop-kpi-card">
          <div className="crop-kpi-icon blue">🌱</div>
          <div className="crop-kpi-body">
            <span className="crop-kpi-label">Kho lô hạt giống F1</span>
            <span className="crop-kpi-value">{stats.totalSeeds}</span>
            <span className="crop-kpi-sub">{stats.availableSeeds} lô giống sẵn sàng gieo</span>
          </div>
        </div>

        <div className="crop-kpi-card">
          <div className="crop-kpi-icon rose">📉</div>
          <div className="crop-kpi-body">
            <span className="crop-kpi-label">Hao hụt & Tỷ lệ sống</span>
            <span className="crop-kpi-value">{stats.avgSurvival}%</span>
            <span className="crop-kpi-sub">
              {stats.totalDead} cây chết ({stats.cancelledCycles} vụ đã hủy)
            </span>
          </div>
        </div>
      </div>

      {/* ── 3. SEGMENTED TABS ── */}
      <div className="crop-tabs-toolbar">
        <div className="crop-tab-pills">
          <button
            className={`crop-tab-btn ${activeTab === "cycles" ? "active" : ""}`}
            onClick={() => setActiveTab("cycles")}
          >
            🌾 Danh sách Vụ trồng ({cycles.length})
          </button>
          <button
            className={`crop-tab-btn ${activeTab === "seeds" ? "active" : ""}`}
            onClick={() => setActiveTab("seeds")}
          >
            🌱 Kho Lô giống F1 ({seedBatches.length})
          </button>
        </div>
      </div>

      {/* ── BỘ LỌC PHÂN CẤP THÔNG MINH (CASCADING FILTER) ── */}
      {activeTab === "cycles" ? (
        <CascadingFilterBar
          filters={cascadeFilters}
          options={{
            greenhouses,
            beds,
            cropCycles: cycles,
            crops,
          }}
          cascadeState={cascadeState}
          showGreenhouse={true}
          showBed={true}
          showCrop={true}
          extraFilters={
            <>
              <div className="cascading-filter-item">
                <label htmlFor="cycle-status-filter">📊 Trạng thái vụ</label>
                <select
                  id="cycle-status-filter"
                  className="cascading-filter-select"
                  value={cycleStatusFilter}
                  onChange={(e) => setCycleStatusFilter(e.target.value)}
                >
                  <option value="all">Tất cả trạng thái ({cycles.length})</option>
                  <option value="PLANNED">Dự kiến ({stats.plannedCycles})</option>
                  <option value="ACTIVE">Đang trồng ({stats.activeCycles})</option>
                  <option value="HARVESTING">Đang thu hoạch ({stats.harvestingCycles})</option>
                  <option value="COMPLETED">Hoàn thành ({stats.completedCycles})</option>
                  <option value="CANCELLED">Đã hủy ({stats.cancelledCycles})</option>
                </select>
              </div>

              {/* TC-CYC-033: Lọc theo Quý & Năm */}
              <div className="cascading-filter-item">
                <label htmlFor="cycle-quarter-filter">📅 Quý gieo trồng</label>
                <select
                  id="cycle-quarter-filter"
                  className="cascading-filter-select"
                  value={cycleQuarterFilter}
                  onChange={(e) => setCycleQuarterFilter(e.target.value)}
                >
                  <option value="all">Tất cả các quý</option>
                  <option value="1">Quý 1 (T1 - T3)</option>
                  <option value="2">Quý 2 (T4 - T6)</option>
                  <option value="3">Quý 3 (T7 - T9)</option>
                  <option value="4">Quý 4 (T10 - T12)</option>
                </select>
              </div>

              <div className="cascading-filter-item">
                <label htmlFor="cycle-year-filter">🗓️ Năm gieo trồng</label>
                <select
                  id="cycle-year-filter"
                  className="cascading-filter-select"
                  value={cycleYearFilter}
                  onChange={(e) => setCycleYearFilter(e.target.value)}
                >
                  <option value="all">Tất cả các năm</option>
                  {(() => {
                    const years = Array.from(
                      new Set(
                        cycles
                          .map((c) => {
                            const d = c.actualStartDate || c.plannedStartDate || c.createdAt;
                            return d ? new Date(d).getFullYear() : null;
                          })
                          .filter(Boolean)
                      )
                    ).sort((a, b) => b - a);
                    if (!years.includes(new Date().getFullYear())) {
                      years.unshift(new Date().getFullYear());
                    }
                    return years.map((y) => (
                      <option key={y} value={y}>
                        Năm {y}
                      </option>
                    ));
                  })()}
                </select>
              </div>

              <div className="cascading-filter-item" style={{ flex: "2 1 200px" }}>
                <label htmlFor="cycle-search-input">🔍 Tìm kiếm vụ mùa</label>
                <input
                  id="cycle-search-input"
                  type="text"
                  className="cascading-filter-select"
                  placeholder="Tìm theo mã vụ, tên vụ, giống, luống..."
                  value={cycleSearch}
                  onChange={(e) => setCycleSearch(e.target.value)}
                />
              </div>

              {/* TC-CYC-032: Nút xóa tất cả bộ lọc */}
              {hasActiveCycleFilters && (
                <div
                  className="cascading-filter-item cascading-filter-item-auto"
                  style={{ alignSelf: "flex-end", flex: "0 0 auto", minWidth: "auto" }}
                >
                  <button
                    type="button"
                    className="btn-reset-filter"
                    onClick={handleResetAllFilters}
                    title="Đặt lại toàn bộ các bộ lọc và quay về mặc định"
                  >
                    <RotateCcw size={14} aria-hidden="true" />
                    <span>Đặt lại bộ lọc</span>
                  </button>
                </div>
              )}
            </>
          }
        />
      ) : (
        <CascadingFilterBar
          filters={cascadeFilters}
          options={{
            greenhouses,
            beds,
            cropCycles: cycles,
            crops,
          }}
          cascadeState={cascadeState}
          showGreenhouse={false}
          showCrop={true}
          extraFilters={
            <>
              <div className="cascading-filter-item">
                <label htmlFor="seed-status-filter">📦 Tình trạng kho</label>
                <select
                  id="seed-status-filter"
                  className="cascading-filter-select"
                  value={seedStatusFilter}
                  onChange={(e) => setSeedStatusFilter(e.target.value)}
                >
                  <option value="all">Tất cả tình trạng kho ({seedBatches.length})</option>
                  <option value="available">Còn hàng ({stats.availableSeeds})</option>
                  <option value="reserved">Đã giữ</option>
                  <option value="depleted">Đã hết kho</option>
                  <option value="expired">Đã hết hạn</option>
                  <option value="disposed">Đã thanh lý</option>
                  <option value="inactive">Ngừng sử dụng</option>
                </select>
              </div>

              <div className="cascading-filter-item" style={{ flex: "2 1 220px" }}>
                <label htmlFor="seed-search-input">🔍 Tìm kiếm lô giống</label>
                <input
                  id="seed-search-input"
                  type="text"
                  className="cascading-filter-select"
                  placeholder="Tìm theo mã lô, giống, nhà cung cấp..."
                  value={seedSearch}
                  onChange={(e) => setSeedSearch(e.target.value)}
                />
              </div>
            </>
          }
        />
      )}

      {/* ── 4. FORM VỤ TRỒNG (MODAL) ── */}
      {showCycleForm && activeTab === "cycles" && (
        <div
          className="crop-modal-overlay"
          onClick={() => {
            setShowCycleForm(false);
            setEditingCycleId(null);
          }}
        >
          <form
            className="crop-cycle-modal-card"
            onSubmit={handleCreateCycle}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="agri-form-header">
              <div className="agri-header-info">
                <div className="agri-header-icon">🌾</div>
                <div className="agri-header-text">
                  <h2>{editingCycleId ? "Cập nhật Kế hoạch Vụ trồng" : "Lập Kế hoạch Vụ trồng Mới"}</h2>
                  <p>Khởi tạo chu kỳ canh tác, phân bổ luống trồng và thiết lập mục tiêu sản lượng nông sản</p>
                </div>
              </div>
              <button
                type="button"
                className="btn-close-circle"
                onClick={() => {
                  setShowCycleForm(false);
                  setEditingCycleId(null);
                }}
              >
                ✕
              </button>
            </div>

            <div className="agri-form-body">
              <div className="agri-section-card">
                <div className="section-card-title">
                  <div className="section-title-left">
                    <span>📍</span> 1. Vị trí nhà kính & Phân bổ luống canh tác
                  </div>
                </div>

                {/* Lựa chọn Nhà kính và Chế độ phân bổ */}
                <div className="alloc-mode-control-row">
                  <div className="agri-field" style={{ flex: 1, minWidth: "220px" }}>
                    <label className="agri-label">Nhà kính <span className="agri-required">*</span></label>
                    <select
                      className="agri-select"
                      value={cycleForm.greenhouse}
                      onChange={(e) => {
                        setCycleForm({ ...cycleForm, greenhouse: e.target.value, bed: "" });
                        setAllocations([]);
                      }}
                      required
                    >
                      <option value="">-- Chọn nhà kính --</option>
                      {greenhouses.map((g) => {
                        const isMaint = (g.status || "").toUpperCase() === "MAINTENANCE";
                        return (
                          <option key={g._id} value={g._id} disabled={isMaint}>
                            {g.name} {isMaint ? "(Đang bảo trì)" : ""}
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  <div className="alloc-mode-selector-wrapper">
                    <label className="agri-label">Chế độ phân bổ vị trí</label>
                    <div className="alloc-mode-segmented">
                      <button
                        type="button"
                        className={`alloc-mode-btn ${allocationMode === "single" ? "active" : ""}`}
                        onClick={() => setAllocationMode("single")}
                      >
                        🏢 Trồng 1 luống đơn
                      </button>
                      <button
                        type="button"
                        className={`alloc-mode-btn ${allocationMode === "multi" ? "active" : ""}`}
                        onClick={() => setAllocationMode("multi")}
                      >
                        🔀 Phân bổ đa luống (Multi-Bed)
                      </button>
                    </div>
                  </div>
                </div>

                {/* Chế độ 1 luống đơn */}
                {allocationMode === "single" ? (
                  <div className="agri-grid-2" style={{ marginTop: "14px" }}>
                    <div className="agri-field" style={{ gridColumn: "1 / -1" }}>
                      <label className="agri-label">Luống canh tác <span className="agri-required">*</span></label>
                      <select
                        className="agri-select"
                        style={isCurrentBedBusy ? { borderColor: "#ef4444", backgroundColor: "#fff5f5" } : isSelectedBedSelf ? { borderColor: "#10b981", backgroundColor: "#f0fdf4" } : {}}
                        value={cycleForm.bed}
                        onChange={(e) => setCycleForm({ ...cycleForm, bed: e.target.value })}
                        disabled={!cycleForm.greenhouse}
                        required={allocationMode === "single"}
                      >
                        <option value="">-- Chọn luống canh tác --</option>
                      {selectedBeds.map((b) => {
                        const busyC = busyBedMap[String(b._id)];
                        const isSelf = isBedOfCurrentEditingCycle(b._id);
                        const isBedBusy = !isSelf && (!!busyC || b.status === "planted");
                        const busyName = busyC?.name
                          ? busyC.name.length > 24
                            ? `${busyC.name.slice(0, 24)}…`
                            : busyC.name
                          : "Đang canh tác";
                        const statusLabel = isSelf
                          ? "(🌱 Luống hiện tại)"
                          : isBedBusy
                          ? `(🔴 Bận: ${busyName})`
                          : b.status === "under_renovation"
                          ? "(🔧 Đang cải tạo)"
                          : "(🟢 Trống / Sẵn sàng)";
                        const fullLabel = `${b.name} ${
                          isSelf
                            ? "(🌱 Luống hiện tại của vụ này)"
                            : isBedBusy
                            ? `(🔴 BẬN - Đang có vụ: ${busyC?.name || "Đang canh tác"})`
                            : b.status === "under_renovation"
                            ? "(🔧 Đang cải tạo đất)"
                            : "(🟢 Trống / Sẵn sàng)"
                        }`;
                        return (
                          <option
                            key={b._id}
                            value={b._id}
                            title={fullLabel}
                            style={isSelf ? { color: "#059669", fontWeight: 700 } : isBedBusy ? { color: "#dc2626", fontWeight: 600 } : {}}
                          >
                            {b.name} {statusLabel}
                          </option>
                        );
                      })}
                    </select>

                    {/* Thông báo xác nhận luống canh tác của vụ đang chỉnh sửa */}
                    {isSelectedBedSelf && (
                      <div style={{
                        marginTop: "8px",
                        padding: "8px 12px",
                        background: "#f0fdf4",
                        border: "1px solid #bbf7d0",
                        borderRadius: "8px",
                        color: "#166534",
                        fontSize: "13px",
                        display: "flex",
                        alignItems: "center",
                        gap: "8px"
                      }}>
                        <span style={{ fontSize: "16px" }}>🌱</span>
                        <span>
                          <strong>{currentSelectedBedObj?.name || "Luống đã chọn"}</strong> là vị trí canh tác của vụ mùa này. Bạn có thể tự do điều chỉnh số lượng giống hoặc thông tin vụ trồng.
                        </span>
                      </div>
                    )}

                    {/* TC-CYC-003: Cảnh báo luống đang bận */}
                    {isCurrentBedBusy && (
                      <div style={{
                        marginTop: "8px",
                        padding: "10px 14px",
                        background: "#fef2f2",
                        border: "1px solid #fecaca",
                        borderRadius: "8px",
                        color: "#991b1b",
                        fontSize: "13px",
                        display: "flex",
                        alignItems: "flex-start",
                        gap: "10px",
                        lineHeight: "1.4"
                      }}>
                        <span style={{ fontSize: "18px" }}>⚠️</span>
                        <div>
                          <strong style={{ display: "block", marginBottom: "2px" }}>
                            Cảnh báo luống đang bận:
                          </strong>
                          <span>
                            {currentSelectedBedObj?.name || "Luống đã chọn"} hiện đang có vụ trồng hoạt động ({currentBusyCycle?.name || "Đang canh tác"}{currentBusyCycle?.cycleCode ? ` - ${currentBusyCycle.cycleCode}` : ""}). Không thể chọn hoặc tạo vụ mới trên luống đang bận!
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                /* Chế độ phân bổ đa luống thông minh */
                <MultiBedAllocationTable
                  allocations={allocations}
                  onChangeAllocations={setAllocations}
                  greenhouseId={cycleForm.greenhouse}
                  cropId={cycleForm.crop}
                  targetPlantedQuantity={cycleForm.plantedQuantity}
                  availableBeds={beds}
                  showToast={showToast}
                  busyBedMap={busyBedMap}
                  onPrimaryBedChange={(bedId) => {
                    setCycleForm((prev) => ({ ...prev, bed: bedId }));
                  }}
                />
              )}
            </div>

            <div className="agri-section-card">
              <div className="section-card-title">
                <div className="section-title-left">
                  <span>🌱</span> 2. Loại cây, Nguồn giống & Tên vụ
                </div>
              </div>
              <div className="agri-grid-3">
                <div className="agri-field">
                  <label className="agri-label">Cây trồng <span className="agri-required">*</span></label>
                  <select
                    className="agri-select"
                    value={cycleForm.crop}
                    onChange={(e) => handleCropChange(e.target.value)}
                    required
                  >
                    <option value="">-- Chọn cây trồng --</option>
                    {crops.map((c) => {
                      const isInactive = c.status === "inactive" || c.isActive === false;
                      if (isInactive && cycleForm.crop !== c._id) return null;
                      return (
                        <option key={c._id} value={c._id} disabled={isInactive}>
                          {c.name} {isInactive ? " (Đã ngưng sử dụng)" : ""}
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div className="agri-field">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <label className="agri-label">Lô hạt giống F1 <span className="agri-required">*</span></label>
                    {cycleForm.crop && (
                      <button
                        type="button"
                        onClick={() => setCycleForm({ ...cycleForm, crop: "", seedBatch: "" })}
                        style={{
                          background: "none",
                          border: "none",
                          color: "#059669",
                          fontSize: "11px",
                          cursor: "pointer",
                          textDecoration: "underline",
                          padding: 0,
                          fontWeight: 500,
                        }}
                        title="Bỏ lọc để xem toàn bộ lô hạt giống trong kho"
                      >
                        Bỏ lọc ({seedBatches.length} lô kho)
                      </button>
                    )}
                  </div>
                  <select
                    className="agri-select"
                    value={cycleForm.seedBatch}
                    onChange={(e) => {
                      const sel = seedBatches.find((s) => s._id === e.target.value);
                      const cropId = sel?.crop?._id || sel?.crop || cycleForm.crop;
                      setCycleForm({
                        ...cycleForm,
                        seedBatch: e.target.value,
                        crop: cropId,
                        variety: sel?.variety || cycleForm.variety,
                      });
                    }}
                    required
                  >
                    <option value="">
                      {cycleForm.crop
                        ? `-- Chọn lô giống (${cropSeedOptions.length} lô phù hợp) --`
                        : `-- Chọn lô giống (${seedBatches.length} lô trong kho) --`}
                    </option>
                    {cropSeedOptions.map((s) => {
                      const isInactive = s.status === "inactive";
                      const isDisposed = s.status === "disposed";
                      const expInfo = getSeedExpiryInfo(s);
                      const isExpired = expInfo.isExpired || s.status === "expired";
                      const isBlocked = isInactive || isDisposed || isExpired;
                      if (isBlocked && cycleForm.seedBatch !== s._id) return null;
                      return (
                        <option key={s._id} value={s._id} disabled={isBlocked}>
                          {!cycleForm.crop ? `[${s.crop?.name || "Cây trồng"}] ` : ""}
                          {s.batchCode} — {s.variety} (Còn: {s.quantity} {s.unit})
                          {isExpired ? " [❌ ĐÃ HẾT HẠN - KHÔNG THỂ CHỌN]" : isDisposed ? " [🗑️ ĐÃ THANH LÝ]" : isInactive ? " [🔒 Đã ngưng sử dụng]" : ""}
                        </option>
                      );
                    })}
                  </select>
                  {cycleForm.crop ? (
                    <span style={{ fontSize: "11px", color: "#64748b", marginTop: "3px", display: "block" }}>
                      ℹ️ Đang lọc theo cây: <strong>{crops.find((c) => c._id === cycleForm.crop)?.name || "Cây đã chọn"}</strong> ({cropSeedOptions.length}/{seedBatches.length} lô phù hợp).
                    </span>
                  ) : (
                    <span style={{ fontSize: "11px", color: "#059669", marginTop: "3px", display: "block" }}>
                      💡 Chọn bất kỳ lô giống nào sẽ tự động điền loại Cây trồng tương ứng.
                    </span>
                  )}

                  {(() => {
                    const selSeed = seedBatches.find((s) => String(s._id || s.id) === String(cycleForm.seedBatch));
                    if (!selSeed) return null;
                    const isDepleted = selSeed.status === "depleted" || Number(selSeed.quantity) <= 0;
                    const oldSeedBatchId = currentEditingCycle
                      ? String(currentEditingCycle.seedBatch?._id || currentEditingCycle.seedBatch || "")
                      : "";
                    const isSameBatchAsOriginal = editingCycleId && oldSeedBatchId === String(selSeed._id || selSeed.id);
                    const originalPlantedQty = isSameBatchAsOriginal ? Number(currentEditingCycle?.plantedQuantity || 0) : 0;
                    const currentInputQty = Number(cycleForm.plantedQuantity) || 0;
                    const deltaQty = currentInputQty - originalPlantedQty;
                    const maxAllowedThisCycle = originalPlantedQty + Number(selSeed.quantity);

                    return (
                      <div
                        style={{
                          marginTop: "8px",
                          padding: "10px 14px",
                          background: isDepleted && !isSameBatchAsOriginal ? "#fef2f2" : "#f0fdf4",
                          border: `1px solid ${isDepleted && !isSameBatchAsOriginal ? "#fecaca" : "#bbf7d0"}`,
                          borderRadius: "8px",
                          fontSize: "12px",
                          color: isDepleted && !isSameBatchAsOriginal ? "#991b1b" : "#166534",
                          display: "flex",
                          flexDirection: "column",
                          gap: "5px"
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                          <span>📦 <strong>Tồn kho lô giống:</strong>{" "}
                            <span style={{ fontWeight: "bold" }}>
                              {selSeed.quantity} {selSeed.unit}
                            </span>
                          </span>
                          {isSameBatchAsOriginal ? (
                            <span style={{ color: "#0d9488", fontWeight: 600 }}>
                              (Vụ này đang gieo: <strong>{originalPlantedQty} {selSeed.unit}</strong> | Khả dụng tối đa có thể gieo: <strong>{maxAllowedThisCycle} {selSeed.unit}</strong>)
                            </span>
                          ) : isDepleted ? (
                            <span style={{ color: "#dc2626", fontWeight: "bold" }}>
                              [ĐÃ HẾT KHO]
                            </span>
                          ) : (
                            <span style={{ color: "#059669" }}>
                              (Tự động trừ kho khi tạo vụ)
                            </span>
                          )}
                          {(selSeed.expiryDate || selSeed.expiry_date) && (
                            <span style={{ color: "#64748b" }}>
                              ⏳ Hạn dùng:{" "}
                              {new Date(selSeed.expiryDate || selSeed.expiry_date).toLocaleDateString("vi-VN")}
                            </span>
                          )}
                        </div>

                        {/* Dự báo thay đổi tồn kho khi người dùng điều chỉnh số lượng gieo trồng */}
                        {isSameBatchAsOriginal && deltaQty !== 0 && (
                          <div style={{
                            marginTop: "4px",
                            paddingTop: "6px",
                            borderTop: "1px dashed #bbf7d0",
                            fontSize: "12px",
                            color: deltaQty > 0 ? (deltaQty <= Number(selSeed.quantity) ? "#047857" : "#b91c1c") : "#1d4ed8",
                            fontWeight: 500
                          }}>
                            {deltaQty > 0 ? (
                              deltaQty <= Number(selSeed.quantity) ? (
                                <span>➕ <strong>Tăng thêm {deltaQty} {selSeed.unit}</strong>: Hệ thống sẽ tự động trừ thêm {deltaQty} {selSeed.unit} từ kho lô giống (Kho còn: <strong>{Number(selSeed.quantity) - deltaQty} {selSeed.unit}</strong>).</span>
                              ) : (
                                <span>⚠️ <strong>Tăng thêm {deltaQty} {selSeed.unit}</strong>: Vượt quá tồn kho khả dụng ({selSeed.quantity} {selSeed.unit}). Tối đa chỉ có thể gieo thêm {selSeed.quantity} {selSeed.unit} (tổng {maxAllowedThisCycle} {selSeed.unit}).</span>
                              )
                            ) : (
                              <span>↩️ <strong>Giảm bớt {Math.abs(deltaQty)} {selSeed.unit}</strong>: Hệ thống sẽ tự động hoàn trả lại {Math.abs(deltaQty)} {selSeed.unit} vào kho lô giống (Kho tăng lên thành: <strong>{Number(selSeed.quantity) + Math.abs(deltaQty)} {selSeed.unit}</strong>).</span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>

                <div className="agri-field">
                  <label className="agri-label">Tên vụ mùa <span className="agri-required">*</span></label>
                  <input
                    className="agri-input"
                    placeholder="VD: Vụ Cà chua Cherry V1 2026"
                    value={cycleForm.name}
                    onChange={(e) => setCycleForm({ ...cycleForm, name: e.target.value })}
                    required
                  />
                </div>
              </div>
            </div>

            <div className="agri-section-card">
              <div className="section-card-title">
                <div className="section-title-left">
                  <span>📊</span> 3. Kế hoạch thời gian & Chỉ tiêu sản lượng
                </div>
              </div>

              {/* TC-CYC-004, TC-CYC-006, TC-CYC-006A, TC-CYC-006B: Thời gian & Ngày dự kiến thu hoạch */}
              <div className="agri-grid-3">
                <div className="agri-field">
                  <label className="agri-label">
                    Ngày xuống giống dự kiến <span className="agri-required">*</span>
                  </label>
                  <input
                    className="agri-input"
                    type="date"
                    value={cycleForm.plannedStartDate}
                    onChange={(e) => handleStartDateChange(e.target.value)}
                    required
                  />
                </div>

                <div className="agri-field">
                  <label className="agri-label">
                    Thời gian dự kiến thu hoạch <span className="agri-required">*</span>
                  </label>
                  <div style={{ display: "flex", gap: "8px" }}>
                    <input
                      className={`agri-input ${cycleTimeValidationError ? "error-border" : ""}`}
                      type="number"
                      min="1"
                      placeholder="VD: 60"
                      value={cycleForm.expectedHarvestTime ?? ""}
                      onChange={(e) => handleHarvestTimeChange(e.target.value, cycleForm.harvestTimeUnit)}
                      required
                      style={{ flex: 1 }}
                    />
                    <select
                      className="agri-select"
                      value={cycleForm.harvestTimeUnit || "ngày"}
                      onChange={(e) => handleHarvestTimeChange(cycleForm.expectedHarvestTime, e.target.value)}
                      style={{ width: "105px" }}
                    >
                      <option value="ngày">Ngày</option>
                      <option value="tháng">Tháng</option>
                    </select>
                  </div>
                  <span style={{ fontSize: "11px", color: "#64748b", marginTop: "3px", display: "block" }}>
                    {cycleForm.harvestTimeUnit === "tháng" ? "💡 Cộng tháng theo lịch (chuẩn hóa cuối tháng)" : "💡 Cộng thêm số ngày chuẩn"}
                  </span>
                </div>

                <div className="agri-field">
                  <label className="agri-label">Ngày dự kiến thu hoạch</label>
                  <input
                    className="agri-input"
                    type="date"
                    value={cycleForm.plannedEndDate || ""}
                    onChange={(e) => setCycleForm((prev) => ({ ...prev, plannedEndDate: e.target.value }))}
                    style={{ backgroundColor: "#f8fafc", fontWeight: 600, color: "#0f766e" }}
                  />
                  {cycleForm.plannedEndDate && (
                    <span style={{ fontSize: "11px", color: "#059669", marginTop: "3px", display: "block" }}>
                      ✅ Thu hoạch: {new Date(cycleForm.plannedEndDate).toLocaleDateString("vi-VN")}
                    </span>
                  )}
                </div>
              </div>

              {cycleTimeValidationError && (
                <div style={{ color: "#dc2626", backgroundColor: "#fef2f2", padding: "8px 12px", borderRadius: "6px", border: "1px solid #fecaca", fontSize: "13px", marginTop: "10px" }}>
                  ⚠️ {cycleTimeValidationError}
                </div>
              )}

              <div className="agri-grid-2" style={{ marginTop: "12px" }}>
                <div className="agri-field">
                  {(() => {
                    const selSeed = seedBatches.find((s) => String(s._id || s.id) === String(cycleForm.seedBatch));
                    const unitLabel = selSeed?.unit || "cây / hạt";
                    const oldSeedBatchId = currentEditingCycle
                      ? String(currentEditingCycle.seedBatch?._id || currentEditingCycle.seedBatch || "")
                      : "";
                    const isSameBatchAsOriginal = editingCycleId && oldSeedBatchId === String(selSeed?._id || selSeed?.id);
                    const originalPlantedQty = isSameBatchAsOriginal ? Number(currentEditingCycle?.plantedQuantity || 0) : 0;
                    const maxPlantedAllowed = selSeed
                      ? (isSameBatchAsOriginal ? originalPlantedQty + Number(selSeed.quantity) : Number(selSeed.quantity))
                      : undefined;

                    return (
                      <>
                        <label className="agri-label">
                          Số lượng gieo trồng (cây/hạt) <span className="agri-required">*</span>
                        </label>
                        <input
                          className={`agri-input ${cycleQuantityError ? "error-border" : ""}`}
                          type="number"
                          min="1"
                          placeholder="Nhập số lượng gieo trồng (cây/hạt)..."
                          value={cycleForm.plantedQuantity ?? ""}
                          onChange={(e) => {
                            const val = e.target.value;
                            setCycleForm((prev) => ({ ...prev, plantedQuantity: val }));
                          }}
                        />
                        {cycleQuantityError && (
                          <span className="agri-field-error" style={{ color: "#dc2626", fontSize: "12px", marginTop: "4px", display: "block" }}>
                            ⚠️ {cycleQuantityError}
                          </span>
                        )}
                        {selSeed && (
                          <span style={{ fontSize: "11px", color: "#64748b", marginTop: "3px", display: "block" }}>
                            {isSameBatchAsOriginal ? (
                              <span>
                                Khả dụng tối đa cho vụ này: <strong>{maxPlantedAllowed} {selSeed.unit}</strong> ({originalPlantedQty} đang gieo + {selSeed.quantity} trong kho)
                              </span>
                            ) : (
                              <span>
                                Khả dụng: <strong>{selSeed.quantity} {selSeed.unit}</strong> từ lô {selSeed.batchCode}
                              </span>
                            )}
                          </span>
                        )}
                      </>
                    );
                  })()}
                </div>

                <div className="agri-field">
                  <label className="agri-label">Sản lượng kỳ vọng (kg) <span className="agri-required">*</span></label>
                  <input
                    className="agri-input"
                    type="number"
                    min="1"
                    value={cycleForm.targetYield}
                    onChange={(e) =>
                      setCycleForm({ ...cycleForm, targetYield: Number(e.target.value) })
                    }
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="agri-form-footer">
            <button
              type="button"
              className="btn-ghost"
              onClick={() => {
                setShowCycleForm(false);
                setEditingCycleId(null);
              }}
            >
              Hủy bỏ
            </button>
            <LoadingButton
              type="submit"
              variant="primary"
              loading={saving}
              loadingText="Đang lưu vụ trồng..."
              icon="✓"
            >
              {editingCycleId ? "Cập nhật Vụ Trồng" : "Khởi tạo Vụ Trồng"}
            </LoadingButton>
          </div>
        </form>
        </div>
      )}

      {/* ── 5. FORM LÔ GIỐNG (MODAL) ── */}
      {showSeedForm && activeTab === "seeds" && (
        <div
          className="crop-modal-overlay"
          onClick={() => {
            setShowSeedForm(false);
            setEditingSeedId(null);
          }}
        >
          <form
            className="crop-seed-modal-card"
            onSubmit={handleCreateSeedBatch}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="agri-form-header">
              <div className="agri-header-info">
                <div className="agri-header-icon">🌱</div>
                <div className="agri-header-text">
                  <h2>{editingSeedId ? "Cập nhật Thông tin Lô Giống" : "Nhập Lô Hạt Giống Mới"}</h2>
                  <p>Theo dõi xuất xứ, kiểm định chất lượng và tồn kho giống cây trồng</p>
                </div>
              </div>
              <button
                type="button"
                className="btn-close-circle"
                onClick={() => {
                  setShowSeedForm(false);
                  setEditingSeedId(null);
                }}
              >
                ✕
              </button>
            </div>

            <div className="agri-form-body">
              <div className="seed-modal-grid-2">
                <div className="agri-field">
                  <label className="agri-label">Cây trồng <span className="agri-required">*</span></label>
                  <select
                    className="agri-select"
                    value={seedForm.crop}
                    onChange={(e) => {
                      const selectedId = e.target.value;
                      const foundCrop = crops.find((c) => (c._id || c.id) === selectedId);
                      setSeedForm((prev) => ({
                        ...prev,
                        crop: selectedId,
                        growthDuration:
                          (!prev.growthDuration && foundCrop?.harvestTime)
                            ? String(foundCrop.harvestTime)
                            : prev.growthDuration,
                      }));
                    }}
                  >
                    <option value="">-- Chọn loại cây trồng --</option>
                    {crops.map((c) => {
                      const isInactive = c.status === "inactive" || c.isActive === false;
                      if (isInactive && cycleForm.crop !== c._id) return null;
                      return (
                        <option key={c._id} value={c._id} disabled={isInactive}>
                          {c.name} {isInactive ? " (Đã ngưng sử dụng)" : ""}
                        </option>
                      );
                    })}
                  </select>
                  <button
                    type="button"
                    className="inline-create-link"
                    style={{ marginTop: "4px" }}
                    onClick={() => setShowNewCropForm((v) => !v)}
                  >
                    {showNewCropForm ? "✕ Đóng" : "+ Tạo cây trồng mới"}
                  </button>
                  {showNewCropForm && (
                    <div style={{ display: "flex", gap: "6px", marginTop: "6px" }}>
                      <input
                        className="agri-input"
                        placeholder="Tên cây (VD: Dưa lưới...)"
                        value={newCropName}
                        onChange={(e) => setNewCropName(e.target.value)}
                      />
                      <button
                        type="button"
                        className="btn-primary-green"
                        style={{ padding: "0 12px", fontSize: "12px", whiteSpace: "nowrap" }}
                        onClick={handleCreateCrop}
                        disabled={saving}
                      >
                        Tạo
                      </button>
                    </div>
                  )}
                </div>

                <div className="agri-field">
                  <label className="agri-label">Tên giống chi tiết <span className="agri-required">*</span></label>
                  <input
                    className="agri-input"
                    placeholder="VD: Cà chua Cherry F1 Sweet Treats"
                    value={seedForm.variety}
                    onChange={(e) => setSeedForm({ ...seedForm, variety: e.target.value })}
                    required
                  />
                </div>

                <div className="agri-field">
                  <label className="agri-label">Mã lô giống (Batch Code)</label>
                  <input
                    className="agri-input"
                    placeholder="VD: SEED-2026-01"
                    value={seedForm.batchCode}
                    onChange={(e) => setSeedForm({ ...seedForm, batchCode: e.target.value })}
                  />
                </div>

                <div className="agri-field">
                  <label className="agri-label">Nhà cung cấp</label>
                  <input
                    className="agri-input"
                    placeholder="Sakata / Rijk Zwaan..."
                    value={seedForm.supplier}
                    onChange={(e) => setSeedForm({ ...seedForm, supplier: e.target.value })}
                  />
                </div>

                <div className="agri-field">
                  <label className="agri-label">Xuất xứ</label>
                  <input
                    className="agri-input"
                    placeholder="Nhật Bản / Hà Lan / Việt Nam"
                    value={seedForm.origin}
                    onChange={(e) => setSeedForm({ ...seedForm, origin: e.target.value })}
                  />
                </div>

                <div className="agri-field">
                  <label className="agri-label">Số lượng nhập kho <span className="agri-required">*</span></label>
                  <input
                    className={`agri-input ${seedFormErrors.quantity ? "error-border" : ""}`}
                    type="number"
                    min="1"
                    placeholder="Nhập số lượng hạt giống..."
                    value={seedForm.quantity ?? ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSeedForm({ ...seedForm, quantity: val });
                      if (val && Number(val) > 0) {
                        setSeedFormErrors((prev) => ({ ...prev, quantity: "" }));
                      }
                    }}
                  />
                  {seedFormErrors.quantity && (
                    <span className="agri-field-error" style={{ color: "#dc2626", fontSize: "12px", marginTop: "4px", display: "block" }}>
                      ⚠️ {seedFormErrors.quantity}
                    </span>
                  )}
                </div>

                <div className="agri-field">
                  <label className="agri-label">🌱 Tỷ lệ nảy mầm (%)</label>
                  <input
                    className={`agri-input ${seedFormErrors.germinationRate ? "error-border" : ""}`}
                    type="number"
                    step="0.1"
                    min="0"
                    max="100"
                    placeholder="VD: 95.5 (0% đến 100%)"
                    value={seedForm.germinationRate ?? ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSeedForm({ ...seedForm, germinationRate: val });
                      if (val !== "" && (Number(val) < 0 || Number(val) > 100 || isNaN(Number(val)))) {
                        setSeedFormErrors((prev) => ({ ...prev, germinationRate: "Tỷ lệ nảy mầm phải là giá trị phần trăm từ 0% đến 100%." }));
                      } else {
                        setSeedFormErrors((prev) => ({ ...prev, germinationRate: "" }));
                      }
                    }}
                  />
                  {seedFormErrors.germinationRate && (
                    <span className="agri-field-error" style={{ color: "#dc2626", fontSize: "12px", marginTop: "4px", display: "block" }}>
                      ⚠️ {seedFormErrors.germinationRate}
                    </span>
                  )}
                </div>

                <div className="agri-field">
                  <label className="agri-label">Đơn vị tính</label>
                  <select
                    className="agri-select"
                    value={seedForm.unit || "hạt"}
                    onChange={(e) => setSeedForm({ ...seedForm, unit: e.target.value })}
                  >
                    <option value="hạt">Hạt giống (hạt)</option>
                    <option value="cây con">Cây con giống (cây)</option>
                    <option value="gói">Gói hạt (gói)</option>
                    <option value="kg">Kilogram (kg)</option>
                  </select>
                </div>

                <div className="agri-field">
                  <label className="agri-label">⏱️ Chu kỳ sinh trưởng (ngày)</label>
                  <input
                    className="agri-input"
                    type="number"
                    min="1"
                    placeholder="VD: 90 (ngày từ gieo đến thu hoạch)"
                    value={
                      seedForm.growthDuration !== undefined && seedForm.growthDuration !== null
                        ? seedForm.growthDuration
                        : ""
                    }
                    onChange={(e) => setSeedForm({ ...seedForm, growthDuration: e.target.value })}
                  />
                </div>

                <div className="agri-field">
                  <label className="agri-label">Chất lượng kiểm định</label>
                  <select
                    className="agri-select"
                    value={seedForm.qualityStatus || "passed"}
                    onChange={(e) => setSeedForm({ ...seedForm, qualityStatus: e.target.value })}
                  >
                    <option value="passed">✅ Đạt chuẩn F1</option>
                    <option value="testing">⏳ Đang kiểm nghiệm</option>
                    <option value="failed">❌ Không đạt chuẩn</option>
                  </select>
                </div>

                <div className="agri-field">
                  <label className="agri-label">📅 Ngày nhập kho <span className="agri-required">*</span></label>
                  <input
                    className="agri-input"
                    type="date"
                    value={seedForm.importDate || ""}
                    onChange={(e) => setSeedForm({ ...seedForm, importDate: e.target.value })}
                    required
                  />
                </div>

                <div className="agri-field">
                  <label className="agri-label">⏳ Ngày hết hạn sử dụng</label>
                  <input
                    className="agri-input"
                    type="date"
                    value={seedForm.expiryDate || ""}
                    onChange={(e) => setSeedForm({ ...seedForm, expiryDate: e.target.value })}
                  />
                  <span style={{ fontSize: "11px", color: "#64748b", marginTop: "2px", display: "block" }}>
                    Ràng buộc: Phải diễn ra sau ngày nhập kho
                  </span>
                </div>
              </div>
            </div>

            <div className="agri-form-footer">
              <button
                type="button"
                className="btn-ghost"
                onClick={() => {
                  setShowSeedForm(false);
                  setEditingSeedId(null);
                }}
              >
                Hủy bỏ
              </button>
              <LoadingButton
                type="submit"
                variant="primary"
                loading={saving}
                loadingText="Đang lưu lô giống..."
                icon="✓"
              >
                {editingSeedId ? "Cập nhật Lô Giống" : "Lưu Lô Hạt Giống"}
              </LoadingButton>
            </div>
          </form>
        </div>
      )}

      {/* ── 6. TAB 1: DANH SÁCH VỤ TRỒNG ── */}
      {activeTab === "cycles" && (
        <div className="crop-card-grid">
          {paginateItems(filteredCycles, cyclesPage, CROP_CYCLE_PAGE_SIZE).map((item) => {
            const badge = statusBadges[item.status] || { text: item.status, cls: "PLANNED" };
            const survivalRate =
              item.plantedQuantity > 0
                ? (
                    ((item.plantedQuantity - (item.deadQuantity || 0)) / item.plantedQuantity) *
                    100
                  ).toFixed(1)
                : 100;
            const hasStarted = item.status !== "PLANNED" && item.status !== "CANCELLED";
            const progressPct = hasStarted ? (stageProgress[item.stage] || 0) : 0;

            return (
              <div key={item._id} className="crop-cycle-card">
                <div className="crop-card-header">
                  <div>
                    <span className="crop-code-tag">{item.cycleCode}</span>
                    <h3 className="crop-card-title">{item.name}</h3>
                    {item.allocations && item.allocations.length > 1 ? (
                      <div className="crop-alloc-summary-box">
                        <div className="crop-location-text">
                          <span>📍</span>
                          <span>{item.greenhouse?.name || "Nhà kính"}</span>
                          <span className="crop-multi-bed-pill">
                            🌱 Phân bổ {item.allocations.length} luống
                          </span>
                        </div>
                        <div className="crop-alloc-chips-row">
                          {item.allocations.map((a, idx) => (
                            <span
                              key={idx}
                              className={`crop-bed-chip ${a.isPrimary ? "primary" : ""}`}
                            >
                              {a.isPrimary && "⭐ "}
                              {a.bedName || a.bed?.name || `Luống ${idx + 1}`}:{" "}
                              <strong>{a.allocatedQuantity} cây</strong>
                            </span>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="crop-location-text">
                        <span>📍</span>
                        <span>
                          {item.greenhouse?.name || "Nhà kính"} → {item.bed?.name || "Luống"}
                        </span>
                      </div>
                    )}
                  </div>
                  <span className={`crop-status-pill ${badge.cls}`}>{badge.text}</span>
                </div>

                {/* Growth Stage Progress */}
                <div className="crop-stage-bar">
                  <div className="crop-stage-header">
                    <span>Giai đoạn sinh trưởng:</span>
                    <span className="crop-stage-badge">
                      🌱 {stageLabels[item.stage] || item.stage}
                    </span>
                  </div>
                  <div className="crop-progress-track">
                    <div className="crop-progress-fill" style={{ width: `${progressPct}%` }} />
                  </div>
                </div>

                {/* Metrics */}
                <div className="crop-metrics-table">
                  <div className="crop-metric-item">
                    <span>Loại cây & Giống:</span>
                    <strong>
                      {item.crop?.name || "Cây trồng"} ({item.variety || "Chuẩn"})
                    </strong>
                  </div>
                  <div className="crop-metric-item">
                    <span>Chỉ tiêu sản lượng:</span>
                    <strong>
                      {item.targetYield || 0} {item.yieldUnit || "kg"}
                    </strong>
                  </div>
                  <div className="crop-metric-item">
                    <span>Số lượng trồng:</span>
                    <strong>{item.plantedQuantity || 0} cây</strong>
                  </div>
                  <div className="crop-metric-item">
                    <span>Tỷ lệ sống:</span>
                    <strong style={{ color: item.deadQuantity > 0 ? "#dc2626" : "#16a34a" }}>
                      {survivalRate}% ({item.deadQuantity || 0} cây chết)
                    </strong>
                  </div>
                </div>

                {/* ── TC-CYC-026: Timeline tiến độ thực tế ── */}
                {(() => {
                  const prog = calculateCycleTimelineProgress(item);
                  return (
                    <div className="cycle-realtime-timeline">
                      <div className="timeline-header-row">
                        <span className="timeline-stage-badge">
                          🌱 <strong>Giai đoạn:</strong> {prog.stageLabel}
                        </span>
                        <span className={`timeline-time-text ${prog.isOverdue ? "text-danger" : "text-primary"}`}>
                          {prog.timeText} ({prog.percent}%)
                        </span>
                      </div>
                      <div className="timeline-bar-bg">
                        <div
                          className={`timeline-bar-fill ${prog.isOverdue ? "fill-overdue" : "fill-normal"}`}
                          style={{ width: `${prog.percent}%` }}
                        />
                      </div>
                      <div className="timeline-dates-row">
                        <span>Trồng: {prog.startDateStr}</span>
                        <span>Hôm nay</span>
                        <span>Thu hoạch: {prog.endDateStr}</span>
                      </div>
                    </div>
                  );
                })()}

                {/* ── Timeline trạng thái (ngày giờ minh bạch) ── */}
                <div className="crop-status-timeline">
                  {item.createdAt && (
                    <div className="cst-dot planned">
                      <span className="cst-icon">📋</span>
                      <div className="cst-info">
                        <span className="cst-label">Lập kế hoạch</span>
                        <span className="cst-date">{formatTimestamp(item.createdAt)}</span>
                      </div>
                    </div>
                  )}
                  {(item.actualStartDate || (item.status !== "PLANNED" && (item.plannedStartDate || item.createdAt))) && (
                    <div className="cst-dot active">
                      <span className="cst-icon">🌱</span>
                      <div className="cst-info">
                        <span className="cst-label">Bắt đầu trồng</span>
                        <span className="cst-date">
                          {formatTimestamp(item.actualStartDate || item.plannedStartDate || item.createdAt)}
                        </span>
                      </div>
                    </div>
                  )}
                  {(item.harvestedAt || (item.status === "HARVESTING" && item.updatedAt)) && (
                    <div className="cst-dot harvesting">
                      <span className="cst-icon">🌾</span>
                      <div className="cst-info">
                        <span className="cst-label">Bắt đầu thu hoạch</span>
                        <span className="cst-date">{formatTimestamp(item.harvestedAt || item.updatedAt)}</span>
                      </div>
                    </div>
                  )}
                  {(item.completedAt || (item.status === "COMPLETED" && (item.actualEndDate || item.updatedAt))) && (
                    <div className="cst-dot completed">
                      <span className="cst-icon">✅</span>
                      <div className="cst-info">
                        <span className="cst-label">Hoàn thành thu hoạch</span>
                        <span className="cst-date">
                          {formatTimestamp(item.completedAt || item.actualEndDate || item.updatedAt)}
                        </span>
                      </div>
                    </div>
                  )}
                  {(item.cancelledAt || (item.status === "CANCELLED" && item.updatedAt)) && (
                    <div className="cst-dot cancelled">
                      <span className="cst-icon">❌</span>
                      <div className="cst-info">
                        <span className="cst-label">Đã hủy vụ</span>
                        <span className="cst-date">{formatTimestamp(item.cancelledAt || item.updatedAt)}</span>
                      </div>
                    </div>
                  )}
                  {item.status === "CANCELLED" && item.cancellationReason && (
                    <div style={{
                      marginTop: "8px",
                      padding: "6px 10px",
                      background: "#fff1f2",
                      border: "1px solid #fecdd3",
                      borderRadius: "6px",
                      fontSize: "12px",
                      color: "#be123c",
                    }}>
                      <strong>Lý do hủy:</strong> {item.cancellationReason}
                    </div>
                  )}
                  {/* Hiển thị người thực hiện thay đổi cuối */}
                  {Array.isArray(item.statusHistory) && item.statusHistory.length > 0 && (() => {
                    const last = item.statusHistory[item.statusHistory.length - 1];
                    return last.changedByName ? (
                      <div className="cst-actor">
                        👤 {last.changedByName}
                        {last.changedByRole ? ` (${last.changedByRole})` : ""}
                        {last.note ? ` — ${last.note}` : ""}
                      </div>
                    ) : null;
                  })()}
                </div>

                {/* TC-HARV-015: Thanh tiến độ sản lượng tích lũy so với mục tiêu vụ mùa */}
                {(() => {
                  const targetYield = Number(item.targetYield) || 0;
                  const actualYield = Number(item.actualYield) || 0;
                  if (targetYield <= 0 && actualYield <= 0) return null;
                  const percent = targetYield > 0 ? ((actualYield / targetYield) * 100).toFixed(1) : (actualYield > 0 ? "100.0" : "0.0");
                  const barWidth = Math.min(100, Math.max(0, Number(percent)));
                  const diff = actualYield - targetYield;
                  const isExceeded = diff > 0;
                  return (
                    <div style={{ margin: "10px 0", padding: "10px", background: "#f8fafc", borderRadius: "8px", border: "1px solid #e2e8f0" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "12px", marginBottom: "4px" }}>
                        <span style={{ fontWeight: 600, color: "#334155" }}>
                          🌾 Sản lượng thu hoạch: <strong>{actualYield.toLocaleString()} / {targetYield.toLocaleString()} {item.yieldUnit || "kg"}</strong>
                        </span>
                        <span style={{ fontWeight: 700, color: isExceeded ? "#059669" : "#2563eb" }}>
                          {percent}% {isExceeded ? `(Vượt +${diff.toLocaleString()} ${item.yieldUnit || "kg"})` : ""}
                        </span>
                      </div>
                      <div style={{ height: "8px", background: "#e2e8f0", borderRadius: "4px", overflow: "hidden" }}>
                        <div
                          style={{
                            height: "100%",
                            width: `${barWidth}%`,
                            background: isExceeded ? "#10b981" : "#3b82f6",
                            borderRadius: "4px",
                            transition: "width 0.3s ease"
                          }}
                        />
                      </div>
                    </div>
                  );
                })()}

                {/* Actions */}
                <div className="crop-card-actions">
                  {item.status === "PLANNED" && !item.actualStartDate && (
                    <button className="btn-crop-action" onClick={() => editCycle(item)}>
                      ✏️ Sửa
                    </button>
                  )}

                  <button
                    className="btn-crop-action"
                    onClick={() => setHistoryModalCycle(item)}
                    title="Xem chi tiết & lịch sử chuyển đổi trạng thái"
                  >
                    📜 Chi tiết & Lịch sử {item.statusHistory?.length ? `(${item.statusHistory.length})` : ""}
                  </button>

                  {/* TC-HARV-005 -> 027: Nút quản lý đợt thu hoạch (chỉ Quản lý hoặc Admin) */}
                  {isManagerOrHigher && (item.status === "ACTIVE" || item.status === "HARVESTING" || item.status === "COMPLETED") && (
                    <button
                      className="btn-crop-action"
                      style={{ background: "#ecfdf5", color: "#065f46", border: "1px solid #a7f3d0", fontWeight: 600 }}
                      onClick={() => triggerOpenHarvestBatchModal(item, (item.harvestBatches && item.harvestBatches.length > 0) ? "batches" : "record")}
                      title="Quản lý và ghi nhận đợt thu hoạch"
                    >
                      🌾 Đợt thu hoạch {item.harvestBatches?.filter((b) => b.status !== "CANCELLED").length ? `(${item.harvestBatches.filter((b) => b.status !== "CANCELLED").length})` : ""}
                    </button>
                  )}

                  {/* TC-CYC-025: Nút xuất nhật ký VietGAP */}
                  <button
                    className="btn-crop-action"
                    onClick={() => handleExportVietGAP(item)}
                    style={{ background: "#ecfdf5", color: "#065f46", borderColor: "#a7f3d0" }}
                    title="Xuất hồ sơ nhật ký canh tác chuẩn VietGAP ra file Excel"
                  >
                    📖 Sổ VietGAP
                  </button>

                  {item.status === "PLANNED" && (
                    <button
                      className="btn-crop-action btn-crop-start"
                      disabled={actionLoadingId === item._id}
                      onClick={() => updateCycleStatus(item._id, "ACTIVE", "cay_con")}
                    >
                      {actionLoadingId === item._id ? "⏳ Đang bắt đầu..." : "🚀 Bắt đầu vụ"}
                    </button>
                  )}

                  {item.status === "ACTIVE" && (
                    <>
                      <select
                        className="crop-filter-select"
                        style={{ padding: "4px 8px", fontSize: "12px" }}
                        value={item.stage}
                        disabled={actionLoadingId === item._id}
                        onChange={(e) => updateCycleStatus(item._id, "ACTIVE", e.target.value)}
                      >
                        <option value="gieo_uom">Gieo / Ươm</option>
                        <option value="cay_con">Cây con</option>
                        <option value="phat_trien">Phát triển thân lá</option>
                        <option value="ra_hoa">Ra hoa</option>
                        <option value="dau_qua">Đậu quả</option>
                        <option value="thu_hoach">Thu hoạch</option>
                      </select>

                      <button
                        className="btn-crop-action btn-crop-harvest"
                        disabled={actionLoadingId === item._id}
                        onClick={() => triggerHarvestCycle(item)}
                      >
                        {actionLoadingId === item._id ? "⏳..." : "🌾 Vào thu hoạch"}
                      </button>

                      <button
                        className="btn-crop-action"
                        onClick={() => triggerRecordLoss(item)}
                        title="Ghi nhận cây hao hụt"
                      >
                        📉 + Hao hụt
                      </button>
                    </>
                  )}

                  {item.status === "HARVESTING" && (
                    <button
                      className="btn-crop-action btn-crop-complete"
                      disabled={actionLoadingId === item._id}
                      onClick={() => triggerCompleteCycle(item)}
                    >
                      {actionLoadingId === item._id ? "⏳..." : "✅ Hoàn thành vụ"}
                    </button>
                  )}

                  {/* TC-CYC-005: Hủy vụ mùa do bất khả kháng / thiên tai */}
                  {(item.status === "ACTIVE" || item.status === "PLANNED" || item.status === "HARVESTING") && (
                    <button
                      className="btn-crop-action btn-crop-cancel"
                      style={{
                        background: "#fff1f2",
                        color: "#e11d48",
                        border: "1px solid #fecdd3",
                        fontWeight: 600,
                      }}
                      onClick={() => triggerCancelCycle(item)}
                      title="Hủy vụ trồng do sự cố thiên tai hoặc sâu bệnh nặng"
                    >
                      🚫 Hủy vụ
                    </button>
                  )}

                  <button
                    className="btn-crop-action btn-crop-delete"
                    onClick={() => triggerDeleteCycle(item)}
                    title="Xóa vụ trồng"
                  >
                    🗑️ Xóa
                  </button>
                </div>
              </div>
            );
          })}

          {filteredCycles.length === 0 && (
            <div style={{ gridColumn: "1 / -1" }}>
              <div className="care-empty-state">
                <div className="care-empty-icon">🌾</div>
                <h3 className="care-empty-title">Không tìm thấy vụ trồng nào</h3>
                <p className="care-empty-desc">
                  {cycleSearch ||
                  cycleStatusFilter !== "all" ||
                  cascadeFilters.greenhouseId !== "all" ||
                  cascadeFilters.bedId !== "all" ||
                  cascadeFilters.cropName !== "all"
                    ? "Không có vụ trồng nào khớp với tiêu chí tìm kiếm và bộ lọc đang chọn."
                    : "Chưa có vụ trồng nào được lập kế hoạch. Bấm nút '+ Lập kế hoạch vụ trồng' ở trên."}
                </p>
              </div>
            </div>
          )}

          {filteredCycles.length > 0 && (
            <div style={{ gridColumn: "1 / -1" }}>
              <Pagination
                currentPage={cyclesPage}
                totalItems={filteredCycles.length}
                pageSize={CROP_CYCLE_PAGE_SIZE}
                onPageChange={setCyclesPage}
                itemLabel="vụ trồng"
              />
            </div>
          )}
        </div>
      )}

      {/* ── 7. TAB 2: KHO LÔ HẠT GIỐNG ── */}
      {activeTab === "seeds" && (
        <div className="seed-card-grid">
          {paginateItems(filteredSeeds, seedsPage, SEED_BATCH_PAGE_SIZE).map((seed) => {
            const expInfo = getSeedExpiryInfo(seed);
            return (
              <div key={seed._id} className="seed-card">
                <div className="seed-card-header">
                  <span className="seed-batch-pill">🏷️ {seed.batchCode}</span>
                  <div style={{ display: "flex", gap: "6px", alignItems: "center", flexWrap: "wrap" }}>
                    {seed.status === "disposed" && (
                      <span style={{ fontSize: "11px", fontWeight: "bold", background: "#f1f5f9", color: "#475569", padding: "2px 8px", borderRadius: "12px", border: "1px solid #cbd5e1" }}>
                        🗑️ Đã thanh lý
                      </span>
                    )}
                    {(seed.status === "expired" || expInfo.isExpired) && seed.status !== "disposed" && (
                      <span style={{ fontSize: "11px", fontWeight: "bold", background: "#fee2e2", color: "#b91c1c", padding: "2px 8px", borderRadius: "12px", border: "1px solid #fca5a5" }}>
                        ⚠️ Đã hết hạn
                      </span>
                    )}
                    {expInfo.isNearExpiry && seed.status !== "disposed" && seed.status !== "expired" && (
                      <span style={{ fontSize: "11px", fontWeight: "bold", background: "#fef3c7", color: "#b45309", padding: "2px 8px", borderRadius: "12px", border: "1px solid #fde68a" }}>
                        ⏳ Hết hạn sau {expInfo.daysLeft} ngày
                      </span>
                    )}
                    {(seed.status === "depleted" || seed.quantity <= 0) && seed.status !== "disposed" && (
                      <span style={{ fontSize: "11px", fontWeight: "bold", background: "#fee2e2", color: "#b91c1c", padding: "2px 8px", borderRadius: "12px", border: "1px solid #fca5a5" }}>
                        Hết kho
                      </span>
                    )}
                    <span className={`seed-quality-badge ${seed.qualityStatus || "passed"}`}>
                      {seed.qualityStatus === "passed"
                        ? "🟢 Đạt chuẩn F1"
                        : seed.qualityStatus === "testing"
                        ? "🟡 Đang thử nghiệm"
                        : "🔴 Không đạt"}
                    </span>
                  </div>
                </div>

                <div>
                  <h3 className="seed-title">{seed.variety}</h3>
                  <p className="seed-crop-name">Cây trồng: {seed.crop?.name || "Chưa gán"}</p>
                </div>

                <div className="seed-meta-box">
                  <div className="seed-meta-row">
                    <span>🏢 Nhà cung cấp:</span>
                    <strong>{seed.supplier || "Viện giống"}</strong>
                  </div>
                  <div className="seed-meta-row">
                    <span>🌍 Xuất xứ:</span>
                    <strong>{seed.origin || "Việt Nam"}</strong>
                  </div>
                  <div className="seed-meta-row">
                    <span>📦 Tồn kho giống:</span>
                    <strong style={{ color: seed.quantity > 0 ? "#059669" : "#dc2626" }}>
                      {seed.quantity} {seed.unit}
                    </strong>
                  </div>
                  <div className="seed-meta-row">
                    <span>🌱 Tỷ lệ nảy mầm:</span>
                    <strong style={{ color: seed.germinationRate != null ? "#059669" : "inherit" }}>
                      {seed.germinationRate != null ? `${seed.germinationRate}%` : "--"}
                    </strong>
                  </div>
                  <div className="seed-meta-row">
                    <span>⏱️ Chu kỳ sinh trưởng:</span>
                    <strong>{seed.growthDuration ? `${seed.growthDuration} ngày` : "--"}</strong>
                  </div>
                  <div className="seed-meta-row">
                    <span>📅 Ngày nhập kho:</span>
                    <strong>
                      {seed.importDate || seed.receivedDate
                        ? new Date(seed.importDate || seed.receivedDate).toLocaleDateString("vi-VN")
                        : "--"}
                    </strong>
                  </div>
                  <div className="seed-meta-row">
                    <span>⏳ Hạn sử dụng:</span>
                    <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                      <strong
                        style={{
                          color: expInfo.isExpired ? "#dc2626" : expInfo.isNearExpiry ? "#b45309" : "inherit",
                        }}
                      >
                        {seed.expiryDate
                          ? new Date(seed.expiryDate).toLocaleDateString("vi-VN")
                          : "--"}
                      </strong>
                      {expInfo.isExpired && (
                        <span style={{ fontSize: "11px", fontWeight: "bold", background: "#fee2e2", color: "#b91c1c", padding: "1px 6px", borderRadius: "8px", border: "1px solid #fca5a5" }}>
                          ❌ Quá hạn
                        </span>
                      )}
                      {expInfo.isNearExpiry && (
                        <span style={{ fontSize: "11px", fontWeight: "bold", background: "#fef3c7", color: "#b45309", padding: "1px 6px", borderRadius: "8px", border: "1px solid #fde68a" }}>
                          ⏳ Còn {expInfo.daysLeft} ngày
                        </span>
                      )}
                    </div>
                  </div>
                  {seed.status === "inactive" && (
                    <div style={{ background: "#fef3c7", border: "1px solid #fde68a", color: "#92400e", padding: "6px 10px", borderRadius: "8px", fontSize: "11.5px", marginTop: "6px" }}>
                      🔒 <strong>Đã ngưng sử dụng:</strong> {seed.deactivationReason || "Lý do khác"} {seed.deactivationNote ? `— ${seed.deactivationNote}` : ""}
                    </div>
                  )}
                  {seed.disposedQuantity > 0 && (
                    <div style={{ background: "#fef2f2", border: "1px solid #fca5a5", color: "#991b1b", padding: "6px 10px", borderRadius: "8px", fontSize: "11.5px", marginTop: "6px" }}>
                      🗑️ <strong>Đã thanh lý:</strong> {seed.disposedQuantity} {seed.unit} — Lý do: {seed.disposalReason || "Tiêu hủy / hỏng"} {seed.disposalNote ? `(${seed.disposalNote})` : ""}
                    </div>
                  )}
                </div>

                <div className="crop-card-actions">
                  <button className="btn-crop-action" onClick={() => editSeed(seed)}>
                    ✏️ Sửa lô giống
                  </button>
                  {seed.quantity > 0 && seed.status !== "disposed" && (
                    <button
                      className="btn-crop-action"
                      style={{ color: "#b91c1c", borderColor: "#fca5a5", background: "#fef2f2" }}
                      onClick={() => handleOpenDispose(seed)}
                      title="Hủy / Thanh lý lô hạt giống bị hỏng hoặc hết hạn"
                    >
                      🔥 Thanh lý lô
                    </button>
                  )}
                  {seed.status === "inactive" ? (
                    <button
                      className="btn-crop-action"
                      style={{ color: "#16a34a", borderColor: "#86efac", background: "#f0fdf4" }}
                      onClick={() => handleReactivateItem(seed, "seed")}
                    >
                      ✅ Kích hoạt lại
                    </button>
                  ) : (
                    <button
                      className="btn-crop-action"
                      style={{ color: "#d97706", borderColor: "#fde68a", background: "#fffbeb" }}
                      onClick={() => handleOpenDeactivate(seed, "seed")}
                    >
                      🔒 Ngưng sử dụng
                    </button>
                  )}
                  <button
                    className="btn-crop-action btn-crop-delete"
                    onClick={() => triggerDeleteSeed(seed)}
                  >
                    🗑️ Xóa
                  </button>
                </div>
              </div>
            );
          })}

          {filteredSeeds.length === 0 && (
            <div style={{ gridColumn: "1 / -1" }}>
              <div className="care-empty-state">
                <div className="care-empty-icon">🌱</div>
                <h3 className="care-empty-title">Không tìm thấy lô giống nào</h3>
                <p className="care-empty-desc">
                  {seedSearch || seedStatusFilter !== "all"
                    ? "Không có lô giống nào khớp với tiêu chí tìm kiếm."
                    : "Kho giống hiện đang trống. Bấm nút '+ Nhập lô giống mới' để bổ sung."}
                </p>
              </div>
            </div>
          )}

          {filteredSeeds.length > 0 && (
            <div style={{ gridColumn: "1 / -1" }}>
              <Pagination
                currentPage={seedsPage}
                totalItems={filteredSeeds.length}
                pageSize={SEED_BATCH_PAGE_SIZE}
                onPageChange={setSeedsPage}
                itemLabel="lô hạt giống"
              />
            </div>
          )}
        </div>
      )}

      {/* ── MODAL THÊM / CẬP NHẬT GIỐNG CÂY TRỒNG ── */}
      {showCropForm && (
        <div
          className="crop-modal-overlay"
          onClick={() => {
            setShowCropForm(false);
            setEditingCropId(null);
          }}
        >
          <div className="crop-modal-card" onClick={(e) => e.stopPropagation()} style={{ maxWidth: "540px" }}>
            <h3 className="crop-modal-title">
              {editingCropId ? "✏️ Cập nhật giống cây trồng" : "🌱 Thêm giống cây trồng mới"}
            </h3>
            <p className="crop-modal-desc">
              Khai báo giống cây trồng vào danh mục quản lý để sử dụng cho các vụ canh tác và lô hạt giống.
            </p>

            <form onSubmit={handleSaveCrop} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              <div className="agri-field">
                <label className="agri-label">Tên giống cây trồng <span className="agri-required">*</span></label>
                <input
                  className="agri-input"
                  placeholder="Ví dụ: Cà chua Cherry đỏ, Dưa leo baby..."
                  value={cropForm.name}
                  onChange={(e) => setCropForm({ ...cropForm, name: e.target.value })}
                  required
                  autoFocus
                />
                {cropFormErrors.name && (
                  <span style={{ color: "#dc2626", fontSize: "12px" }}>{cropFormErrors.name}</span>
                )}
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                <div className="agri-field">
                  <label className="agri-label">Nhóm / Danh mục</label>
                  <select
                    className="agri-select"
                    value={cropForm.categoryName}
                    onChange={(e) => setCropForm({ ...cropForm, categoryName: e.target.value })}
                  >
                    <option value="Rau">Rau ăn lá</option>
                    <option value="Củ">Củ</option>
                    <option value="Quả">Quả / Trái</option>
                    <option value="Hoa">Hoa</option>
                    <option value="Khác">Khác</option>
                  </select>
                </div>

                <div className="agri-field">
                  <label className="agri-label">Chu kỳ sinh trưởng (ngày)</label>
                  <input
                    className="agri-input"
                    type="number"
                    min="1"
                    placeholder="VD: 45"
                    value={cropForm.growthDays}
                    onChange={(e) => setCropForm({ ...cropForm, growthDays: e.target.value })}
                  />
                  {cropFormErrors.growthDays && (
                    <span style={{ color: "#dc2626", fontSize: "12px" }}>{cropFormErrors.growthDays}</span>
                  )}
                </div>
              </div>

              <div className="agri-field">
                <label className="agri-label">Mô tả / Đặc tính sinh học</label>
                <textarea
                  className="agri-textarea"
                  rows={2}
                  placeholder="Khả năng kháng sâu bệnh, yêu cầu nhiệt độ/độ ẩm..."
                  value={cropForm.description}
                  onChange={(e) => setCropForm({ ...cropForm, description: e.target.value })}
                />
              </div>

              <div className="crop-modal-actions" style={{ marginTop: "8px" }}>
                <button
                  type="button"
                  className="crop-btn-ghost"
                  onClick={() => {
                    setShowCropForm(false);
                    setEditingCropId(null);
                  }}
                >
                  Hủy bỏ
                </button>
                <button type="submit" className="crop-btn-primary" disabled={saving}>
                  {saving ? "Đang lưu..." : editingCropId ? "Cập nhật giống" : "Lưu giống cây"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── 8. CONFIRMATION MODAL ── */}
      {confirmModal.isOpen && (
        <div
          className="crop-modal-overlay"
          onClick={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
        >
          <div className="crop-modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 className="crop-modal-title">{confirmModal.title}</h3>
            <p className="crop-modal-desc">{confirmModal.message}</p>

            {confirmModal.type === "record_loss" && (
              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                <input
                  className="agri-input"
                  type="number"
                  min="1"
                  value={confirmModal.inputValue}
                  onChange={(e) =>
                    setConfirmModal((prev) => ({ ...prev, inputValue: e.target.value }))
                  }
                  autoFocus
                />
              </div>
            )}

            {(confirmModal.type === "harvest_cycle" || confirmModal.type === "complete_cycle") && (
              <div style={{ display: "flex", flexDirection: "column", gap: "6px", marginTop: "10px" }}>
                <label style={{ fontSize: "12.5px", fontWeight: 700, color: "#334155" }}>
                  📝 Ghi chú nhật ký thu hoạch (Lưu vào lịch sử minh bạch):
                </label>
                <input
                  className="agri-input"
                  type="text"
                  placeholder="Nhập ghi chú sản lượng, tình trạng nông sản..."
                  value={confirmModal.inputValue}
                  onChange={(e) =>
                    setConfirmModal((prev) => ({ ...prev, inputValue: e.target.value }))
                  }
                  autoFocus
                />
              </div>
            )}

            {/* TC-CYC-005: Form nhập lý do hủy vụ */}
            {confirmModal.type === "cancel_cycle" && (
              <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "12px" }}>
                <label style={{ fontSize: "12.5px", fontWeight: 700, color: "#b91c1c" }}>
                  ⚠️ Lý do hủy vụ trồng (Bắt buộc / Lưu vào lịch sử nhật ký luống):
                </label>
                <input
                  className="agri-input"
                  type="text"
                  placeholder="Nhập lý do hủy vụ (vd: Ngập úng cục bộ do mưa bão)..."
                  value={confirmModal.inputValue}
                  onChange={(e) =>
                    setConfirmModal((prev) => ({ ...prev, inputValue: e.target.value }))
                  }
                  autoFocus
                />
                <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginTop: "4px" }}>
                  <span style={{ fontSize: "11.5px", color: "#64748b" }}>Gợi ý nhanh:</span>
                  {[
                    "Ngập úng cục bộ do mưa bão",
                    "Bùng phát dịch bệnh nghiêm trọng",
                    "Hư hỏng hệ thống tưới / nhà kính",
                    "Cây con chết hàng loạt không thể phục hồi",
                  ].map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => setConfirmModal((prev) => ({ ...prev, inputValue: chip }))}
                      style={{
                        fontSize: "11.5px",
                        padding: "2px 8px",
                        background: "#fee2e2",
                        color: "#991b1b",
                        border: "1px solid #fca5a5",
                        borderRadius: "12px",
                        cursor: "pointer",
                      }}
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="crop-modal-actions">
              <button
                type="button"
                className="care-modal-btn-cancel"
                onClick={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
                disabled={confirmModal.isLoading}
              >
                Hủy bỏ
              </button>
              <LoadingButton
                variant={confirmModal.confirmClass || "danger"}
                loading={confirmModal.isLoading}
                loadingText="Đang xử lý..."
                onClick={handleModalConfirm}
              >
                {confirmModal.confirmText}
              </LoadingButton>
            </div>
          </div>
        </div>
      )}

      {/* ── 8B. MODAL THANH LÝ LÔ HẠT GIỐNG (TC-SEED-017, TC-SEED-017A) ── */}
      {disposeModal.isOpen && disposeModal.seed && (
        <div className="crop-modal-overlay" onClick={handleCloseDispose}>
          <div
            className="crop-modal-card"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: "540px", width: "95%" }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                borderBottom: "1px solid #e2e8f0",
                paddingBottom: "12px",
                marginBottom: "16px",
              }}
            >
              <div>
                <span
                  style={{
                    fontSize: "11px",
                    fontWeight: 800,
                    color: "#dc2626",
                    textTransform: "uppercase",
                    letterSpacing: "1px",
                  }}
                >
                  🔥 XỬ LÝ THANH LÝ LÔ GIỐNG
                </span>
                <h3 style={{ margin: "4px 0 0 0", fontSize: "18px", color: "#0f172a" }}>
                  Thanh lý lô: {disposeModal.seed.batchCode}
                </h3>
                <small style={{ color: "#64748b" }}>
                  Giống cây: <strong>{disposeModal.seed.crop?.name || "Cây trồng"}</strong> ({disposeModal.seed.variety}) — Tồn hiện tại: <strong>{disposeModal.seed.quantity} {disposeModal.seed.unit}</strong>
                </small>
              </div>
              <button type="button" className="btn-close-circle" onClick={handleCloseDispose}>
                ✕
              </button>
            </div>

            {disposeModal.error && (
              <div
                style={{
                  background: "#fef2f2",
                  border: "1px solid #fecaca",
                  color: "#b91c1c",
                  padding: "10px 14px",
                  borderRadius: "8px",
                  fontSize: "13px",
                  marginBottom: "14px",
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                }}
              >
                <span>⚠️</span>
                <span>{disposeModal.error}</span>
              </div>
            )}

            <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              {/* Hình thức thanh lý */}
              <div>
                <label style={{ fontSize: "13px", fontWeight: 600, color: "#334155", display: "block", marginBottom: "6px" }}>
                  Hình thức thanh lý <span style={{ color: "#dc2626" }}>*</span>
                </label>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                  <label
                    style={{
                      border: disposeModal.isFullDisposal ? "2px solid #ef4444" : "1px solid #cbd5e1",
                      background: disposeModal.isFullDisposal ? "#fef2f2" : "#f8fafc",
                      borderRadius: "8px",
                      padding: "10px",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "flex-start",
                      gap: "8px",
                    }}
                  >
                    <input
                      type="radio"
                      name="disposalScope"
                      checked={disposeModal.isFullDisposal}
                      onChange={() => setDisposeModal((prev) => ({ ...prev, isFullDisposal: true, error: "" }))}
                      style={{ marginTop: "2px" }}
                    />
                    <div>
                      <strong style={{ fontSize: "13px", color: "#1e293b", display: "block" }}>
                        Thanh lý toàn bộ
                      </strong>
                      <span style={{ fontSize: "11px", color: "#64748b" }}>
                        Hủy toàn bộ {disposeModal.seed.quantity} {disposeModal.seed.unit}. Trạng thái chuyển thành "Đã thanh lý".
                      </span>
                    </div>
                  </label>

                  <label
                    style={{
                      border: !disposeModal.isFullDisposal ? "2px solid #f59e0b" : "1px solid #cbd5e1",
                      background: !disposeModal.isFullDisposal ? "#fffbeb" : "#f8fafc",
                      borderRadius: "8px",
                      padding: "10px",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "flex-start",
                      gap: "8px",
                    }}
                  >
                    <input
                      type="radio"
                      name="disposalScope"
                      checked={!disposeModal.isFullDisposal}
                      onChange={() => setDisposeModal((prev) => ({ ...prev, isFullDisposal: false, error: "" }))}
                      style={{ marginTop: "2px" }}
                    />
                    <div>
                      <strong style={{ fontSize: "13px", color: "#1e293b", display: "block" }}>
                        Thanh lý một phần
                      </strong>
                      <span style={{ fontSize: "11px", color: "#64748b" }}>
                        Trừ bớt số lượng hư hỏng. Phần còn lại vẫn sử dụng bình thường.
                      </span>
                    </div>
                  </label>
                </div>
              </div>

              {/* Số lượng thanh lý nếu là một phần */}
              {!disposeModal.isFullDisposal && (
                <div>
                  <label style={{ fontSize: "13px", fontWeight: 600, color: "#334155", display: "block", marginBottom: "4px" }}>
                    Số lượng cần thanh lý ({disposeModal.seed.unit}) <span style={{ color: "#dc2626" }}>*</span>
                  </label>
                  <input
                    type="number"
                    min="1"
                    max={disposeModal.seed.quantity}
                    value={disposeModal.disposedQuantity}
                    onChange={(e) => setDisposeModal((prev) => ({ ...prev, disposedQuantity: e.target.value, error: "" }))}
                    placeholder={`Tối đa ${disposeModal.seed.quantity} ${disposeModal.seed.unit}`}
                    className="crop-input"
                    style={{ width: "100%" }}
                  />
                  <small style={{ color: "#64748b", marginTop: "3px", display: "block" }}>
                    Tồn khả dụng hiện tại: <strong>{disposeModal.seed.quantity} {disposeModal.seed.unit}</strong>
                  </small>
                </div>
              )}

              {/* Lý do thanh lý */}
              <div>
                <label style={{ fontSize: "13px", fontWeight: 600, color: "#334155", display: "block", marginBottom: "4px" }}>
                  Lý do thanh lý <span style={{ color: "#dc2626" }}>*</span>
                </label>
                <select
                  value={disposeModal.reason}
                  onChange={(e) => setDisposeModal((prev) => ({ ...prev, reason: e.target.value, error: "" }))}
                  className="crop-input"
                  style={{ width: "100%" }}
                >
                  <option value="Hạt giống hết hạn">Hạt giống hết hạn sử dụng</option>
                  <option value="Hạt giống bị ẩm mốc / hư hỏng">Hạt giống bị ẩm mốc / hư hỏng</option>
                  <option value="Tỷ lệ nảy mầm suy giảm nghiêm trọng">Tỷ lệ nảy mầm suy giảm nghiêm trọng</option>
                  <option value="Nhiễm nấm / sâu mọt / mầm bệnh">Nhiễm nấm / sâu mọt / mầm bệnh</option>
                  <option value="Lô giống không đạt tiêu chuẩn kiểm nghiệm">Lô giống không đạt tiêu chuẩn kiểm nghiệm</option>
                  <option value="Hư hại do lỗi bảo quản / kho bãi">Hư hại do lỗi bảo quản / kho bãi</option>
                  <option value="Thay đổi kế hoạch canh tác">Thay đổi kế hoạch canh tác</option>
                  <option value="Lý do khác">Lý do khác (Nhập chi tiết)</option>
                </select>
              </div>

              {disposeModal.reason === "Lý do khác" && (
                <div>
                  <label style={{ fontSize: "13px", fontWeight: 600, color: "#334155", display: "block", marginBottom: "4px" }}>
                    Chi tiết lý do khác <span style={{ color: "#dc2626" }}>*</span>
                  </label>
                  <input
                    type="text"
                    value={disposeModal.customReason}
                    onChange={(e) => setDisposeModal((prev) => ({ ...prev, customReason: e.target.value, error: "" }))}
                    placeholder="Nhập cụ thể nguyên nhân thanh lý..."
                    className="crop-input"
                    style={{ width: "100%" }}
                  />
                </div>
              )}

              {/* Ghi chú bổ sung */}
              <div>
                <label style={{ fontSize: "13px", fontWeight: 600, color: "#334155", display: "block", marginBottom: "4px" }}>
                  Ghi chú biên bản / Người chứng kiến
                </label>
                <textarea
                  value={disposeModal.notes}
                  onChange={(e) => setDisposeModal((prev) => ({ ...prev, notes: e.target.value }))}
                  rows={2}
                  placeholder="Ghi chú thêm số biên bản hoặc thông tin kiểm định (nếu có)..."
                  className="crop-input"
                  style={{ width: "100%", resize: "vertical" }}
                />
              </div>
            </div>

            <div
              style={{
                display: "flex",
                justifyContent: "flex-end",
                gap: "10px",
                marginTop: "20px",
                borderTop: "1px solid #f1f5f9",
                paddingTop: "14px",
              }}
            >
              <button type="button" className="care-modal-btn-cancel" onClick={handleCloseDispose} disabled={disposeModal.submitting}>
                Hủy bỏ
              </button>
              <LoadingButton
                type="button"
                loading={disposeModal.submitting}
                onClick={handleConfirmDispose}
                className="btn-danger"
                style={{
                  background: "#dc2626",
                  color: "#fff",
                  border: "none",
                  padding: "9px 18px",
                  borderRadius: "8px",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                🔥 Xác nhận thanh lý
              </LoadingButton>
            </div>
          </div>
        </div>
      )}

      {/* ── 9. MODAL XEM CHI TIẾT LỊCH SỬ CHUYỂN ĐỔI TRẠNG THÁI & TIẾN TRÌNH ── */}
      {historyModalCycle && (() => {
        const timelineInfo = calculateCycleStagesTimeline(historyModalCycle);
        return (
          <div className="crop-modal-overlay" onClick={() => setHistoryModalCycle(null)}>
            <div
              className="crop-modal-card"
              onClick={(e) => e.stopPropagation()}
              style={{ maxWidth: "780px", width: "95%" }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  borderBottom: "1px solid #e2e8f0",
                  paddingBottom: "14px",
                  marginBottom: "16px",
                }}
              >
                <div>
                  <span
                    style={{
                      fontSize: "11px",
                      fontWeight: 800,
                      color: "#059669",
                      textTransform: "uppercase",
                      letterSpacing: "1.2px",
                    }}
                  >
                    📜 CHI TIẾT & LỊCH SỬ VỤ TRỒNG
                  </span>
                  <h3 style={{ margin: "4px 0 0 0", fontSize: "19px", color: "#0f172a" }}>
                    {historyModalCycle.name} ({historyModalCycle.cycleCode})
                  </h3>
                  <small style={{ color: "#64748b" }}>
                    Theo dõi tiến trình sinh trưởng, mốc chuyển đổi giai đoạn canh tác và kiểm tra tính toàn vẹn thời gian
                  </small>
                </div>
                <button
                  type="button"
                  className="btn-close-circle"
                  onClick={() => setHistoryModalCycle(null)}
                >
                  ✕
                </button>
              </div>

              {/* Tab Switcher */}
              <div style={{ display: "flex", gap: "8px", borderBottom: "2px solid #e2e8f0", marginBottom: "16px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  onClick={() => setHistoryModalTab("timeline")}
                  style={{
                    padding: "8px 14px",
                    border: "none",
                    borderBottom: historyModalTab === "timeline" ? "3px solid #059669" : "3px solid transparent",
                    background: "transparent",
                    fontWeight: historyModalTab === "timeline" ? 700 : 500,
                    color: historyModalTab === "timeline" ? "#059669" : "#64748b",
                    cursor: "pointer",
                    fontSize: "13px",
                    display: "flex",
                    alignItems: "center",
                    gap: "5px"
                  }}
                >
                  🌱 Tiến trình & Kế hoạch
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryModalTab("stages")}
                  style={{
                    padding: "8px 14px",
                    border: "none",
                    borderBottom: historyModalTab === "stages" ? "3px solid #059669" : "3px solid transparent",
                    background: "transparent",
                    fontWeight: historyModalTab === "stages" ? 700 : 500,
                    color: historyModalTab === "stages" ? "#059669" : "#64748b",
                    cursor: "pointer",
                    fontSize: "13px",
                    display: "flex",
                    alignItems: "center",
                    gap: "5px"
                  }}
                >
                  🖼️ 4–5 Mức sinh trưởng ({Array.isArray(historyModalCycle.growthStageImages) ? historyModalCycle.growthStageImages.length : 0})
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryModalTab("growthLog")}
                  style={{
                    padding: "8px 14px",
                    border: "none",
                    borderBottom: historyModalTab === "growthLog" ? "3px solid #059669" : "3px solid transparent",
                    background: "transparent",
                    fontWeight: historyModalTab === "growthLog" ? 700 : 500,
                    color: historyModalTab === "growthLog" ? "#059669" : "#64748b",
                    cursor: "pointer",
                    fontSize: "13px",
                    display: "flex",
                    alignItems: "center",
                    gap: "5px"
                  }}
                >
                  📝 Nhật ký sinh trưởng ({Array.isArray(historyModalCycle.growthLogs) ? historyModalCycle.growthLogs.length : 0})
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryModalTab("history")}
                  style={{
                    padding: "8px 14px",
                    border: "none",
                    borderBottom: historyModalTab === "history" ? "3px solid #059669" : "3px solid transparent",
                    background: "transparent",
                    fontWeight: historyModalTab === "history" ? 700 : 500,
                    color: historyModalTab === "history" ? "#059669" : "#64748b",
                    cursor: "pointer",
                    fontSize: "13px",
                    display: "flex",
                    alignItems: "center",
                    gap: "5px"
                  }}
                >
                  📜 Lịch sử trạng thái ({historyModalCycle.statusHistory?.length || 0})
                </button>
              </div>

              {/* Tab 1: Timeline */}
              {historyModalTab === "timeline" && (
                <div style={{ maxHeight: "430px", overflowY: "auto", paddingRight: "4px" }}>
                  {timelineInfo.hasMismatch && (
                    <div
                      style={{
                        background: "#fffbeb",
                        border: "1px solid #fde68a",
                        borderRadius: "8px",
                        padding: "10px 14px",
                        marginBottom: "14px",
                        display: "flex",
                        alignItems: "center",
                        gap: "10px",
                        color: "#92400e",
                        fontSize: "13px",
                      }}
                    >
                      <span style={{ fontSize: "20px" }}>⚠️</span>
                      <div>
                        <strong>Cảnh báo lệch thời gian chu kỳ:</strong> Tổng số ngày của các giai đoạn ({timelineInfo.totalDays} ngày) không khớp với thời gian sinh trưởng cấu hình của giống cây ({timelineInfo.growthDays} ngày). Vui lòng cập nhật lại cấu hình giống để lịch trình chuẩn xác nhất.
                      </div>
                    </div>
                  )}

                  <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                    {timelineInfo.stages.map((stage) => {
                      const isCompleted = stage.status === "completed";
                      const isActive = stage.status === "active";
                      return (
                        <div
                          key={stage.order || stage.index}
                          style={{
                            border: isActive ? "2px solid #10b981" : "1px solid #e2e8f0",
                            background: isActive ? "#f0fdf4" : isCompleted ? "#f8fafc" : "#ffffff",
                            borderRadius: "10px",
                            padding: "12px 16px",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: "12px",
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                            <div
                              style={{
                                width: "32px",
                                height: "32px",
                                borderRadius: "50%",
                                background: isCompleted ? "#10b981" : isActive ? "#059669" : "#cbd5e1",
                                color: "#ffffff",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                fontWeight: 800,
                                fontSize: "14px",
                              }}
                            >
                              {isCompleted ? "✓" : stage.index}
                            </div>
                            <div>
                              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                                <strong style={{ fontSize: "14px", color: isActive ? "#065f46" : "#1e293b" }}>
                                  {stage.name}
                                </strong>
                                <span style={{ fontSize: "12px", color: "#64748b", background: "#f1f5f9", padding: "2px 8px", borderRadius: "12px" }}>
                                  ⏱️ {stage.durationDays} ngày
                                </span>
                              </div>
                              <span style={{ fontSize: "12px", color: "#64748b", marginTop: "2px", display: "block" }}>
                                Thời gian: <strong>{stage.startDateStr}</strong> ➔ <strong>{stage.endDateStr}</strong>
                              </span>
                            </div>
                          </div>
                          <div>
                            {isCompleted ? (
                              <span style={{ background: "#dcfce7", color: "#15803d", padding: "4px 10px", borderRadius: "12px", fontSize: "12px", fontWeight: 700 }}>
                                Đã hoàn thành
                              </span>
                            ) : isActive ? (
                              <span style={{ background: "#bbf7d0", color: "#166534", padding: "4px 10px", borderRadius: "12px", fontSize: "12px", fontWeight: 800 }}>
                                Đang diễn ra
                              </span>
                            ) : (
                              <span style={{ background: "#f1f5f9", color: "#64748b", padding: "4px 10px", borderRadius: "12px", fontSize: "12px", fontWeight: 600 }}>
                                Sắp tới
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Tab 2: TC-CYC-027 — 4-5 Mức độ phát triển hình ảnh của cây */}
              {historyModalTab === "stages" && (
                <div style={{ maxHeight: "430px", overflowY: "auto", paddingRight: "4px" }}>
                  <div style={{ marginBottom: "12px", background: "#f0fdf4", border: "1px solid #bbf7d0", padding: "10px 14px", borderRadius: "8px", fontSize: "12.5px", color: "#166534" }}>
                    🌿 <strong>Theo dõi hình thái 5 giai đoạn sinh trưởng của cây trồng:</strong> Bạn có thể tải lên ảnh chụp thực tế tại luống (JPG, PNG, WebP &le; 5MB) để lưu trữ hồ sơ VietGAP và giám sát hình thái phát triển.
                  </div>

                  <div className="growth-stages-grid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: "12px" }}>
                    {[
                      { index: 1, name: "Gieo hạt / Ươm mầm", desc: "Hạt nảy mầm, rễ mầm xuất hiện, lá mầm xòe" },
                      { index: 2, name: "Cây con / Sinh dưỡng", desc: "Xuất hiện lá thật, thân cứng cáp, bắt đầu bén rễ tốt" },
                      { index: 3, name: "Phát triển thân lá", desc: "Tán lá sum sê, thân vươn cao, phân cành đâm nhánh" },
                      { index: 4, name: "Ra hoa & Đậu quả non", desc: "Hoa nở rộ, thụ phấn và hình thành các chùm quả non" },
                      { index: 5, name: "Thu hoạch & Trưởng thành", desc: "Nông sản đạt độ chín sinh lý, sẵn sàng thu hái" },
                    ].map((stage) => {
                      const existingImg = Array.isArray(historyModalCycle.growthStageImages)
                        ? historyModalCycle.growthStageImages.find((img) => img.stageIndex === stage.index)
                        : null;

                      return (
                        <div
                          key={stage.index}
                          className="growth-stage-card"
                          style={{
                            border: existingImg ? "1px solid #10b981" : "1px dashed #cbd5e1",
                            borderRadius: "8px",
                            padding: "10px",
                            background: existingImg ? "#ffffff" : "#f8fafc",
                            display: "flex",
                            flexDirection: "column",
                            justifyContent: "space-between",
                          }}
                        >
                          <div>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "4px" }}>
                              <span style={{ fontSize: "11px", fontWeight: 700, color: "#0f766e", textTransform: "uppercase" }}>
                                Mức {stage.index}
                              </span>
                              {existingImg ? (
                                <span style={{ fontSize: "10px", background: "#dcfce7", color: "#15803d", padding: "1px 6px", borderRadius: "10px", fontWeight: 600 }}>
                                  ✓ Đã có ảnh
                                </span>
                              ) : (
                                <span style={{ fontSize: "10px", background: "#f1f5f9", color: "#64748b", padding: "1px 6px", borderRadius: "10px" }}>
                                  Chưa có ảnh
                                </span>
                              )}
                            </div>
                            <h4 style={{ margin: "2px 0 4px 0", fontSize: "13px", color: "#1e293b" }}>{stage.name}</h4>
                            <p style={{ margin: "0 0 8px 0", fontSize: "11px", color: "#64748b", lineHeight: "1.3" }}>{stage.desc}</p>
                          </div>

                          {existingImg?.imageUrl ? (
                            <div style={{ position: "relative", marginBottom: "8px" }}>
                              <img
                                src={existingImg.imageUrl}
                                alt={stage.name}
                                style={{ width: "100%", height: "110px", objectFit: "cover", borderRadius: "6px", border: "1px solid #e2e8f0" }}
                              />
                              <div style={{ fontSize: "10px", color: "#64748b", marginTop: "3px" }}>
                                🕒 {formatTimestamp(existingImg.uploadedAt)}
                              </div>
                            </div>
                          ) : (
                            <div
                              style={{
                                height: "80px",
                                background: "#f1f5f9",
                                borderRadius: "6px",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                color: "#94a3b8",
                                fontSize: "28px",
                                marginBottom: "8px",
                              }}
                            >
                              📷
                            </div>
                          )}

                          <label
                            style={{
                              display: "inline-block",
                              textAlign: "center",
                              background: existingImg ? "#f8fafc" : "#059669",
                              color: existingImg ? "#334155" : "#ffffff",
                              border: existingImg ? "1px solid #cbd5e1" : "none",
                              padding: "5px 10px",
                              borderRadius: "6px",
                              fontSize: "11.5px",
                              fontWeight: 600,
                              cursor: "pointer",
                              transition: "all 0.2s",
                            }}
                          >
                            {existingImg ? "🔄 Thay đổi ảnh" : "📤 Tải ảnh lên (<=5MB)"}
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              style={{ display: "none" }}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) {
                                  handleUploadStageImage(historyModalCycle._id, stage.index, stage.name, file);
                                }
                              }}
                            />
                          </label>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Tab 3: TC-CYC-025 — Nhật ký sinh trưởng thực tế */}
              {historyModalTab === "growthLog" && (
                <div style={{ maxHeight: "430px", overflowY: "auto", paddingRight: "4px" }}>
                  {/* Form ghi chép nhật ký nhanh */}
                  <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "8px", padding: "12px", marginBottom: "14px" }}>
                    <div style={{ fontWeight: 700, fontSize: "13px", color: "#0f172a", marginBottom: "8px", display: "flex", alignItems: "center", gap: "6px" }}>
                      <span>📝</span> Ghi nhận sinh trưởng mới tại luống
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: "10px", marginBottom: "8px" }}>
                      <div>
                        <label style={{ fontSize: "11px", fontWeight: 600, color: "#475569", display: "block", marginBottom: "4px" }}>
                          Giai đoạn sinh trưởng
                        </label>
                        <select
                          className="agri-select"
                          style={{ fontSize: "12px", padding: "6px 8px" }}
                          value={growthLogForm.stageName}
                          onChange={(e) => setGrowthLogForm((prev) => ({ ...prev, stageName: e.target.value }))}
                        >
                          <option value="Gieo hạt / Ươm mầm">Gieo hạt / Ươm mầm</option>
                          <option value="Cây con / Sinh dưỡng">Cây con / Sinh dưỡng</option>
                          <option value="Phát triển thân lá">Phát triển thân lá</option>
                          <option value="Ra hoa & Đậu quả non">Ra hoa & Đậu quả non</option>
                          <option value="Thu hoạch & Trưởng thành">Thu hoạch & Trưởng thành</option>
                        </select>
                      </div>
                      <div>
                        <label style={{ fontSize: "11px", fontWeight: 600, color: "#475569", display: "block", marginBottom: "4px" }}>
                          Mô tả tình trạng cây & hình thái lá <span style={{ color: "#dc2626" }}>*</span>
                        </label>
                        <input
                          type="text"
                          className="agri-input"
                          style={{ fontSize: "12px", padding: "6px 10px" }}
                          placeholder="VD: Cây phát triển đồng đều, chiều cao TB 25cm, lá xanh bóng..."
                          value={growthLogForm.condition}
                          onChange={(e) => setGrowthLogForm((prev) => ({ ...prev, condition: e.target.value }))}
                        />
                      </div>
                    </div>
                    <div style={{ display: "flex", justifyContent: "flex-end" }}>
                      <button
                        type="button"
                        className="agri-btn agri-btn-primary"
                        style={{ fontSize: "12px", padding: "6px 14px", background: "#059669", color: "#ffffff", borderRadius: "6px" }}
                        onClick={() => handleAddNewGrowthLog(historyModalCycle._id)}
                      >
                        ➕ Ghi nhận nhật ký
                      </button>
                    </div>
                  </div>

                  {/* Danh sách nhật ký sinh trưởng */}
                  {Array.isArray(historyModalCycle.growthLogs) && historyModalCycle.growthLogs.length > 0 ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                      {historyModalCycle.growthLogs.map((log, idx) => (
                        <div
                          key={log._id || idx}
                          style={{
                            background: "#ffffff",
                            border: "1px solid #e2e8f0",
                            borderRadius: "8px",
                            padding: "10px 12px",
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "flex-start",
                            gap: "10px",
                          }}
                        >
                          <div style={{ flex: 1 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px" }}>
                              <span style={{ fontWeight: 700, fontSize: "12.5px", color: "#0f766e" }}>
                                {log.stageName || "Giai đoạn sinh trưởng"}
                              </span>
                              {log.daysFromStart !== undefined && (
                                <span style={{ fontSize: "11px", background: "#e0f2fe", color: "#0369a1", padding: "1px 6px", borderRadius: "4px", fontWeight: 600 }}>
                                  Ngày thứ {log.daysFromStart}
                                </span>
                              )}
                              <span style={{ fontSize: "11px", color: "#94a3b8" }}>
                                🕒 {formatTimestamp(log.loggedAt)}
                              </span>
                            </div>
                            <div style={{ fontSize: "12.5px", color: "#334155" }}>
                              {log.condition}
                            </div>
                            {log.loggedByName && (
                              <div style={{ fontSize: "11px", color: "#64748b", marginTop: "4px" }}>
                                👤 Người ghi: <strong>{log.loggedByName}</strong>
                              </div>
                            )}
                          </div>
                          {log.imageUrl && (
                            <img
                              src={log.imageUrl}
                              alt="Ảnh nhật ký"
                              style={{ width: "65px", height: "65px", objectFit: "cover", borderRadius: "6px", border: "1px solid #cbd5e1" }}
                            />
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div style={{ textAlign: "center", padding: "30px 20px", color: "#94a3b8" }}>
                      <div style={{ fontSize: "28px", marginBottom: "6px" }}>📝</div>
                      <div>Chưa có bản ghi nhật ký sinh trưởng nào cho vụ trồng này.</div>
                    </div>
                  )}
                </div>
              )}

              {/* Tab 4: Status History Table */}
              {historyModalTab === "history" && (
                <div style={{ maxHeight: "420px", overflowY: "auto" }}>
                  <table className="custom-table" style={{ width: "100%", fontSize: "13px" }}>
                    <thead>
                      <tr style={{ background: "#f8fafc" }}>
                        <th style={{ width: "22%" }}>Trạng thái</th>
                        <th style={{ width: "26%" }}>Thời điểm (Giờ VN)</th>
                        <th style={{ width: "26%" }}>Người thực hiện</th>
                        <th style={{ width: "26%" }}>Ghi chú</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Array.isArray(historyModalCycle.statusHistory) &&
                      historyModalCycle.statusHistory.length > 0 ? (
                        historyModalCycle.statusHistory.map((h, idx) => (
                          <tr key={idx}>
                            <td>
                              <span className={`crop-status-pill ${h.status}`}>
                                {statusBadges[h.status]?.text || h.status}
                              </span>
                            </td>
                            <td style={{ whiteSpace: "nowrap", fontFamily: "monospace", color: "#1e293b", fontWeight: 600 }}>
                              {formatTimestamp(h.changedAt)}
                            </td>
                            <td>
                              <strong style={{ color: "#0f172a" }}>{h.changedByName || "Kỹ thuật viên"}</strong>
                              {h.changedByRole && (
                                <span style={{ color: "#64748b", fontSize: "11px", display: "block" }}>
                                  Vai trò: {h.changedByRole}
                                </span>
                              )}
                            </td>
                            <td style={{ color: "#475569" }}>{h.note || "—"}</td>
                          </tr>
                        ))
                      ) : (
                        <>
                          {/* Bảng mốc thời gian tổng hợp nếu chưa có statusHistory chi tiết */}
                          {historyModalCycle.createdAt && (
                            <tr>
                              <td><span className="crop-status-pill PLANNED">Dự kiến</span></td>
                              <td style={{ fontFamily: "monospace" }}>{formatTimestamp(historyModalCycle.createdAt)}</td>
                              <td><strong>Hệ thống</strong></td>
                              <td>Khởi tạo kế hoạch vụ trồng ban đầu</td>
                            </tr>
                          )}
                          {(historyModalCycle.actualStartDate || historyModalCycle.plannedStartDate) && (
                            <tr>
                              <td><span className="crop-status-pill ACTIVE">Đang trồng</span></td>
                              <td style={{ fontFamily: "monospace" }}>
                                {formatTimestamp(historyModalCycle.actualStartDate || historyModalCycle.plannedStartDate)}
                              </td>
                              <td><strong>Kỹ thuật viên</strong></td>
                              <td>Xuống giống & kích hoạt canh tác luống</td>
                            </tr>
                          )}
                          {historyModalCycle.harvestedAt && (
                            <tr>
                              <td><span className="crop-status-pill HARVESTING">Thu hoạch</span></td>
                              <td style={{ fontFamily: "monospace" }}>{formatTimestamp(historyModalCycle.harvestedAt)}</td>
                              <td><strong>Kỹ thuật viên</strong></td>
                              <td>Bắt đầu thu hái nông sản</td>
                            </tr>
                          )}
                          {(historyModalCycle.completedAt || (historyModalCycle.status === "COMPLETED" && (historyModalCycle.actualEndDate || historyModalCycle.updatedAt))) && (
                            <tr>
                              <td><span className="crop-status-pill COMPLETED">Hoàn thành</span></td>
                              <td style={{ fontFamily: "monospace" }}>
                                {formatTimestamp(historyModalCycle.completedAt || historyModalCycle.actualEndDate || historyModalCycle.updatedAt)}
                              </td>
                              <td><strong>Quản lý / KTV</strong></td>
                              <td>Hoàn thành vụ trồng và chuyển sang kho thành phẩm</td>
                            </tr>
                          )}
                        </>
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "18px", borderTop: "1px solid #f1f5f9", paddingTop: "14px" }}>
                {(historyModalCycle.status === "ACTIVE" || historyModalCycle.status === "PLANNED" || historyModalCycle.status === "HARVESTING") ? (
                  <button
                    type="button"
                    style={{
                      padding: "7px 14px",
                      background: "#fee2e2",
                      color: "#b91c1c",
                      border: "1px solid #fca5a5",
                      borderRadius: "8px",
                      fontWeight: 700,
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: "6px",
                      fontSize: "13px"
                    }}
                    onClick={() => {
                      const cycle = historyModalCycle;
                      setHistoryModalCycle(null);
                      triggerCancelCycle(cycle);
                    }}
                  >
                    🚫 Hủy vụ mùa (Bất khả kháng)
                  </button>
                ) : <div />}
                <button
                  type="button"
                  className="care-modal-btn-cancel"
                  onClick={() => setHistoryModalCycle(null)}
                >
                  Đóng
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ── TC-HARV-005 -> 027: MODAL QUẢN LÝ THU HOẠCH ĐA CHỨC NĂNG ── */}
      {harvestModal.isOpen && harvestModal.cycle && (() => {
        const c = harvestModal.cycle;
        const targetYield = Number(c.targetYield) || 0;
        const batches = Array.isArray(c.harvestBatches) ? c.harvestBatches : [];
        const validBatches = batches.filter((b) => b.status !== "CANCELLED");
        const accumulatedYield = validBatches.reduce((sum, b) => sum + (Number(b.netYield) || Number(b.totalYield) || 0), 0);
        const actualYieldVal = harvestModal.activeTab === "complete"
          ? (Number(harvestModal.actualYield) || accumulatedYield)
          : accumulatedYield;
        const diffYield = actualYieldVal - targetYield;
        const completionRate = targetYield > 0 ? ((actualYieldVal / targetYield) * 100).toFixed(1) : (actualYieldVal > 0 ? "100.0" : "0.0");

        // Waste calculation for current form
        const totalNum = Number(harvestModal.totalYield) || 0;
        const wasteNum = Number(harvestModal.wasteYield) || 0;
        const currentWasteRate = totalNum > 0 ? ((wasteNum / totalNum) * 100).toFixed(1) : "0.0";
        const currentNetYield = Math.max(0, totalNum - wasteNum);
        const sumGrades = (Number(harvestModal.gradeA) || 0) + (Number(harvestModal.gradeB) || 0) + (Number(harvestModal.gradeC) || 0);
        const isGradeMatch = Math.abs(sumGrades - currentNetYield) <= 0.05;

        // Auto-determined bed responsible staff (TC-HARV-009, TC-HARV-020)
        const selectedBedObj = (c.allocations || []).find((a) => String(a.bed?._id || a.bed) === String(harvestModal.bedId))?.bed || c.bed;
        const responsibleStaffName =
          selectedBedObj?.responsible_staff?.fullName ||
          selectedBedObj?.responsibleStaff?.fullName ||
          c.responsibleStaff?.fullName ||
          c.greenhouse?.responsible_staff?.fullName ||
          c.greenhouse?.responsibleStaff?.fullName ||
          "Chưa được phân công";

        return (
          <div className="crop-modal-overlay" onClick={() => setHarvestModal((prev) => ({ ...prev, isOpen: false }))}>
            <div className="crop-modal-card" onClick={(e) => e.stopPropagation()} style={{ maxWidth: "800px", width: "95%", maxHeight: "90vh", overflowY: "auto" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid #e2e8f0", paddingBottom: "12px", marginBottom: "16px" }}>
                <div>
                  <span style={{ fontSize: "11px", fontWeight: 800, color: "#059669", textTransform: "uppercase", letterSpacing: "1px" }}>
                    🌾 QUẢN LÝ THU HOẠCH & KHO NÔNG SẢN (VIETGAP)
                  </span>
                  <h3 style={{ margin: "4px 0 0 0", fontSize: "18px", color: "#0f172a" }}>
                    Vụ mùa: {c.name} ({c.cycleCode})
                  </h3>
                </div>
                <button type="button" className="btn-close-circle" onClick={() => setHarvestModal((prev) => ({ ...prev, isOpen: false }))}>✕</button>
              </div>

              {/* TAB NAVIGATION */}
              <div style={{ display: "flex", gap: "8px", borderBottom: "2px solid #e2e8f0", marginBottom: "18px" }}>
                <button
                  type="button"
                  style={{
                    padding: "8px 16px",
                    fontWeight: 700,
                    fontSize: "13px",
                    border: "none",
                    background: "none",
                    cursor: "pointer",
                    borderBottom: harvestModal.activeTab === "record" ? "3px solid #059669" : "3px solid transparent",
                    color: harvestModal.activeTab === "record" ? "#059669" : "#64748b",
                  }}
                  onClick={() => setHarvestModal((prev) => ({ ...prev, activeTab: "record", error: "" }))}
                >
                  🌾 Ghi nhận đợt mới
                </button>
                <button
                  type="button"
                  style={{
                    padding: "8px 16px",
                    fontWeight: 700,
                    fontSize: "13px",
                    border: "none",
                    background: "none",
                    cursor: "pointer",
                    borderBottom: harvestModal.activeTab === "batches" ? "3px solid #059669" : "3px solid transparent",
                    color: harvestModal.activeTab === "batches" ? "#059669" : "#64748b",
                  }}
                  onClick={() => setHarvestModal((prev) => ({ ...prev, activeTab: "batches", error: "" }))}
                >
                  📋 Danh sách đợt ({validBatches.length})
                </button>
                <button
                  type="button"
                  style={{
                    padding: "8px 16px",
                    fontWeight: 700,
                    fontSize: "13px",
                    border: "none",
                    background: "none",
                    cursor: "pointer",
                    borderBottom: harvestModal.activeTab === "complete" ? "3px solid #059669" : "3px solid transparent",
                    color: harvestModal.activeTab === "complete" ? "#059669" : "#64748b",
                  }}
                  onClick={() => setHarvestModal((prev) => ({ ...prev, activeTab: "complete", error: "" }))}
                >
                  ✅ Hoàn tất vụ mùa
                </button>
              </div>

              {harvestModal.error && (
                <div style={{ padding: "10px 14px", background: "#fef2f2", color: "#dc2626", border: "1px solid #fecaca", borderRadius: "6px", fontSize: "13px", marginBottom: "14px" }}>
                  ⚠️ {harvestModal.error}
                </div>
              )}

              {/* ──── TAB 1: GHI NHẬN ĐỢT THU HOẠCH ──── */}
              {harvestModal.activeTab === "record" && (
                <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                    {/* Ngày thu hoạch thực tế (TC-HARV-013) */}
                    <div className="agri-field">
                      <label className="agri-label">Ngày thu hoạch <span className="agri-required">*</span></label>
                      <input
                        type="date"
                        className="agri-input"
                        max={new Date().toISOString().slice(0, 10)}
                        value={harvestModal.harvestDate}
                        onChange={(e) => setHarvestModal((prev) => ({ ...prev, harvestDate: e.target.value, error: "" }))}
                        required
                      />
                      <small style={{ color: "#64748b" }}>Không thể chọn ngày trong tương lai (TC-HARV-013).</small>
                    </div>

                    {/* Chọn luống canh tác (TC-HARV-021) */}
                    <div className="agri-field">
                      <label className="agri-label">Luống canh tác thu hoạch <span className="agri-required">*</span></label>
                      <select
                        className="agri-select"
                        value={harvestModal.bedId}
                        onChange={(e) => setHarvestModal((prev) => ({ ...prev, bedId: e.target.value, error: "" }))}
                      >
                        {Array.isArray(c.allocations) && c.allocations.length > 0 ? (
                          c.allocations.map((a, idx) => (
                            <option key={a.bed?._id || a.bed || idx} value={a.bed?._id || a.bed}>
                              {a.bedName || a.bed?.name || `Luống ${idx + 1}`}
                            </option>
                          ))
                        ) : (
                          <option value={c.bed?._id || c.bed || ""}>
                            {c.bed?.name || "Luống mặc định của vụ"}
                          </option>
                        )}
                      </select>
                    </div>
                  </div>

                  {/* THÔNG TIN NHÂN SỰ & GIÁM SÁT (TC-HARV-009, TC-HARV-020) */}
                  <div style={{ background: "#f8fafc", padding: "12px", borderRadius: "8px", border: "1px solid #e2e8f0" }}>
                    <div style={{ fontWeight: 600, fontSize: "13px", color: "#334155", marginBottom: "8px" }}>
                      👥 Nhân sự thực hiện & Giám sát thu hoạch (VietGAP):
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "10px" }}>
                      <div className="agri-field">
                        <label className="agri-label">Phụ trách luống / nhà kính</label>
                        <div style={{ padding: "8px 10px", background: "#f1f5f9", borderRadius: "6px", fontSize: "13px", fontWeight: 600, color: "#1e293b" }}>
                          👤 {responsibleStaffName}
                        </div>
                        <small style={{ color: "#64748b" }}>Tự động lấy theo dữ liệu luống/nhà kính thực tế.</small>
                      </div>

                      <div className="agri-field">
                        <label className="agri-label">Giám sát thu hoạch</label>
                        <select
                          className="agri-select"
                          value={harvestModal.supervisorId}
                          onChange={(e) => setHarvestModal((prev) => ({ ...prev, supervisorId: e.target.value }))}
                        >
                          <option value="">-- Chọn cán bộ giám sát --</option>
                          {staffList.map((s) => (
                            <option key={s._id || s.id} value={s._id || s.id}>
                              {s.fullName || s.username} ({s.role || "Nhân viên"})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="agri-field">
                        <label className="agri-label">Tổ / Đội thu hoạch</label>
                        <input
                          type="text"
                          className="agri-input"
                          placeholder="VD: Tổ 1 - Thu hoạch sáng"
                          value={harvestModal.harvestTeam}
                          onChange={(e) => setHarvestModal((prev) => ({ ...prev, harvestTeam: e.target.value }))}
                        />
                      </div>
                    </div>
                  </div>

                  {/* KHỐI LƯỢNG & TỶ LỆ HAO HỤT (TC-HARV-005, TC-HARV-014) */}
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "12px" }}>
                    <div className="agri-field">
                      <label className="agri-label">Tổng sản lượng thô ({c.yieldUnit || "kg"}) <span className="agri-required">*</span></label>
                      <input
                        type="number"
                        min="0.1"
                        step="0.1"
                        className="agri-input"
                        placeholder="VD: 500"
                        value={harvestModal.totalYield}
                        onChange={(e) => setHarvestModal((prev) => ({ ...prev, totalYield: e.target.value, error: "" }))}
                        required
                        style={{ fontSize: "14px", fontWeight: 700 }}
                      />
                      <small style={{ color: "#64748b" }}>Bắt buộc &gt; 0 kg (TC-HARV-014).</small>
                    </div>

                    <div className="agri-field">
                      <label className="agri-label">Khối lượng hao hụt ({c.yieldUnit || "kg"})</label>
                      <input
                        type="number"
                        min="0"
                        step="0.1"
                        className="agri-input"
                        placeholder="0"
                        value={harvestModal.wasteYield}
                        onChange={(e) => setHarvestModal((prev) => ({ ...prev, wasteYield: e.target.value, error: "" }))}
                        style={{ fontSize: "14px", fontWeight: 700 }}
                      />
                      <small style={{ color: "#64748b" }}>Tỷ lệ hao hụt: <strong>{currentWasteRate}%</strong></small>
                    </div>

                    <div className="agri-field">
                      <label className="agri-label">Sản lượng tịnh thành phẩm</label>
                      <div style={{ padding: "8px 12px", background: "#ecfdf5", border: "1px solid #a7f3d0", borderRadius: "6px", fontSize: "15px", fontWeight: 800, color: "#065f46" }}>
                        {currentNetYield.toFixed(1)} {c.yieldUnit || "kg"}
                      </div>
                      <small style={{ color: "#64748b" }}>= Thô ({totalNum}) - Hao hụt ({wasteNum})</small>
                    </div>
                  </div>

                  {/* CẢNH BÁO HAO HỤT VƯỢT ĐỊNH MỨC 10% (TC-HARV-005) */}
                  {Number(currentWasteRate) > 10 && (
                    <div className="harvest-waste-alert">
                      ⚠️ Tỷ lệ hao hụt vượt định mức 10% ({currentWasteRate}%). Vui lòng kiểm tra và ghi nhận nguyên nhân.
                    </div>
                  )}

                  {/* PHÂN LOẠI PHẨM CẤP A/B/C (TC-HARV-006, TC-HARV-022, TC-HARV-027) */}
                  <div className="harvest-grade-container">
                    <label style={{ display: "flex", alignItems: "center", gap: "8px", cursor: "pointer", fontWeight: 700, fontSize: "13px", color: "#1e293b" }}>
                      <input
                        type="checkbox"
                        checked={harvestModal.isGraded}
                        onChange={(e) => setHarvestModal((prev) => ({ ...prev, isGraded: e.target.checked, error: "" }))}
                      />
                      <span>🏷️ Phân loại phẩm cấp chi tiết (Hạng A / B / C theo VietGAP)</span>
                    </label>

                    {harvestModal.isGraded && (
                      <div style={{ marginTop: "10px" }}>
                        <div className="harvest-grade-grid">
                          <div className="agri-field">
                            <label className="agri-label">Hạng A - Loại 1 (Xuất khẩu / Cao cấp) (kg)</label>
                            <input
                              type="number"
                              min="0"
                              step="0.1"
                              className="agri-input"
                              placeholder="0"
                              value={harvestModal.gradeA}
                              onChange={(e) => setHarvestModal((prev) => ({ ...prev, gradeA: e.target.value, error: "" }))}
                            />
                          </div>

                          <div className="agri-field">
                            <label className="agri-label">Hạng B - Loại 2 (Siêu thị) (kg)</label>
                            <input
                              type="number"
                              min="0"
                              step="0.1"
                              className="agri-input"
                              placeholder="0"
                              value={harvestModal.gradeB}
                              onChange={(e) => setHarvestModal((prev) => ({ ...prev, gradeB: e.target.value, error: "" }))}
                            />
                          </div>

                          <div className="agri-field">
                            <label className="agri-label">Hạng C - Loại 3 (Chợ / Chế biến) (kg)</label>
                            <input
                              type="number"
                              min="0"
                              step="0.1"
                              className="agri-input"
                              placeholder="0"
                              value={harvestModal.gradeC}
                              onChange={(e) => setHarvestModal((prev) => ({ ...prev, gradeC: e.target.value, error: "" }))}
                            />
                          </div>
                        </div>

                        <div style={{ marginTop: "8px", fontSize: "12px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <span style={{ color: isGradeMatch ? "#16a34a" : "#dc2626", fontWeight: 600 }}>
                            {isGradeMatch
                              ? `✓ Khối lượng phân loại (${sumGrades} kg) khớp chính xác với sản lượng tịnh (${currentNetYield.toFixed(1)} kg)`
                              : `⚠️ Tổng A+B+C (${sumGrades} kg) chưa khớp với sản lượng tịnh (${currentNetYield.toFixed(1)} kg). Chênh lệch: ${(sumGrades - currentNetYield).toFixed(1)} kg`}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* THÙNG / KHAY VÀ TRỌNG LƯỢNG BÌ (TC-HARV-017) */}
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                    <div className="agri-field">
                      <label className="agri-label">Số lượng sọt / thùng chứa</label>
                      <input
                        type="number"
                        min="0"
                        className="agri-input"
                        placeholder="VD: 25"
                        value={harvestModal.containersCount}
                        onChange={(e) => setHarvestModal((prev) => ({ ...prev, containersCount: e.target.value }))}
                      />
                    </div>
                    <div className="agri-field">
                      <label className="agri-label">Trọng lượng bì khay/sọt (kg)</label>
                      <input
                        type="number"
                        min="0"
                        step="0.1"
                        className="agri-input"
                        placeholder="VD: 12.5"
                        value={harvestModal.tareWeight}
                        onChange={(e) => setHarvestModal((prev) => ({ ...prev, tareWeight: e.target.value }))}
                      />
                    </div>
                  </div>

                  {/* ẢNH MINH CHỨNG THU HOẠCH (TC-HARV-008, TC-HARV-026) */}
                  <div className="agri-field">
                    <label className="agri-label">Ảnh minh chứng lô thu hoạch (Hỗ trợ JPG/PNG tối đa 5MB)</label>
                    <input
                      type="file"
                      accept="image/*"
                      className="agri-input"
                      onChange={handleHarvestProofImageChange}
                    />
                    {harvestModal.proofImagePreview && (
                      <div style={{ marginTop: "8px", display: "flex", alignItems: "center", gap: "12px" }}>
                        <img
                          src={harvestModal.proofImagePreview}
                          alt="Minh chứng"
                          style={{ width: "70px", height: "70px", objectFit: "cover", borderRadius: "6px", border: "1px solid #cbd5e1", cursor: "pointer" }}
                          onClick={() => setPreviewHarvestImage(harvestModal.proofImagePreview)}
                          title="Nhấp để phóng to"
                        />
                        <span style={{ fontSize: "12px", color: "#16a34a", fontWeight: 600 }}>
                          ✓ Đã tải ảnh minh chứng đợt thu hoạch (Nhấp ảnh để xem phóng to)
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Ghi chú */}
                  <div className="agri-field">
                    <label className="agri-label">Ghi chú đợt thu hoạch</label>
                    <textarea
                      className="agri-textarea"
                      rows="2"
                      placeholder="Ghi chú về thời tiết, điều kiện thu hái, tình trạng phẩm chất..."
                      value={harvestModal.notes}
                      onChange={(e) => setHarvestModal((prev) => ({ ...prev, notes: e.target.value }))}
                    />
                  </div>

                  <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "14px", borderTop: "1px solid #e2e8f0", paddingTop: "14px" }}>
                    <button
                      type="button"
                      className="care-modal-btn-cancel"
                      onClick={() => setHarvestModal((prev) => ({ ...prev, isOpen: false }))}
                      disabled={harvestModal.submitting}
                    >
                      Hủy bỏ
                    </button>
                    <button
                      type="button"
                      className="agri-btn agri-btn-primary"
                      onClick={handleCreateHarvestBatch}
                      disabled={harvestModal.submitting}
                      style={{ background: "#059669", color: "#ffffff", fontWeight: 700, padding: "8px 20px", borderRadius: "6px" }}
                    >
                      {harvestModal.submitting ? "⏳ Đang ghi nhận..." : "💾 Lưu đợt thu hoạch"}
                    </button>
                  </div>
                </div>
              )}

              {/* ──── TAB 2: DANH SÁCH CÁC ĐỢT THU HOẠCH (TC-HARV-015, TC-HARV-016, TC-HARV-017, TC-HARV-018) ──── */}
              {harvestModal.activeTab === "batches" && (
                <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                  {/* KPI TIẾN ĐỘ THU HOẠCH TÍCH LŨY (TC-HARV-015) */}
                  <div style={{ background: "#ecfdf5", border: "1px solid #a7f3d0", padding: "12px", borderRadius: "8px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "13px", marginBottom: "6px" }}>
                      <span style={{ fontWeight: 700, color: "#065f46" }}>
                        🌾 Tổng sản lượng tích lũy các đợt hợp lệ: <strong>{accumulatedYield.toLocaleString()} / {targetYield.toLocaleString()} {c.yieldUnit || "kg"}</strong>
                      </span>
                      <span style={{ fontWeight: 800, color: diffYield >= 0 ? "#16a34a" : "#f59e0b" }}>
                        {completionRate}% {diffYield > 0 ? `(Vượt +${diffYield.toLocaleString()} ${c.yieldUnit || "kg"})` : ""}
                      </span>
                    </div>
                    <div style={{ height: "10px", background: "#cbd5e1", borderRadius: "5px", overflow: "hidden" }}>
                      <div
                        style={{
                          height: "100%",
                          width: `${Math.min(100, Math.max(0, Number(completionRate)))}%`,
                          background: diffYield >= 0 ? "#10b981" : "#059669",
                          borderRadius: "5px",
                        }}
                      />
                    </div>
                  </div>

                  {batches.length === 0 ? (
                    <div style={{ textAlign: "center", padding: "30px 20px", color: "#64748b" }}>
                      <p style={{ fontSize: "14px", margin: 0 }}>Chưa có đợt thu hoạch nào được ghi nhận cho vụ mùa này.</p>
                      <button
                        type="button"
                        className="agri-btn agri-btn-primary"
                        style={{ marginTop: "10px", background: "#059669", color: "#ffffff" }}
                        onClick={() => setHarvestModal((prev) => ({ ...prev, activeTab: "record" }))}
                      >
                        🌾 Ghi nhận đợt thu hoạch đầu tiên
                      </button>
                    </div>
                  ) : (
                    <div style={{ overflowX: "auto" }}>
                      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12.5px" }}>
                        <thead>
                          <tr style={{ background: "#f8fafc", borderBottom: "2px solid #e2e8f0", color: "#475569", textAlign: "left" }}>
                            <th style={{ padding: "8px 10px" }}>Mã đợt</th>
                            <th style={{ padding: "8px 10px" }}>Ngày</th>
                            <th style={{ padding: "8px 10px" }}>Vị trí</th>
                            <th style={{ padding: "8px 10px", textAlign: "right" }}>Tổng (kg)</th>
                            <th style={{ padding: "8px 10px", textAlign: "right" }}>Hao hụt</th>
                            <th style={{ padding: "8px 10px", textAlign: "right" }}>Tịnh (kg)</th>
                            <th style={{ padding: "8px 10px" }}>Phẩm cấp</th>
                            <th style={{ padding: "8px 10px" }}>Nhân sự</th>
                            <th style={{ padding: "8px 10px", textAlign: "center" }}>Ảnh</th>
                            <th style={{ padding: "8px 10px", textAlign: "center" }}>Trạng thái</th>
                            <th style={{ padding: "8px 10px", textAlign: "center" }}>Thao tác</th>
                          </tr>
                        </thead>
                        <tbody>
                          {batches.map((b) => {
                            const isCancelled = b.status === "CANCELLED";
                            const wRate = Number(b.wasteRate) || 0;
                            return (
                              <tr
                                key={b.batchId}
                                style={{
                                  borderBottom: "1px solid #e2e8f0",
                                  opacity: isCancelled ? 0.6 : 1,
                                  background: isCancelled ? "#fff1f2" : "#ffffff",
                                }}
                              >
                                <td style={{ padding: "8px 10px", fontWeight: 700, fontFamily: "monospace" }}>
                                  {b.batchCode || b.batchId}
                                </td>
                                <td style={{ padding: "8px 10px" }}>{b.harvestDate}</td>
                                <td style={{ padding: "8px 10px" }}>{b.bedName || "Luống chung"}</td>
                                <td style={{ padding: "8px 10px", textAlign: "right", fontWeight: 600 }}>{b.totalYield}</td>
                                <td style={{ padding: "8px 10px", textAlign: "right" }}>
                                  {b.wasteYield} kg
                                  {wRate > 10 ? (
                                    <span className="harvest-badge-waste-warn" style={{ marginLeft: "4px" }} title="Vượt định mức 10%">
                                      {wRate}% ⚠️
                                    </span>
                                  ) : (
                                    <span style={{ fontSize: "11px", color: "#64748b", marginLeft: "4px" }}>({wRate}%)</span>
                                  )}
                                </td>
                                <td style={{ padding: "8px 10px", textAlign: "right", fontWeight: 800, color: isCancelled ? "#94a3b8" : "#059669" }}>
                                  {b.netYield}
                                </td>
                                <td style={{ padding: "8px 10px", fontSize: "11px" }}>
                                  {b.isGraded ? `A:${b.gradeA || 0} | B:${b.gradeB || 0} | C:${b.gradeC || 0}` : "Không phân loại"}
                                </td>
                                <td style={{ padding: "8px 10px", fontSize: "11px" }}>
                                  <div>👤 {b.responsibleStaffName || "Chưa phân công"}</div>
                                  {b.supervisorName && <div style={{ color: "#64748b" }}>GS: {b.supervisorName}</div>}
                                </td>
                                <td style={{ padding: "8px 10px", textAlign: "center" }}>
                                  {b.proofImages && b.proofImages.length > 0 ? (
                                    <img
                                      src={b.proofImages[0]}
                                      alt="Ảnh"
                                      style={{ width: "32px", height: "32px", objectFit: "cover", borderRadius: "4px", cursor: "pointer", border: "1px solid #cbd5e1" }}
                                      onClick={() => setPreviewHarvestImage(b.proofImages[0])}
                                      title="Nhấp để xem ảnh"
                                    />
                                  ) : (
                                    <span style={{ color: "#94a3b8" }}>—</span>
                                  )}
                                </td>
                                <td style={{ padding: "8px 10px", textAlign: "center" }}>
                                  {isCancelled ? (
                                    <span style={{ fontSize: "11px", background: "#fee2e2", color: "#dc2626", padding: "2px 6px", borderRadius: "4px", fontWeight: 700 }} title={`Lý do: ${b.cancellationReason}`}>
                                      ĐÃ HỦY
                                    </span>
                                  ) : (
                                    <span style={{ fontSize: "11px", background: "#dcfce7", color: "#15803d", padding: "2px 6px", borderRadius: "4px", fontWeight: 700 }}>
                                      HỢP LỆ
                                    </span>
                                  )}
                                </td>
                                <td style={{ padding: "8px 10px", textAlign: "center" }}>
                                  <div style={{ display: "flex", gap: "4px", justifyContent: "center" }}>
                                    {/* Nút In biên bản bàn giao (TC-HARV-017) */}
                                    <button
                                      type="button"
                                      className="btn-crop-action"
                                      style={{ padding: "3px 6px", fontSize: "11px" }}
                                      onClick={() => handleOpenHandover(c, b)}
                                      title="In biên bản bàn giao nông sản VietGAP"
                                    >
                                      🖨️
                                    </button>

                                    {/* Nút Tạo lô đóng gói sang kho / sản phẩm (TC-HARV-018) */}
                                    {!isCancelled && (
                                      <button
                                        type="button"
                                        className="btn-crop-action"
                                        style={{ padding: "3px 6px", fontSize: "11px", background: "#eff6ff", color: "#1d4ed8", borderColor: "#bfdbfe" }}
                                        onClick={() => {
                                          setHarvestModal((prev) => ({ ...prev, isOpen: false }));
                                          navigate(`/products?cropCycle=${c._id}&harvestBatchId=${b.batchId}`);
                                        }}
                                        title="Chuyển sang module Sản phẩm / Đóng gói lô kho"
                                      >
                                        📦
                                      </button>
                                    )}

                                    {/* Nút Hủy đợt thu hoạch (TC-HARV-016, TC-HARV-023) */}
                                    {!isCancelled && (
                                      <button
                                        type="button"
                                        className="btn-crop-action"
                                        style={{ padding: "3px 6px", fontSize: "11px", background: "#fff1f2", color: "#dc2626", borderColor: "#fecaca" }}
                                        onClick={() => setCancelBatchModal({ isOpen: true, cycle: c, batch: b, reason: "", submitting: false, error: "" })}
                                        title="Hủy đợt thu hoạch nhập sai và hoàn nguyên sản lượng"
                                      >
                                        🚫
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}

                  <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "14px", borderTop: "1px solid #e2e8f0", paddingTop: "14px" }}>
                    <button
                      type="button"
                      className="care-modal-btn-cancel"
                      onClick={() => setHarvestModal((prev) => ({ ...prev, isOpen: false }))}
                    >
                      Đóng
                    </button>
                  </div>
                </div>
              )}

              {/* ──── TAB 3: HOÀN TẤT VỤ MÙA & ĐÁNH GIÁ NĂNG SUẤT (TC-CYC-009, TC-HARV-015) ──── */}
              {harvestModal.activeTab === "complete" && (
                <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                  <div className="agri-field">
                    <label className="agri-label">Ngày kết thúc thu hoạch <span className="agri-required">*</span></label>
                    <input
                      type="date"
                      className="agri-input"
                      value={harvestModal.harvestDate}
                      onChange={(e) => setHarvestModal((prev) => ({ ...prev, harvestDate: e.target.value }))}
                      required
                    />
                  </div>

                  <div className="agri-field">
                    <label className="agri-label">
                      Tổng sản lượng thực tế toàn vụ ({c.yieldUnit || "kg"}) <span className="agri-required">*</span>
                    </label>
                    <input
                      type="number"
                      min="0.1"
                      step="0.1"
                      className="agri-input"
                      placeholder="VD: 125.5"
                      value={harvestModal.actualYield}
                      onChange={(e) => setHarvestModal((prev) => ({ ...prev, actualYield: e.target.value, error: "" }))}
                      required
                      style={{ fontSize: "15px", fontWeight: 700, color: "#065f46" }}
                    />
                    <small style={{ color: "#64748b" }}>Tự động điền theo tổng sản lượng các đợt thu hoạch hợp lệ ({accumulatedYield} kg).</small>
                  </div>

                  {/* KPI So sánh năng suất */}
                  <div style={{ background: "#ecfdf5", border: "1px solid #a7f3d0", padding: "12px", borderRadius: "8px" }}>
                    <div style={{ fontWeight: 700, fontSize: "13px", color: "#065f46", marginBottom: "8px" }}>
                      📊 Đánh giá chỉ tiêu năng suất vụ mùa:
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "8px", textAlign: "center" }}>
                      <div style={{ background: "#ffffff", padding: "8px", borderRadius: "6px" }}>
                        <div style={{ fontSize: "11px", color: "#64748b" }}>Mục tiêu ban đầu</div>
                        <div style={{ fontSize: "15px", fontWeight: 700, color: "#334155" }}>
                          {targetYield} {c.yieldUnit || "kg"}
                        </div>
                      </div>
                      <div style={{ background: "#ffffff", padding: "8px", borderRadius: "6px" }}>
                        <div style={{ fontSize: "11px", color: "#64748b" }}>Chênh lệch (+/-)</div>
                        <div style={{ fontSize: "15px", fontWeight: 700, color: diffYield >= 0 ? "#16a34a" : "#dc2626" }}>
                          {diffYield >= 0 ? `+${diffYield.toFixed(1)}` : diffYield.toFixed(1)} {c.yieldUnit || "kg"}
                        </div>
                      </div>
                      <div style={{ background: "#ffffff", padding: "8px", borderRadius: "6px" }}>
                        <div style={{ fontSize: "11px", color: "#64748b" }}>Tỷ lệ đạt kế hoạch</div>
                        <div style={{ fontSize: "15px", fontWeight: 800, color: Number(completionRate) >= 100 ? "#16a34a" : "#f59e0b" }}>
                          {completionRate}%
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="agri-field">
                    <label className="agri-label">Đánh giá chất lượng vụ mùa</label>
                    <select
                      className="agri-select"
                      value={harvestModal.harvestRating}
                      onChange={(e) => setHarvestModal((prev) => ({ ...prev, harvestRating: e.target.value }))}
                    >
                      <option value="Xuất sắc">⭐⭐⭐⭐⭐ Xuất sắc (Vượt chỉ tiêu chất lượng & sản lượng)</option>
                      <option value="Tốt">⭐⭐⭐⭐ Tốt (Đạt tiêu chuẩn VietGAP loại 1)</option>
                      <option value="Đạt yêu cầu">⭐⭐⭐ Đạt yêu cầu (Tiêu thụ bình thường)</option>
                      <option value="Kém">⭐ Kém (Hao hụt nhiều hoặc chất lượng giảm)</option>
                    </select>
                  </div>

                  <div className="agri-field">
                    <label className="agri-label">Ghi chú tổng kết thu hoạch</label>
                    <textarea
                      className="agri-textarea"
                      rows="3"
                      placeholder="Ghi nhận phẩm chất nông sản, tình trạng sau thu hoạch, chuẩn bị đất cho vụ kế..."
                      value={harvestModal.notes}
                      onChange={(e) => setHarvestModal((prev) => ({ ...prev, notes: e.target.value }))}
                    />
                  </div>

                  <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "18px", borderTop: "1px solid #e2e8f0", paddingTop: "14px" }}>
                    <button
                      type="button"
                      className="care-modal-btn-cancel"
                      onClick={() => setHarvestModal((prev) => ({ ...prev, isOpen: false }))}
                      disabled={harvestModal.submitting}
                    >
                      Hủy bỏ
                    </button>
                    <button
                      type="button"
                      className="agri-btn agri-btn-primary"
                      onClick={handleConfirmHarvest}
                      disabled={harvestModal.submitting}
                      style={{ background: "#059669", color: "#ffffff", fontWeight: 700, padding: "8px 18px", borderRadius: "6px" }}
                    >
                      {harvestModal.submitting ? "⏳ Đang ghi nhận..." : "🌾 Hoàn thành vụ thu hoạch"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* ── TC-HARV-016, TC-HARV-023: MODAL HỦY ĐỢT THU HOẠCH & HOÀN NGUYÊN SẢN LƯỢNG ── */}
      {cancelBatchModal.isOpen && cancelBatchModal.batch && (
        <div className="crop-modal-overlay" onClick={() => setCancelBatchModal({ isOpen: false, cycle: null, batch: null, reason: "", submitting: false, error: "" })}>
          <div className="crop-modal-card" onClick={(e) => e.stopPropagation()} style={{ maxWidth: "480px", width: "95%" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid #e2e8f0", paddingBottom: "10px", marginBottom: "14px" }}>
              <h3 style={{ margin: 0, fontSize: "16px", color: "#dc2626" }}>
                🚫 Xác nhận hủy đợt thu hoạch
              </h3>
              <button
                type="button"
                className="btn-close-circle"
                onClick={() => setCancelBatchModal({ isOpen: false, cycle: null, batch: null, reason: "", submitting: false, error: "" })}
              >
                ✕
              </button>
            </div>

            {cancelBatchModal.error && (
              <div style={{ padding: "8px 12px", background: "#fef2f2", color: "#dc2626", border: "1px solid #fecaca", borderRadius: "6px", fontSize: "13px", marginBottom: "12px" }}>
                ⚠️ {cancelBatchModal.error}
              </div>
            )}

            <div style={{ fontSize: "13px", color: "#334155", marginBottom: "14px", lineHeight: "1.5" }}>
              Bạn đang chuẩn bị hủy đợt thu hoạch <strong style={{ fontFamily: "monospace" }}>{cancelBatchModal.batch.batchCode || cancelBatchModal.batch.batchId}</strong> (Ngày: {cancelBatchModal.batch.harvestDate}, Khối lượng tịnh: <strong>{cancelBatchModal.batch.netYield} kg</strong>).
              <div style={{ marginTop: "6px", color: "#dc2626" }}>
                ⚠️ <em>Sản lượng đợt này sẽ tự động bị khấu trừ khỏi tổng sản lượng tích lũy của vụ mùa. Nếu đợt đã đóng gói thành sản phẩm kho, hệ thống sẽ chặn hủy.</em>
              </div>
            </div>

            <div className="agri-field">
              <label className="agri-label">Lý do hủy đợt thu hoạch <span className="agri-required">*</span></label>
              <textarea
                className="agri-textarea"
                rows="3"
                placeholder="Nhập lý do hủy đợt thu hoạch (bắt buộc theo quy trình VietGAP, vd: Nhập sai số liệu cân nặng)..."
                value={cancelBatchModal.reason}
                onChange={(e) => setCancelBatchModal((prev) => ({ ...prev, reason: e.target.value, error: "" }))}
                required
              />
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "16px", borderTop: "1px solid #e2e8f0", paddingTop: "12px" }}>
              <button
                type="button"
                className="care-modal-btn-cancel"
                onClick={() => setCancelBatchModal({ isOpen: false, cycle: null, batch: null, reason: "", submitting: false, error: "" })}
                disabled={cancelBatchModal.submitting}
              >
                Đóng
              </button>
              <button
                type="button"
                className="agri-btn"
                style={{ background: "#dc2626", color: "#ffffff", fontWeight: 700 }}
                onClick={handleCancelHarvestBatch}
                disabled={cancelBatchModal.submitting}
              >
                {cancelBatchModal.submitting ? "⏳ Đang xử lý..." : "🚫 Xác nhận hủy đợt"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── TC-HARV-017: MODAL IN BIÊN BẢN BÀN GIAO NÔNG SẢN VIETGAP ── */}
      {handoverModal.isOpen && handoverModal.data && (() => {
        const d = handoverModal.data;
        return (
          <div className="crop-modal-overlay" onClick={() => setHandoverModal({ isOpen: false, data: null })}>
            <div className="crop-modal-card" onClick={(e) => e.stopPropagation()} style={{ maxWidth: "700px", width: "95%", maxHeight: "90vh", overflowY: "auto" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid #e2e8f0", paddingBottom: "10px", marginBottom: "16px" }}>
                <span style={{ fontSize: "14px", fontWeight: 700, color: "#065f46" }}>
                  🖨️ BIÊN BẢN BÀN GIAO NÔNG SẢN THU HOẠCH
                </span>
                <button type="button" className="btn-close-circle" onClick={() => setHandoverModal({ isOpen: false, data: null })}>✕</button>
              </div>

              {/* KHUNG BIÊN BẢN BÀN GIAO CHUẨN VIETGAP ĐỂ IN */}
              <div className="handover-receipt-paper" style={{ padding: "20px", background: "#ffffff", border: "2px solid #cbd5e1", borderRadius: "8px", fontFamily: "sans-serif" }}>
                <div style={{ textAlign: "center", borderBottom: "2px solid #0f172a", paddingBottom: "12px", marginBottom: "16px" }}>
                  <div style={{ fontSize: "14px", fontWeight: 800, textTransform: "uppercase", color: "#065f46" }}>
                    {d.farmName || "HỆ THỐNG NÔNG TRẠI THÔNG MINH GHGREENHOUSE"}
                  </div>
                  <div style={{ fontSize: "11px", color: "#64748b", marginTop: "2px" }}>
                    Địa chỉ: Khu Nông Nghiệp Công Nghệ Cao — Tiêu chuẩn VietGAP
                  </div>
                  <h2 style={{ margin: "12px 0 4px 0", fontSize: "18px", textTransform: "uppercase", color: "#0f172a" }}>
                    BIÊN BẢN BÀN GIAO NÔNG SẢN THU HOẠCH
                  </h2>
                  <div style={{ fontSize: "12px", color: "#475569" }}>
                    Mã đợt: <strong style={{ fontFamily: "monospace" }}>{d.batchCode}</strong> | Ngày thu hoạch: <strong>{d.harvestDate}</strong>
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", fontSize: "13px", marginBottom: "14px" }}>
                  <div><strong>Vụ mùa:</strong> {d.cropCycleName} ({d.cropCycleCode})</div>
                  <div><strong>Cây trồng:</strong> {d.cropName}</div>
                  <div><strong>Nhà kính:</strong> {d.greenhouseName}</div>
                  <div><strong>Luống canh tác:</strong> {d.bedName}</div>
                </div>

                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px", marginBottom: "16px" }}>
                  <thead>
                    <tr style={{ background: "#f1f5f9", border: "1px solid #cbd5e1" }}>
                      <th style={{ padding: "6px 8px", border: "1px solid #cbd5e1", textAlign: "left" }}>Chỉ tiêu</th>
                      <th style={{ padding: "6px 8px", border: "1px solid #cbd5e1", textAlign: "right" }}>Số lượng / Khối lượng</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td style={{ padding: "6px 8px", border: "1px solid #cbd5e1" }}>Tổng sản lượng thô</td>
                      <td style={{ padding: "6px 8px", border: "1px solid #cbd5e1", textAlign: "right", fontWeight: 600 }}>{d.totalYield} kg</td>
                    </tr>
                    <tr>
                      <td style={{ padding: "6px 8px", border: "1px solid #cbd5e1" }}>Khối lượng hao hụt ({d.wasteRate}%)</td>
                      <td style={{ padding: "6px 8px", border: "1px solid #cbd5e1", textAlign: "right", color: "#dc2626" }}>- {d.wasteYield} kg</td>
                    </tr>
                    <tr style={{ background: "#ecfdf5" }}>
                      <td style={{ padding: "6px 8px", border: "1px solid #cbd5e1", fontWeight: 700 }}>Khối lượng tịnh thực tế</td>
                      <td style={{ padding: "6px 8px", border: "1px solid #cbd5e1", textAlign: "right", fontWeight: 800, color: "#065f46" }}>{d.netYield} kg</td>
                    </tr>
                    {d.isGraded && (
                      <>
                        <tr>
                          <td style={{ padding: "4px 8px", border: "1px solid #cbd5e1", paddingLeft: "20px" }}>• Hạng A (Loại 1 - Cao cấp)</td>
                          <td style={{ padding: "4px 8px", border: "1px solid #cbd5e1", textAlign: "right" }}>{d.gradeA || 0} kg</td>
                        </tr>
                        <tr>
                          <td style={{ padding: "4px 8px", border: "1px solid #cbd5e1", paddingLeft: "20px" }}>• Hạng B (Loại 2 - Siêu thị)</td>
                          <td style={{ padding: "4px 8px", border: "1px solid #cbd5e1", textAlign: "right" }}>{d.gradeB || 0} kg</td>
                        </tr>
                        <tr>
                          <td style={{ padding: "4px 8px", border: "1px solid #cbd5e1", paddingLeft: "20px" }}>• Hạng C (Loại 3 - Chợ đầu mối)</td>
                          <td style={{ padding: "4px 8px", border: "1px solid #cbd5e1", textAlign: "right" }}>{d.gradeC || 0} kg</td>
                        </tr>
                      </>
                    )}
                    <tr>
                      <td style={{ padding: "6px 8px", border: "1px solid #cbd5e1" }}>Quy cách đóng gói thùng / khay</td>
                      <td style={{ padding: "6px 8px", border: "1px solid #cbd5e1", textAlign: "right" }}>
                        {d.containersCount || 0} thùng (Bì: {d.tareWeight || 0} kg)
                      </td>
                    </tr>
                  </tbody>
                </table>

                {/* KHUNG CHỮ KÝ 2 BÊN */}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "20px", textAlign: "center", marginTop: "24px", paddingTop: "12px", borderTop: "1px dashed #cbd5e1" }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: "13px", textTransform: "uppercase" }}>ĐẠI DIỆN BÊN GIAO</div>
                    <div style={{ fontSize: "11px", color: "#64748b" }}>(Tổ thu hoạch & Giám sát)</div>
                    <div style={{ height: "60px" }}></div>
                    <div style={{ fontWeight: 600, fontSize: "13px" }}>{d.supervisorName || d.responsibleStaffName || ".............................."}</div>
                  </div>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: "13px", textTransform: "uppercase" }}>ĐẠI DIỆN BÊN NHẬN</div>
                    <div style={{ fontSize: "11px", color: "#64748b" }}>(Thủ kho / Bộ phận đóng gói)</div>
                    <div style={{ height: "60px" }}></div>
                    <div style={{ fontWeight: 600, fontSize: "13px" }}>..............................</div>
                  </div>
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "16px" }}>
                <button
                  type="button"
                  className="care-modal-btn-cancel"
                  onClick={() => setHandoverModal({ isOpen: false, data: null })}
                >
                  Đóng
                </button>
                <button
                  type="button"
                  className="agri-btn agri-btn-primary"
                  onClick={() => window.print()}
                  style={{ background: "#059669", color: "#ffffff", fontWeight: 700 }}
                >
                  🖨️ In biên bản ngay
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ── TC-HARV-008: MODAL PHÓNG TO ẢNH MINH CHỨNG THU HOẠCH ── */}
      {previewHarvestImage && (
        <div className="crop-modal-overlay" onClick={() => setPreviewHarvestImage(null)}>
          <div style={{ position: "relative", maxWidth: "90vw", maxHeight: "90vh" }} onClick={(e) => e.stopPropagation()}>
            <img
              src={previewHarvestImage}
              alt="Ảnh minh chứng thu hoạch"
              style={{ maxWidth: "100%", maxHeight: "85vh", borderRadius: "8px", boxShadow: "0 10px 25px rgba(0,0,0,0.5)" }}
            />
            <button
              type="button"
              className="btn-close-circle"
              style={{ position: "absolute", top: "10px", right: "10px", background: "#ffffff", border: "1px solid #cbd5e1" }}
              onClick={() => setPreviewHarvestImage(null)}
            >
              ✕
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
