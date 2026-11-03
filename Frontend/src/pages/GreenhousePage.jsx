import { useEffect, useState, useMemo } from "react";
import { Link } from "react-router-dom";
import api from "../api/client";
import useRealtime from "../hooks/useRealtime";
import usePermission from "../hooks/usePermission";
import LoadingButton from "../components/common/LoadingButton";
import LocationPickerMap from "../components/common/LocationPickerMap";
import "./GreenhousePage.css";

const removeVietnameseTones = (str) => {
  if (!str) return "";
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
};

const emptyForm = {
  name: "",
  address: "Thôn Đa Quý, Xã Xuân Thọ, TP. Đà Lạt, Lâm Đồng",
  latitude: 11.9404,
  longitude: 108.4583,
  phone: "0988 123 456",
  description: "",
  area: "",
  size: "",
  length: "",
  width: "",
  harvestTime: "",
  soilType: "Loamy",
  substrateType: "Đất thịt màu mỡ (Loamy)",
  greenhouseId: "",
  cageId: "",
  cropId: "",
  status: "ACTIVE",
  maintenanceReason: "",
  supervisor: "",
  growthStatus: "none",
  pestStatus: "none",
};

const SOIL_TYPE_MAP = {
  Loamy: { label: "Đất thịt màu mỡ (Loamy)", icon: "🪴", bg: "#f0fdf4", color: "#166534", border: "#bbf7d0" },
  Sandy: { label: "Đất cát pha (Sandy)", icon: "🏖️", bg: "#fefce8", color: "#854d0e", border: "#fef08a" },
  Clay: { label: "Đất sét giữ nước (Clay)", icon: "🧱", bg: "#fff7ed", color: "#9a3412", border: "#fed7aa" },
  Silty: { label: "Đất phù sa / bùn (Silty)", icon: "🌊", bg: "#f0fdfa", color: "#115e59", border: "#99f6e4" },
  Peaty: { label: "Đất than bùn hữu cơ (Peaty)", icon: "🍂", bg: "#fdf4ff", color: "#86198f", border: "#f5d0fe" },
  Saline: { label: "Đất nhiễm mặn (Saline)", icon: "🧂", bg: "#f8fafc", color: "#475569", border: "#cbd5e1" },
};

const BED_STATUS_MAP = {
  planted: { label: "Đang trồng", icon: "🟢", color: "#15803d", bg: "#dcfce7", border: "#bbf7d0" },
  empty: { label: "Luống trống", icon: "⚪", color: "#475569", bg: "#f1f5f9", border: "#e2e8f0" },
  harvested: { label: "Đã thu hoạch", icon: "🟡", color: "#b45309", bg: "#fef3c7", border: "#fde68a" },
  under_renovation: { label: "Đang cải tạo đất", icon: "🟠", color: "#b91c1c", bg: "#fee2e2", border: "#fecaca" },
};

const GROWTH_STATUS_MAP = {
  none: { label: "Chưa canh tác", icon: "⚪", color: "#64748b", bg: "#f1f5f9", border: "#cbd5e1" },
  excellent: { label: "Rất tốt", icon: "🌟", color: "#10b981", bg: "#ecfdf5", border: "#a7f3d0" },
  good: { label: "Tốt", icon: "🌿", color: "#0284c7", bg: "#f0f9ff", border: "#bae6fd" },
  average: { label: "Trung bình", icon: "⚠️", color: "#d97706", bg: "#fffbeb", border: "#fde68a" },
  poor: { label: "Kém", icon: "🥀", color: "#dc2626", bg: "#fef2f2", border: "#fecaca" },
};

const PEST_STATUS_MAP = {
  none: { label: "Không có", icon: "🛡️", color: "#10b981", bg: "#ecfdf5", border: "#a7f3d0" },
  low: { label: "Nhẹ", icon: "🔍", color: "#0284c7", bg: "#f0f9ff", border: "#bae6fd" },
  medium: { label: "Trung bình", icon: "⚠️", color: "#d97706", bg: "#fffbeb", border: "#fde68a" },
  high: { label: "Nghiêm trọng", icon: "🚨", color: "#dc2626", bg: "#fef2f2", border: "#fecaca" },
};

const CYCLE_STAGE_MAP = {
  gieo_uom: "Gieo ươm",
  cay_con: "Cây con",
  phat_trien: "Phát triển thân lá",
  ra_hoa: "Ra hoa thụ phấn",
  dau_qua: "Đậu quả",
  thu_hoach: "Thu hoạch",
};

const GROWTH_STAGE_MAP = {
  gieo_uom: { label: "Gieo ươm", shortLabel: "Gieo ươm", icon: "🌱", color: "#059669", bg: "#ecfdf5", border: "#a7f3d0" },
  cay_con: { label: "Cây con", shortLabel: "Cây con", icon: "🌿", color: "#0d9488", bg: "#f0fdfa", border: "#99f6e4" },
  phat_trien: { label: "Phát triển thân lá", shortLabel: "Phát triển thân lá", icon: "🌱", color: "#16a34a", bg: "#f0fdf4", border: "#bbf7d0" },
  ra_hoa: { label: "Ra hoa thụ phấn", shortLabel: "Ra hoa thụ phấn", icon: "🌸", color: "#d946ef", bg: "#fdf4ff", border: "#f5d0fe" },
  dau_qua: { label: "Đậu quả", shortLabel: "Đậu quả", icon: "🍅", color: "#ea580c", bg: "#fff7ed", border: "#fed7aa" },
  thu_hoach: { label: "Thu hoạch", shortLabel: "Thu hoạch", icon: "🌾", color: "#ca8a04", bg: "#fefce8", border: "#fef08a" },
  none: { label: "Chưa canh tác", shortLabel: "Chưa canh tác", icon: "⚪", color: "#64748b", bg: "#f8fafc", border: "#cbd5e1" },
};

const getBedStatusInfo = (status) => {
  return BED_STATUS_MAP[status] || { label: status || "Luống trống", icon: "⚪", color: "#475569", bg: "#f1f5f9", border: "#e2e8f0" };
};

const getGrowthStatusInfo = (status, bedStatus) => {
  if (bedStatus && bedStatus !== "planted") {
    if (bedStatus === "harvested") {
      return { label: "Đã thu hoạch", icon: "🟡", color: "#b45309", bg: "#fef3c7", border: "#fde68a" };
    }
    if (bedStatus === "under_renovation") {
      return { label: "Đang cải tạo đất", icon: "🟠", color: "#b91c1c", bg: "#fee2e2", border: "#fecaca" };
    }
    return GROWTH_STATUS_MAP.none;
  }
  return GROWTH_STATUS_MAP[status] || { label: status || "Chưa canh tác", icon: "⚪", color: "#64748b", bg: "#f1f5f9", border: "#cbd5e1" };
};

const getGrowthStageInfo = (stage, status) => {
  if (status && status !== "planted") {
    return GROWTH_STAGE_MAP.none;
  }
  return GROWTH_STAGE_MAP[stage] || (status === "planted" ? GROWTH_STAGE_MAP.phat_trien : GROWTH_STAGE_MAP.none);
};

const getPestStatusInfo = (status) => {
  return PEST_STATUS_MAP[status] || { label: status || "Không có", icon: "🛡️", color: "#10b981", bg: "#ecfdf5", border: "#a7f3d0" };
};

export default function GreenhousePage() {
  const { isManagerOrHigher, isStaffOrHigher, role } = usePermission();

  const [greenhouses, setGreenhouses] = useState([]);
  const [cages, setCages] = useState([]);
  const [beds, setBeds] = useState([]);
  const [crops, setCrops] = useState([]);
  const [cropCycles, setCropCycles] = useState([]);
  const [users, setUsers] = useState([]);

  // Selections
  const [selectedGreenhouse, setSelectedGreenhouse] = useState(null);
  const [selectedCage, setSelectedCage] = useState(null);
  const [selectedBed, setSelectedBed] = useState(null);

  // View state
  const [activeTab, setActiveTab] = useState("explorer"); // 'explorer' | 'facilities' | 'all_beds'
  const [searchQuery, setSearchQuery] = useState("");
  const [bedStatusFilter, setBedStatusFilter] = useState("all");

  // Modal & Form state
  const [modalType, setModalType] = useState(null); // 'greenhouse' | 'cage' | 'bed' | 'crop' | 'assign' | 'delete' | 'edit_greenhouse' | 'edit_cage' | 'edit_bed' | 'bed_detail'
  const [deleteTarget, setDeleteTarget] = useState(null); // { type, id, name }
  const [editTarget, setEditTarget] = useState(null); // { type, item }
  const [detailBed, setDetailBed] = useState(null); // Selected bed object for detail modal
  const [detailTab, setDetailTab] = useState("view"); // 'view' | 'edit'
  const [qrModalBed, setQrModalBed] = useState(null); // Bed object for QR printing
  const [formErrors, setFormErrors] = useState({});
  const [maintenanceModal, setMaintenanceModal] = useState({ open: false, greenhouse: null, reason: "" });
  const [submittingMaintenance, setSubmittingMaintenance] = useState(false);
  const [editBedForm, setEditBedForm] = useState({
    name: "",
    bedCode: "",
    cageId: "",
    size: "",
    length: "",
    width: "",
    height: "",
    soilType: "Loamy",
    substrateType: "Đất thịt tự nhiên",
    irrigationType: "Tưới nhỏ giọt rải luống",
    targetPh: "6.5",
    targetEc: "",
    maxPlantCapacity: "",
    currentPlantCount: "",
    pestDetail: "",
    notes: "",
    status: "empty",
    growthStatus: "none",
    growthStage: "none",
    pestStatus: "none",
    crops: [],
  });
  const [editBedImage, setEditBedImage] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [image, setImage] = useState(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState(null); // { type: 'success' | 'error', message: '' }

  // Map active CropCycle per Bed (Chỉ lấy vụ mùa đang thực sự trồng ACTIVE hoặc HARVESTING)
  const activeCyclesByBed = useMemo(() => {
    const map = {};
    (cropCycles || []).forEach((c) => {
      if (c.status === "ACTIVE" || c.status === "HARVESTING") {
        const bedIds = new Set();
        if (Array.isArray(c.allocations) && c.allocations.length > 0) {
          c.allocations.forEach((a) => {
            const id = a.bed?._id || a.bed || a.bedId;
            if (id) bedIds.add(String(id));
          });
        }
        const primaryId = c.bed?._id || c.bed;
        if (primaryId) {
          bedIds.add(String(primaryId));
        }

        bedIds.forEach((bedId) => {
          map[bedId] = c;
        });
      }
    });
    return map;
  }, [cropCycles]);

  // Map planned CropCycle per Bed (Vụ dự kiến kế hoạch)
  const plannedCyclesByBed = useMemo(() => {
    const map = {};
    (cropCycles || []).forEach((c) => {
      if (c.status === "PLANNED") {
        const bedIds = new Set();
        if (Array.isArray(c.allocations) && c.allocations.length > 0) {
          c.allocations.forEach((a) => {
            const id = a.bed?._id || a.bed || a.bedId;
            if (id) bedIds.add(String(id));
          });
        }
        const primaryId = c.bed?._id || c.bed;
        if (primaryId) {
          bedIds.add(String(primaryId));
        }

        bedIds.forEach((bedId) => {
          if (!map[bedId]) map[bedId] = c;
        });
      }
    });
    return map;
  }, [cropCycles]);

  // Load all master data (hỗ trợ chế độ nền silent, không làm chớp loading toàn màn hình)
  const loadData = async (isInitial = false) => {
    if (isInitial) setLoading(true);
    const read = async (url) => {
      try {
        const response = await api.get(url, { silent: !isInitial });
        return response.data?.data || [];
      } catch (error) {
        if (error?.response?.status !== 404)
          console.error(`Cannot load ${url}`, error);
        return [];
      }
    };

    try {
      const [greenhouseData, cageData, bedData, cropData, cycleData, userData] = await Promise.all([
        read("/greenhouse"),
        read("/greenhousecage?limit=200"),
        read("/bed?limit=300"),
        read("/crop?limit=200"),
        read("/crop-cycle?limit=300"),
        read("/user?limit=200"),
      ]);

      setGreenhouses(greenhouseData);
      setCages(cageData);
      setBeds(bedData);
      setCrops(cropData);
      setCropCycles(cycleData);
      setUsers(userData);

      // Preserve selection if valid, else pick first greenhouse
      setSelectedGreenhouse((current) => {
        if (current && greenhouseData.some((item) => (item._id || item.id) === (current._id || current.id))) {
          return greenhouseData.find((item) => (item._id || item.id) === (current._id || current.id));
        }
        return greenhouseData.length > 0 ? greenhouseData[0] : null;
      });

      // Preserve and refresh selectedCage with newest attributes (including updated image)
      setSelectedCage((current) => {
        if (current && cageData.some((item) => (item._id || item.id) === (current._id || current.id))) {
          return cageData.find((item) => (item._id || item.id) === (current._id || current.id));
        }
        return current;
      });
    } catch (err) {
      console.error("Error loading greenhouse system data", err);
    } finally {
      if (isInitial) setLoading(false);
    }
  };

  useEffect(() => {
    loadData(true);
  }, []);

  useRealtime(() => loadData(false), ["greenhouse", "cage", "bed", "crop"]);

  // Auto-dismiss toast
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(timer);
  }, [toast]);

  // Derived filtered entities
  const greenhouseCages = useMemo(() => {
    if (!selectedGreenhouse) return [];
    return cages.filter(
      (cage) => (cage.greenhouse?._id || cage.greenhouse) === selectedGreenhouse._id
    );
  }, [selectedGreenhouse, cages]);

  const cageBeds = useMemo(() => {
    if (!selectedCage) return [];
    return beds.filter(
      (bed) => (bed.cage?._id || bed.cage) === selectedCage._id
    );
  }, [selectedCage, beds]);

  // KPIs
  const totalBedsCount = beds.length;
  const plantedBedsCount = beds.filter((b) => b.status === "planted").length;
  const emptyBedsCount = beds.filter((b) => b.status === "empty").length;
  const totalArea = beds.reduce((sum, b) => sum + (Number(b.size) || 0), 0);

  // Crop lookup helper
  const getCropName = (cropRef) => {
    if (!cropRef) return "Loại cây";
    if (typeof cropRef === "object" && cropRef.name) return cropRef.name;
    const cid = cropRef?._id || cropRef?.id || cropRef;
    const found = crops.find((c) => (c._id || c.id) === cid);
    return found?.name || cropRef?.name || "Cây trồng";
  };

  // Helper hợp nhất danh sách cây trồng (từ bed.crops và activeCycle.crop)
  const getBedCrops = (bedObj, cycleObj) => {
    if (!bedObj) return [];
    // Nếu luống không ở trạng thái "đang trồng" (đang cải tạo, luống trống, đã thu hoạch) -> Không có cây trồng hoạt động
    if (bedObj.status !== "planted") return [];
    const list = [];
    const seen = new Set();

    if (Array.isArray(bedObj.crops)) {
      bedObj.crops.forEach((c) => {
        const id = c?._id || c?.id || c;
        if (id && !seen.has(String(id))) {
          seen.add(String(id));
          list.push(c);
        }
      });
    }

    if (cycleObj && (cycleObj.status === "ACTIVE" || cycleObj.status === "HARVESTING") && cycleObj.crop) {
      const id = cycleObj.crop?._id || cycleObj.crop?.id || cycleObj.crop;
      if (id && !seen.has(String(id))) {
        seen.add(String(id));
        list.push(cycleObj.crop);
      }
    }

    return list;
  };

  // Helper tính số cây đang trồng trên luống (từ currentPlantCount hoặc allocations/plantedQuantity của CropCycle)
  const getBedPlantCount = (bedObj, cycleObj) => {
    if (!bedObj) return 0;
    // Nếu luống không ở trạng thái "đang trồng" -> Số cây đang trồng là 0
    if (bedObj.status !== "planted") return 0;
    if (bedObj.currentPlantCount != null && Number(bedObj.currentPlantCount) > 0) {
      return Number(bedObj.currentPlantCount);
    }
    if (cycleObj && (cycleObj.status === "ACTIVE" || cycleObj.status === "HARVESTING")) {
      const bId = String(bedObj._id || bedObj.id || "");
      if (Array.isArray(cycleObj.allocations) && cycleObj.allocations.length > 0) {
        const alloc = cycleObj.allocations.find((a) => {
          const allocBedId = String(a.bed?._id || a.bed?.id || a.bed || a.bedId || "");
          return allocBedId === bId;
        });
        if (alloc && Number(alloc.allocatedQuantity) > 0) {
          return Number(alloc.allocatedQuantity);
        }
      }
      const cycleBedId = String(cycleObj.bed?._id || cycleObj.bed?.id || cycleObj.bed || "");
      if ((cycleBedId === bId || !cycleObj.allocations || cycleObj.allocations.length <= 1) && Number(cycleObj.plantedQuantity) > 0) {
        return Number(cycleObj.plantedQuantity);
      }
    }
    return 0;
  };

  // Helper lấy đúng số lượng cây phân bổ của Vụ Mùa cho 1 luống cụ thể
  const getCycleBedQuantity = (cycleObj, bedObj) => {
    if (!cycleObj || !bedObj) return 0;
    const bId = String(bedObj._id || bedObj.id || "");
    if (Array.isArray(cycleObj.allocations) && cycleObj.allocations.length > 0) {
      const alloc = cycleObj.allocations.find((a) => {
        const allocBedId = String(a.bed?._id || a.bed?.id || a.bed || a.bedId || "");
        return allocBedId === bId;
      });
      if (alloc && Number(alloc.allocatedQuantity) > 0) {
        return Number(alloc.allocatedQuantity);
      }
    }
    const cycleBedId = String(cycleObj.bed?._id || cycleObj.bed?.id || cycleObj.bed || "");
    if ((cycleBedId === bId || !cycleObj.allocations || cycleObj.allocations.length <= 1) && Number(cycleObj.plantedQuantity) > 0) {
      return Number(cycleObj.plantedQuantity);
    }
    return 0;
  };

  // Open modals with pre-set context
  const openModal = (type, extraContext = {}) => {
    if ((type === "greenhouse" || type === "cage") && !isManagerOrHigher) {
      setToast({
        type: "error",
        message: "Bạn cần quyền Quản lý hoặc Quản trị viên để tạo cơ sở nhà kính hoặc lồng.",
      });
      return;
    }
    if (type === "bed" && !isStaffOrHigher) {
      setToast({
        type: "error",
        message: "Bạn cần quyền Kỹ thuật viên trở lên để tạo luống canh tác.",
      });
      return;
    }
    if (type === "bed") {
      const targetCageId = extraContext.cageId || selectedCage?._id || greenhouseCages[0]?._id;
      const targetCageBeds = beds.filter((b) => (b.cage?._id || b.cage?.id || b.cage) === targetCageId);
      if (targetCageBeds.length >= 200) {
        setToast({
          type: "error",
          message: "Lồng kính này đã đạt giới hạn tối đa 200 luống canh tác.",
        });
        return;
      }
    }
    setModalType(type);
    setFormErrors({});
    setForm({
      ...emptyForm,
      greenhouseId: selectedGreenhouse?._id || greenhouses[0]?._id || "",
      cageId: selectedCage?._id || greenhouseCages[0]?._id || "",
      ...extraContext,
    });
    setImage(null);
  };

  const closeModal = () => {
    setModalType(null);
    setDeleteTarget(null);
    setEditTarget(null);
    setFormErrors({});
    setForm(emptyForm);
    setImage(null);
    setEditBedImage(null);
  };

  const updateForm = (e) => {
    const { name, value } = e.target;
    if (name === "status") {
      setForm((prev) => ({
        ...prev,
        status: value,
        growthStatus: value === "planted" ? (prev.growthStatus === "none" ? "good" : prev.growthStatus) : "none",
      }));
    } else if (name === "length" || name === "width") {
      setForm((prev) => {
        const next = { ...prev, [name]: value };
        const l = parseFloat(name === "length" ? value : next.length);
        const w = parseFloat(name === "width" ? value : next.width);
        if (!isNaN(l) && !isNaN(w) && l > 0 && w > 0) {
          next.size = String(Math.round(l * w * 100) / 100);
        }
        return next;
      });
    } else if (name === "soilType") {
      const subMap = {
        Loamy: "Đất thịt màu mỡ (Loamy)",
        Sandy: "Đất cát pha (Sandy)",
        Clay: "Đất sét giữ nước (Clay)",
        Silty: "Đất phù sa / bùn (Silty)",
        Peaty: "Đất than bùn hữu cơ (Peaty)",
        Saline: "Đất nhiễm mặn (Saline)",
      };
      setForm((prev) => ({
        ...prev,
        soilType: value,
        substrateType: subMap[value] || `Đất ${value}`,
      }));
    } else {
      setForm((prev) => ({ ...prev, [name]: value }));
    }
  };

  // Open Edit Modals
  const openEditModal = (type, item) => {
    if ((type === "greenhouse" || type === "cage") && !isManagerOrHigher) {
      setToast({
        type: "error",
        message: "Bạn cần quyền Quản lý hoặc Quản trị viên để chỉnh sửa thông tin nhà kính/lồng.",
      });
      return;
    }
    if (type === "bed" && !isStaffOrHigher) {
      setToast({
        type: "error",
        message: "Bạn cần quyền Kỹ thuật viên trở lên để chỉnh sửa thông tin luống.",
      });
      return;
    }
    setEditTarget({ type, item });
    setFormErrors({});
    setImage(null);
    if (type === "greenhouse") {
      const supId = (typeof item.supervisor === "object" ? (item.supervisor?._id || item.supervisor?.id) : item.supervisor) ||
        (Array.isArray(item.operator) && item.operator[0] ? (typeof item.operator[0] === "object" ? (item.operator[0]._id || item.operator[0].id) : item.operator[0]) : "") || "";
      setForm({
        ...emptyForm,
        name: item.name || "",
        address: item.address || "Thôn Đa Quý, Xã Xuân Thọ, TP. Đà Lạt, Lâm Đồng",
        latitude: item.latitude != null ? item.latitude : 11.9404,
        longitude: item.longitude != null ? item.longitude : 108.4583,
        phone: item.phone || "0988 123 456",
        description: item.description || "",
        area: item.area != null ? item.area : "",
        status: item.status || "ACTIVE",
        maintenanceReason: item.maintenanceReason || "",
        supervisor: supId,
      });
      setModalType("edit_greenhouse");
    } else if (type === "cage") {
      setForm({
        ...emptyForm,
        name: item.name || "",
        greenhouseId: item.greenhouse?._id || item.greenhouse || selectedGreenhouse?._id || "",
      });
      setModalType("edit_cage");
    } else if (type === "bed") {
      openBedDetail(item);
      setDetailTab("edit");
      return;
    }
  };

  // Open Bed Detail Modal
  const openBedDetail = (bed) => {
    setDetailBed(bed);
    setSelectedBed(bed);
    setDetailTab("view");
    const isPlanted = bed.status === "planted";
    const activeCycle = isPlanted ? activeCyclesByBed[bed._id || bed.id] : null;
    const mergedCrops = getBedCrops(bed, activeCycle);
    const initialCrops = mergedCrops.map((c) => (typeof c === "object" ? (c._id || c.id) : c)).filter(Boolean);
    const cageIdVal = bed.cage?._id || bed.cage?.id || bed.cage || selectedCage?._id || "";
    const initialStage = (bed.growthStage && bed.growthStage !== "none" ? bed.growthStage : (activeCycle?.stage || (isPlanted ? "phat_trien" : "none")));
    setEditBedForm({
      name: bed.name || "",
      bedCode: bed.bedCode || `BED-${String(bed._id || bed.id).slice(-6).toUpperCase()}`,
      cageId: cageIdVal,
      size: bed.size ?? "",
      length: bed.length ?? "",
      width: bed.width ?? "",
      height: bed.height ?? "",
      soilType: bed.soilType || "Loamy",
      substrateType: bed.substrateType || "Đất thịt tự nhiên",
      irrigationType: bed.irrigationType || "Tưới nhỏ giọt rải luống",
      targetPh: bed.targetPh ?? "6.5",
      targetEc: bed.targetEc ?? "",
      maxPlantCapacity: bed.maxPlantCapacity ?? (bed.size ? Math.floor(Number(bed.size) * 25) : ""),
      currentPlantCount: isPlanted ? ((bed.currentPlantCount != null && bed.currentPlantCount !== "") ? bed.currentPlantCount : (getBedPlantCount(bed, activeCycle) || "")) : "0",
      pestDetail: bed.pestDetail || "",
      notes: bed.notes || "",
      status: bed.status || "empty",
      growthStatus: isPlanted ? (bed.growthStatus && bed.growthStatus !== "none" ? bed.growthStatus : "good") : "none",
      growthStage: isPlanted ? (initialStage !== "none" ? initialStage : "phat_trien") : "none",
      pestStatus: bed.pestStatus || "none",
      crops: isPlanted ? initialCrops : [],
    });
    setEditBedImage(null);
    setModalType("bed_detail");
  };

  // Switch to Edit tab with fresh bed values
  const switchToEditTab = () => {
    if (detailBed) {
      const isPlanted = detailBed.status === "planted";
      const activeCycle = isPlanted ? activeCyclesByBed[detailBed._id || detailBed.id] : null;
      const mergedCrops = getBedCrops(detailBed, activeCycle);
      const initialCrops = mergedCrops.map((c) => (typeof c === "object" ? (c._id || c.id) : c)).filter(Boolean);
      const cageIdVal = detailBed.cage?._id || detailBed.cage?.id || detailBed.cage || selectedCage?._id || "";
      const initialStage = (detailBed.growthStage && detailBed.growthStage !== "none" ? detailBed.growthStage : (activeCycle?.stage || (isPlanted ? "phat_trien" : "none")));
      setEditBedForm({
        name: detailBed.name || "",
        bedCode: detailBed.bedCode || `BED-${String(detailBed._id || detailBed.id).slice(-6).toUpperCase()}`,
        cageId: cageIdVal,
        size: detailBed.size ?? "",
        length: detailBed.length ?? "",
        width: detailBed.width ?? "",
        height: detailBed.height ?? "",
        soilType: detailBed.soilType || "Loamy",
        substrateType: detailBed.substrateType || "Đất thịt tự nhiên",
        irrigationType: detailBed.irrigationType || "Tưới nhỏ giọt rải luống",
        targetPh: detailBed.targetPh ?? "6.5",
        targetEc: detailBed.targetEc ?? "",
        maxPlantCapacity: detailBed.maxPlantCapacity ?? (detailBed.size ? Math.floor(Number(detailBed.size) * 25) : ""),
        currentPlantCount: isPlanted ? ((detailBed.currentPlantCount != null && detailBed.currentPlantCount !== "") ? detailBed.currentPlantCount : (getBedPlantCount(detailBed, activeCycle) || "")) : "0",
        pestDetail: detailBed.pestDetail || "",
        notes: detailBed.notes || "",
        status: detailBed.status || "empty",
        growthStatus: isPlanted ? (detailBed.growthStatus && detailBed.growthStatus !== "none" ? detailBed.growthStatus : "good") : "none",
        growthStage: isPlanted ? (initialStage !== "none" ? initialStage : "phat_trien") : "none",
        pestStatus: detailBed.pestStatus || "none",
        crops: isPlanted ? initialCrops : [],
      });
      setEditBedImage(null);
    }
    setDetailTab("edit");
  };

  // Quick edit directly inside Bed Detail Modal
  const handleSaveBedDetail = async (e) => {
    e.preventDefault();
    if (!detailBed) return;

    const bedId = detailBed._id || detailBed.id;
    const activeCycle = editBedForm.status === "planted" ? activeCyclesByBed[bedId] : null;
    let currentEditCrops = editBedForm.crops || [];
    if (currentEditCrops.length === 0 && activeCycle?.crop) {
      const cycleCropId = activeCycle.crop?._id || activeCycle.crop?.id || activeCycle.crop;
      if (cycleCropId) {
        currentEditCrops = [String(cycleCropId)];
      }
    }
    const hasCrops = currentEditCrops.length > 0;
    const hasCycle = Boolean(activeCycle);
    if (editBedForm.status === "planted" && !hasCrops && !hasCycle) {
      setToast({
        type: "error",
        message: "Không thể chọn 'Đang trồng' khi luống chưa có giống cây hoặc chưa có Vụ mùa hoạt động.",
      });
      return;
    }

    const cycleBedQty = getCycleBedQuantity(activeCycle, detailBed);
    const hasMultipleCrops = currentEditCrops.length > 1;
    if (activeCycle && cycleBedQty > 0 && !hasMultipleCrops && editBedForm.currentPlantCount !== "" && editBedForm.currentPlantCount !== null) {
      const inputCount = Number(editBedForm.currentPlantCount);
      if (inputCount > cycleBedQty) {
        const cropName = activeCycle.crop?.name || getCropName(activeCycle.crop) || "cây";
        setToast({
          type: "error",
          message: `Không thể lưu: Vụ "${activeCycle.name}" chỉ gieo trồng ${cycleBedQty} ${cropName}. Luống chỉ có duy nhất 1 giống cây này nên số cây thực tế không thể vượt quá ${cycleBedQty} cây. Nếu trồng xen canh, vui lòng thêm giống cây khác vào luống.`,
        });
        return;
      }
    }

    setSaving(true);
    const effectiveGrowth = editBedForm.status === "planted" ? (editBedForm.growthStatus && editBedForm.growthStatus !== "none" ? editBedForm.growthStatus : "good") : "none";
    const effectiveStage = editBedForm.status === "planted" ? (editBedForm.growthStage && editBedForm.growthStage !== "none" ? editBedForm.growthStage : (activeCycle?.stage || "phat_trien")) : "none";
    const formData = new FormData();
    formData.append("name", editBedForm.name.trim());
    if (editBedForm.bedCode) formData.append("bedCode", editBedForm.bedCode.trim());
    if (editBedForm.cageId) formData.append("cage", editBedForm.cageId);
    if (editBedForm.size !== "" && editBedForm.size !== null) formData.append("size", editBedForm.size);
    if (editBedForm.length !== "" && editBedForm.length !== null) formData.append("length", editBedForm.length);
    if (editBedForm.width !== "" && editBedForm.width !== null) formData.append("width", editBedForm.width);
    if (editBedForm.height !== "" && editBedForm.height !== null) formData.append("height", editBedForm.height);
    if (editBedForm.soilType) formData.append("soilType", editBedForm.soilType);
    if (editBedForm.substrateType) formData.append("substrateType", editBedForm.substrateType);
    if (editBedForm.irrigationType) formData.append("irrigationType", editBedForm.irrigationType);
    if (editBedForm.targetPh !== "" && editBedForm.targetPh !== null) formData.append("targetPh", editBedForm.targetPh);
    if (editBedForm.targetEc !== "" && editBedForm.targetEc !== null) formData.append("targetEc", editBedForm.targetEc);
    if (editBedForm.maxPlantCapacity !== "" && editBedForm.maxPlantCapacity !== null) formData.append("maxPlantCapacity", editBedForm.maxPlantCapacity);
    if (editBedForm.currentPlantCount !== "" && editBedForm.currentPlantCount !== null) formData.append("currentPlantCount", editBedForm.currentPlantCount);
    if (editBedForm.pestDetail) formData.append("pestDetail", editBedForm.pestDetail);
    if (editBedForm.notes) formData.append("notes", editBedForm.notes);
    formData.append("status", editBedForm.status);
    formData.append("growthStatus", effectiveGrowth);
    formData.append("growthStage", effectiveStage);
    formData.append("pestStatus", editBedForm.pestStatus);
    formData.append("crops", JSON.stringify(currentEditCrops));
    if (editBedImage) formData.append("image", editBedImage);

    try {
      const res = await api.put(`/bed/${bedId}`, formData);
      const updatedBed = res.data?.data;
      setToast({ type: "success", message: `Đã cập nhật luống "${editBedForm.name}" thành công!` });
      if (updatedBed) {
        setBeds((prev) => prev.map((b) => ((b._id || b.id) === bedId ? { ...b, ...updatedBed } : b)));
      }
      loadData(false);
      const resolvedCrops = currentEditCrops.map((cid) => {
        const found = crops.find((c) => (c._id || c.id) === cid);
        return found || { _id: cid, name: getCropName(cid) };
      });
      setDetailBed((prev) => ({
        ...prev,
        ...editBedForm,
        image: updatedBed?.image !== undefined ? updatedBed.image : prev?.image,
        crops: updatedBed?.crops || resolvedCrops,
        growthStatus: effectiveGrowth,
        growthStage: effectiveStage,
      }));
      setSelectedBed((prev) => {
        if (!prev) return prev;
        const pid = prev._id || prev.id;
        return pid === bedId ? {
          ...prev,
          ...editBedForm,
          image: updatedBed?.image !== undefined ? updatedBed.image : prev?.image,
          crops: updatedBed?.crops || resolvedCrops,
          growthStatus: effectiveGrowth,
          growthStage: effectiveStage,
        } : prev;
      });
      if (activeCycle) {
        setCycles((prevCycles) =>
          (prevCycles || []).map((c) =>
            String(c._id || c.id) === String(activeCycle._id || activeCycle.id)
              ? { ...c, stage: effectiveStage }
              : c
          )
        );
      }
      setDetailTab("view");
    } catch (error) {
      setToast({
        type: "error",
        message: error?.response?.data?.message || "Không thể lưu thông tin luống.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleQuickResetEmpty = async (bedId) => {
    try {
      setSaving(true);
      await api.put(`/bed/${bedId}`, { status: "empty", growthStatus: "none" });
      setToast({ type: "success", message: "Đã đưa luống về trạng thái 'Luống trống / Đất nghỉ'!" });
      setBeds((prev) =>
        prev.map((b) => ((b._id || b.id) === bedId ? { ...b, status: "empty", growthStatus: "none" } : b))
      );
      if (selectedBed && (selectedBed._id || selectedBed.id) === bedId) {
        setSelectedBed((prev) => ({ ...prev, status: "empty", growthStatus: "none" }));
      }
      if (detailBed && detailBed._id === bedId) {
        setDetailBed((prev) => ({ ...prev, status: "empty", growthStatus: "none" }));
        setEditBedForm((prev) => ({ ...prev, status: "empty", growthStatus: "none" }));
      }
      loadData(false);
    } catch (err) {
      setToast({ type: "error", message: err?.response?.data?.message || "Lỗi cập nhật trạng thái luống." });
    } finally {
      setSaving(false);
    }
  };

  // Maintenance toggle handlers
  const handleToggleMaintenance = (gh) => {
    if (gh.status === "MAINTENANCE") {
      handleSaveMaintenanceStatus(gh, "ACTIVE", "");
    } else {
      setMaintenanceModal({
        open: true,
        greenhouse: gh,
        reason: gh.maintenanceReason || "",
      });
    }
  };

  const handleSaveMaintenanceStatus = async (gh, newStatus, reason = "") => {
    try {
      setSubmittingMaintenance(true);
      const res = await api.put(`/greenhouse/${gh._id || gh.id}`, {
        status: newStatus,
        maintenanceReason: reason,
      });
      const updatedGH = res.data?.data;
      setGreenhouses((prev) =>
        prev.map((g) => ((g._id || g.id) === (gh._id || gh.id) ? { ...g, ...updatedGH, status: newStatus, maintenanceReason: reason } : g))
      );
      if (selectedGreenhouse?._id === (gh._id || gh.id)) {
        setSelectedGreenhouse((prev) => ({ ...prev, status: newStatus, maintenanceReason: reason }));
      }
      setToast({
        type: "success",
        message: newStatus === "MAINTENANCE"
          ? `Đã chuyển nhà kính "${gh.name}" sang trạng thái Đang bảo trì.`
          : `Đã mở lại hoạt động cho nhà kính "${gh.name}".`,
      });
      setMaintenanceModal({ open: false, greenhouse: null, reason: "" });
      loadData(false);
    } catch (err) {
      setToast({
        type: "error",
        message: err?.response?.data?.message || "Không thể thay đổi trạng thái nhà kính.",
      });
    } finally {
      setSubmittingMaintenance(false);
    }
  };

  // Submit create or edit form
  const handleSubmitForm = async (e) => {
    e.preventDefault();
    const trimmedName = (form.name || "").trim();
    if (!trimmedName) {
      setFormErrors((prev) => ({ ...prev, name: "Vui lòng nhập tên." }));
      setToast({ type: "error", message: "Vui lòng nhập tên." });
      return;
    }

    if (modalType === "greenhouse" || modalType === "edit_greenhouse") {
      const isDuplicate = greenhouses.some((g) => {
        if (modalType === "edit_greenhouse" && (g._id || g.id) === (editTarget?.item?._id || editTarget?.item?.id)) {
          return false;
        }
        return (g.name || "").trim().toLowerCase() === trimmedName.toLowerCase();
      });
      if (isDuplicate) {
        const errMsg = `Nhà kính "${trimmedName}" đã được tạo rồi.`;
        setFormErrors((prev) => ({ ...prev, name: errMsg }));
        setToast({ type: "error", message: errMsg });
        return;
      }

      const parsedArea = parseFloat(form.area);
      if (form.area === "" || form.area === null || form.area === undefined || isNaN(parsedArea) || parsedArea <= 0 || parsedArea > 100000) {
        const errMsg = "Diện tích nhà kính phải là số dương lớn hơn 0 và không vượt quá 100.000 m².";
        setFormErrors((prev) => ({ ...prev, area: errMsg }));
        setToast({ type: "error", message: errMsg });
        return;
      }
    }

    setSaving(true);
    const formData = new FormData();
    formData.append("name", trimmedName);
    if (image) formData.append("image", image);

    if (modalType === "greenhouse" || modalType === "edit_greenhouse") {
      formData.append("address", (form.address || "").trim());
      formData.append("latitude", form.latitude != null ? form.latitude : 11.9404);
      formData.append("longitude", form.longitude != null ? form.longitude : 108.4583);
      formData.append("phone", (form.phone || "").trim());
      formData.append("description", (form.description || "").trim());
      formData.append("area", parseFloat(form.area));
      formData.append("status", form.status || "ACTIVE");
      formData.append("maintenanceReason", (form.maintenanceReason || "").trim());
      if (form.supervisor) {
        formData.append("supervisor", form.supervisor);
        formData.append("operator", form.supervisor);
      }
    }

    try {
      if (modalType === "greenhouse") {
        const res = await api.post("/greenhouse", formData);
        const newGH = res.data?.data;
        if (newGH) {
          setGreenhouses((prev) => [...prev, newGH]);
          if (!selectedGreenhouse) setSelectedGreenhouse(newGH);
        }
        setToast({ type: "success", message: "Tạo nhà kính thành công." });
      } else if (modalType === "edit_greenhouse") {
        const res = await api.put(`/greenhouse/${editTarget.item._id}`, formData);
        const updatedGH = res.data?.data;
        if (updatedGH) {
          setGreenhouses((prev) =>
            prev.map((g) => ((g._id || g.id) === (updatedGH._id || updatedGH.id) ? { ...g, ...updatedGH } : g))
          );
        }
        setToast({ type: "success", message: `Đã cập nhật nhà kính "${form.name}" thành công!` });
        if (selectedGreenhouse?._id === editTarget.item._id) {
          setSelectedGreenhouse((prev) => ({
            ...prev,
            name: form.name.trim(),
            image: updatedGH?.image !== undefined ? updatedGH.image : prev.image,
          }));
        }
      } else if (modalType === "cage") {
        const ghId = form.greenhouseId || selectedGreenhouse?._id;
        if (!ghId) throw new Error("Chưa chọn nhà kính trực thuộc.");
        formData.append("greenhouse", ghId);
        const res = await api.post("/greenhousecage", formData);
        const newCage = res.data?.data;
        if (newCage) {
          setCages((prev) => [...prev, newCage]);
          if (!selectedCage && (newCage.greenhouse?._id || newCage.greenhouse) === selectedGreenhouse?._id) {
            setSelectedCage(newCage);
          }
        }
        setToast({ type: "success", message: `Đã tạo lồng kính "${form.name}" thành công!` });
      } else if (modalType === "edit_cage") {
        if (form.greenhouseId) formData.append("greenhouse", form.greenhouseId);
        const res = await api.put(`/greenhousecage/${editTarget.item._id}`, formData);
        const updatedCage = res.data?.data;
        if (updatedCage) {
          setCages((prev) =>
            prev.map((c) => ((c._id || c.id) === (updatedCage._id || updatedCage.id) ? { ...c, ...updatedCage } : c))
          );
        }
        setToast({ type: "success", message: `Đã cập nhật lồng kính "${form.name}" thành công!` });
        if (selectedCage?._id === editTarget.item._id) {
          setSelectedCage((prev) => ({
            ...prev,
            name: form.name.trim(),
            image: updatedCage?.image !== undefined ? updatedCage.image : prev.image,
          }));
        }
      } else if (modalType === "bed") {
        if (form.status === "planted") {
          setToast({
            type: "error",
            message: "Luống mới tạo chưa có cây. Vui lòng chọn 'Luống trống' rồi gán cây hoặc tạo Vụ mùa sau.",
          });
          setSaving(false);
          return;
        }
        const cageId = form.cageId || selectedCage?._id;
        if (!cageId) throw new Error("Chưa chọn lồng kính trực thuộc.");
        const targetCageBeds = beds.filter((b) => (b.cage?._id || b.cage?.id || b.cage) === cageId);
        if (targetCageBeds.length >= 200) {
          setToast({
            type: "error",
            message: "Lồng kính này đã đạt giới hạn tối đa 200 luống canh tác.",
          });
          setSaving(false);
          return;
        }
        formData.append("cage", cageId);
        if (form.length) formData.append("length", form.length);
        if (form.width) formData.append("width", form.width);
        formData.append("size", form.size || "0");
        formData.append("soilType", form.soilType || "Loamy");
        if (form.substrateType) formData.append("substrateType", form.substrateType);
        const effectiveGrowth = form.status === "planted" ? (form.growthStatus && form.growthStatus !== "none" ? form.growthStatus : "good") : "none";
        formData.append("status", form.status || "empty");
        formData.append("growthStatus", effectiveGrowth);
        formData.append("pestStatus", form.pestStatus || "none");
        const res = await api.post("/bed", formData);
        const newBed = res.data?.data;
        if (newBed) {
          setBeds((prev) => [...prev, newBed]);
        }
        setToast({ type: "success", message: `Đã tạo luống đất "${form.name}" thành công!` });
      } else if (modalType === "edit_bed") {
        const targetBed = editTarget?.item;
        const targetBedId = targetBed?._id || targetBed?.id;
        const activeCycle = activeCyclesByBed[targetBedId];
        const mergedCrops = getBedCrops(targetBed, activeCycle);
        const resolvedCrops = mergedCrops.map((c) => (typeof c === "object" ? (c._id || c.id) : c)).filter(Boolean);
        const hasCrops = resolvedCrops.length > 0;
        const hasCycle = Boolean(activeCycle);
        if (form.status === "planted" && !hasCrops && !hasCycle) {
          setToast({
            type: "error",
            message: "Không thể chọn 'Đang trồng' khi luống chưa có giống cây hoặc chưa có Vụ mùa.",
          });
          setSaving(false);
          return;
        }
        const effectiveGrowth = form.status === "planted" ? (form.growthStatus && form.growthStatus !== "none" ? form.growthStatus : "good") : "none";
        const effectiveStage = form.status === "planted" ? (form.growthStage && form.growthStage !== "none" ? form.growthStage : (activeCycle?.stage || "phat_trien")) : "none";
        if (form.length) formData.append("length", form.length);
        if (form.width) formData.append("width", form.width);
        formData.append("size", form.size || "0");
        if (form.soilType) formData.append("soilType", form.soilType);
        if (form.substrateType) formData.append("substrateType", form.substrateType);
        formData.append("status", form.status || "empty");
        formData.append("growthStatus", effectiveGrowth);
        formData.append("growthStage", effectiveStage);
        formData.append("pestStatus", form.pestStatus || "none");
        formData.append("crops", JSON.stringify(resolvedCrops));
        const res = await api.put(`/bed/${targetBedId}`, formData);
        const updatedBed = res.data?.data;
        if (updatedBed) {
          setBeds((prev) => prev.map((b) => ((b._id || b.id) === targetBedId ? { ...b, ...updatedBed } : b)));
        }
        setToast({ type: "success", message: `Đã cập nhật luống "${form.name}" thành công!` });
        if (detailBed && detailBed._id === editTarget.item._id) {
          setDetailBed((prev) => ({
            ...prev,
            name: form.name,
            size: form.size,
            length: form.length,
            width: form.width,
            soilType: form.soilType,
            substrateType: form.substrateType,
            status: form.status,
            growthStatus: effectiveGrowth,
            growthStage: effectiveStage,
            pestStatus: form.pestStatus,
          }));
        }
      } else if (modalType === "crop") {
        if (form.harvestTime) formData.append("harvestTime", form.harvestTime);
        formData.append("soilType", form.soilType || "Loamy");
        const res = await api.post("/crop", formData);
        const createdCrop = res.data?.data;
        const createdCropId = createdCrop?._id || createdCrop?.id || res.data?._id || res.data?.id;
        if (createdCrop) {
          setCrops((prev) => [...prev, createdCrop]);
        }

        // Auto assign to selected bed if in bed context
        if (selectedBed && createdCropId) {
          const targetBedId = selectedBed._id || selectedBed.id;
          const currentCropIds = (selectedBed.crops || []).map((c) => (typeof c === "object" ? (c._id || c.id) : c)).filter(Boolean);
          const newCropIds = [...new Set([...currentCropIds, createdCropId])];
          const newGrowthStatus = (selectedBed.growthStatus && selectedBed.growthStatus !== "none") ? selectedBed.growthStatus : "good";
          await api.put(`/bed/${targetBedId}`, {
            status: "planted",
            growthStatus: newGrowthStatus,
            crops: newCropIds,
          });
          setSelectedBed((prev) => (prev ? { ...prev, status: "planted", growthStatus: newGrowthStatus, crops: newCropIds } : prev));
          setDetailBed((prev) => {
            if (!prev) return prev;
            const pid = prev._id || prev.id;
            return pid === targetBedId ? { ...prev, status: "planted", growthStatus: newGrowthStatus, crops: newCropIds } : prev;
          });
        }
        setToast({ type: "success", message: `Đã tạo giống cây "${form.name}" thành công!` });
      }

      closeModal();
      loadData(false);
    } catch (error) {
      console.error("Form submit error", error);
      const msg = error?.response?.data?.message || error.message || "Không thể lưu dữ liệu.";
      if (msg.includes("đã được tạo rồi") || msg.toLowerCase().includes("tên")) {
        setFormErrors((prev) => ({ ...prev, name: msg }));
      } else if (msg.toLowerCase().includes("diện tích") || msg.toLowerCase().includes("area")) {
        setFormErrors((prev) => ({ ...prev, area: msg }));
      }
      setToast({ type: "error", message: msg });
    } finally {
      setSaving(false);
    }
  };

  // Assign existing crop to bed
  const handleAssignCrop = async (cropId) => {
    if (!selectedBed || !cropId) return;
    const targetBedId = selectedBed._id || selectedBed.id;
    if (!targetBedId) return;

    const currentCropIds = (selectedBed.crops || []).map((c) => (typeof c === "object" ? (c._id || c.id) : c)).filter(Boolean);
    if (currentCropIds.includes(cropId)) {
      setToast({ type: "error", message: "Cây trồng này đã có trong luống." });
      return;
    }

    try {
      setSaving(true);
      const newCropIds = [...currentCropIds, cropId];
      const newGrowthStatus = (selectedBed.growthStatus && selectedBed.growthStatus !== "none") ? selectedBed.growthStatus : "good";
      const res = await api.put(`/bed/${targetBedId}`, {
        status: "planted",
        growthStatus: newGrowthStatus,
        crops: newCropIds,
      });
      const updatedBedData = res.data?.data;
      if (updatedBedData) {
        setBeds((prev) => prev.map((b) => ((b._id || b.id) === targetBedId ? { ...b, ...updatedBedData } : b)));
      }
      loadData(false);
      const resolvedCrops = updatedBedData?.crops || newCropIds.map((cid) => {
        const found = crops.find((c) => (c._id || c.id) === cid);
        return found || { _id: cid, name: getCropName(cid) };
      });
      setSelectedBed((prev) =>
        prev ? { ...prev, status: "planted", growthStatus: newGrowthStatus, crops: resolvedCrops } : prev
      );
      setDetailBed((prev) => {
        if (!prev) return prev;
        const pid = prev._id || prev.id;
        if (pid === targetBedId) {
          return { ...prev, status: "planted", growthStatus: newGrowthStatus, crops: resolvedCrops };
        }
        return prev;
      });
      setToast({ type: "success", message: "Đã gán cây vào luống và cập nhật trạng thái Sinh Trưởng Tốt!" });
      if (detailBed && (detailBed._id || detailBed.id) === targetBedId) {
        setModalType("bed_detail");
      } else {
        closeModal();
      }
    } catch (error) {
      setToast({
        type: "error",
        message: error?.response?.data?.message || "Không thể gán cây vào luống.",
      });
    } finally {
      setSaving(false);
    }
  };

  // Remove crop from bed
  const handleRemoveCropFromBed = async (cropId) => {
    if (!detailBed || !cropId) return;
    const bedId = detailBed._id || detailBed.id;
    const currentCropIds = (detailBed.crops || []).map((c) => (typeof c === "object" ? (c._id || c.id) : c)).filter(Boolean);
    const updatedCropIds = currentCropIds.filter((id) => id !== cropId);
    try {
      setSaving(true);
      const newStatus = updatedCropIds.length > 0 ? detailBed.status : "empty";
      const newGrowthStatus = newStatus === "planted" ? (detailBed.growthStatus && detailBed.growthStatus !== "none" ? detailBed.growthStatus : "good") : "none";
      await api.put(`/bed/${bedId}`, {
        crops: updatedCropIds,
        status: newStatus,
        growthStatus: newGrowthStatus,
      });
      await loadData();
      setDetailBed((prev) => (prev ? { ...prev, crops: updatedCropIds, status: newStatus, growthStatus: newGrowthStatus } : prev));
      setSelectedBed((prev) => {
        if (!prev) return prev;
        const pid = prev._id || prev.id;
        return pid === bedId ? { ...prev, crops: updatedCropIds, status: newStatus, growthStatus: newGrowthStatus } : prev;
      });
      setToast({ type: "success", message: "Đã gỡ giống cây khỏi luống thành công!" });
    } catch (error) {
      setToast({
        type: "error",
        message: error?.response?.data?.message || "Không thể gỡ giống cây.",
      });
    } finally {
      setSaving(false);
    }
  };

  // Delete entity confirmation
  const triggerDelete = (type, item) => {
    if (!isManagerOrHigher) {
      setToast({
        type: "error",
        message: "Bạn cần quyền Quản lý hoặc Quản trị viên để thực hiện thao tác xóa.",
      });
      return;
    }
    setDeleteTarget({ type, id: item._id, name: item.name });
    setModalType("delete");
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      const { type, id, name } = deleteTarget;
      if (type === "greenhouse") {
        await api.delete(`/greenhouse/${id}`);
        setGreenhouses((prev) => prev.filter((g) => (g._id || g.id) !== id));
        if (selectedGreenhouse?._id === id) {
          setSelectedGreenhouse((prev) => {
            const rem = greenhouses.filter((g) => (g._id || g.id) !== id);
            return rem.length > 0 ? rem[0] : null;
          });
        }
        setToast({ type: "success", message: `Đã xóa nhà kính "${name}".` });
      } else if (type === "cage") {
        await api.delete(`/greenhousecage/${id}`);
        setCages((prev) => prev.filter((c) => (c._id || c.id) !== id));
        setBeds((prev) => prev.filter((b) => (b.cage?._id || b.cage?.id || b.cage) !== id));
        if (selectedCage?._id === id) setSelectedCage(null);
        setToast({ type: "success", message: `Đã xóa lồng kính "${name}".` });
      } else if (type === "bed") {
        await api.delete(`/bed/${id}`);
        setBeds((prev) => prev.filter((b) => (b._id || b.id) !== id));
        if (selectedBed?._id === id) setSelectedBed(null);
        if (detailBed?._id === id) setDetailBed(null);
        setToast({ type: "success", message: `Đã xóa luống "${name}".` });
      }
      closeModal();
      loadData(false);
    } catch (error) {
      console.error("Delete failed", error);
      setToast({
        type: "error",
        message: error?.response?.data?.message || "Không thể xóa do liên kết dữ liệu hoặc không đủ quyền.",
      });
    } finally {
      setSaving(false);
    }
  };

  // Filtered lists for Tab 3 (All Beds Matrix)
  const filteredAllBeds = useMemo(() => {
    return beds.filter((bed) => {
      const matchSearch =
        searchQuery.trim() === "" ||
        bed.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (bed.crops || []).some((c) =>
          getCropName(c).toLowerCase().includes(searchQuery.toLowerCase())
        );

      const matchStatus =
        bedStatusFilter === "all" || bed.status === bedStatusFilter;

      return matchSearch && matchStatus;
    });
  }, [beds, searchQuery, bedStatusFilter, crops]);

  // Search filtered greenhouses (Accent-insensitive, applies to both Explorer and Facilities tabs)
  const filteredGreenhouses = useMemo(() => {
    if (!searchQuery.trim()) return greenhouses;
    const q = removeVietnameseTones(searchQuery);
    return greenhouses.filter((gh) =>
      removeVietnameseTones(gh.name).includes(q) ||
      removeVietnameseTones(gh.address).includes(q)
    );
  }, [greenhouses, searchQuery]);

  return (
    <div className="gh-page-container">
      {/* ── HEADER BANNER ── */}
      <header className="gh-header-banner">
        <div className="gh-banner-left">
          <div className="gh-eyebrow">
            <span /> CƠ SỞ VẬT CHẤT • SMART GREENHOUSE FARM
          </div>
          <h1 className="gh-banner-title">Quản lý Nhà Kính & Luống Canh Tác</h1>
          <p className="gh-banner-desc">
            Quy hoạch và theo dõi hạ tầng nông nghiệp công nghệ cao theo chuỗi phân cấp:
            Nhà kính ➔ Khu vực lồng màng ➔ Luống đất ➔ Cây trồng & Vụ mùa.
          </p>
        </div>

        <div className="gh-banner-actions">
          {isManagerOrHigher && (
            <button
              type="button"
              className="gh-btn-primary"
              onClick={() => openModal("greenhouse")}
            >
              <span>+</span> Thêm Nhà Kính
            </button>
          )}
          {isManagerOrHigher && (
            <button
              type="button"
              className="gh-btn-ghost"
              onClick={() => openModal("cage")}
              disabled={!greenhouses.length}
            >
              <span>+</span> Thêm Lồng Màng
            </button>
          )}
          {isStaffOrHigher && (
            <button
              type="button"
              className="gh-btn-ghost"
              onClick={() => openModal("bed")}
              disabled={!cages.length}
            >
              <span>+</span> Thêm Luống Đất
            </button>
          )}
          <button
            type="button"
            className="gh-btn-ghost"
            onClick={loadData}
            title="Làm mới dữ liệu"
          >
            🔄 Đồng bộ
          </button>
        </div>
      </header>

      {/* ── TOAST ALERT ── */}
      {toast && (
        <div className={`gh-toast-alert ${toast.type}`}>
          <span>{toast.type === "success" ? "✓" : "⚠"} {toast.message}</span>
          <button type="button" className="gh-toast-close" onClick={() => setToast(null)}>
            ✕
          </button>
        </div>
      )}

      {/* ── KPI METRICS CARDS ── */}
      <section className="gh-kpi-grid">
        <div className="gh-kpi-card">
          <div className="gh-kpi-icon green">🏡</div>
          <div className="gh-kpi-body">
            <span className="gh-kpi-label">Tổng Nhà Kính</span>
            <span className="gh-kpi-value">{greenhouses.length}</span>
            <span className="gh-kpi-sub">Khu cơ sở sản xuất</span>
          </div>
        </div>

        <div className="gh-kpi-card">
          <div className="gh-kpi-icon blue">▦</div>
          <div className="gh-kpi-body">
            <span className="gh-kpi-label">Lồng / Nhà Màng</span>
            <span className="gh-kpi-value">{cages.length}</span>
            <span className="gh-kpi-sub">Phân khu cách ly IPM</span>
          </div>
        </div>

        <div className="gh-kpi-card">
          <div className="gh-kpi-icon amber">▤</div>
          <div className="gh-kpi-body">
            <span className="gh-kpi-label">Tổng Luống Đất</span>
            <span className="gh-kpi-value">{totalBedsCount}</span>
            <span className="gh-kpi-sub">
              {plantedBedsCount} đang trồng • {emptyBedsCount} luống trống
            </span>
          </div>
        </div>

        <div className="gh-kpi-card">
          <div className="gh-kpi-icon emerald">📐</div>
          <div className="gh-kpi-body">
            <span className="gh-kpi-label">Tổng Diện Tích</span>
            <span className="gh-kpi-value">{totalArea} m²</span>
            <span className="gh-kpi-sub">
              Khai thác: {totalBedsCount ? Math.round((plantedBedsCount / totalBedsCount) * 100) : 0}% công suất
            </span>
          </div>
        </div>
      </section>

      {/* ── TOOLBAR & VIEW TABS ── */}
      <nav className="gh-tabs-toolbar">
        <div className="gh-tab-pills">
          <button
            type="button"
            className={`gh-tab-btn ${activeTab === "explorer" ? "active" : ""}`}
            onClick={() => setActiveTab("explorer")}
          >
            <span>🌿</span> Sơ đồ Phân cấp (Tree Explorer)
          </button>
          <button
            type="button"
            className={`gh-tab-btn ${activeTab === "facilities" ? "active" : ""}`}
            onClick={() => setActiveTab("facilities")}
          >
            <span>🏡</span> Danh mục Nhà kính ({greenhouses.length})
          </button>
          <button
            type="button"
            className={`gh-tab-btn ${activeTab === "all_beds" ? "active" : ""}`}
            onClick={() => setActiveTab("all_beds")}
          >
            <span>▤</span> Bản đồ Luống ({beds.length})
          </button>
        </div>

        <div className="gh-toolbar-search">
          <span className="gh-search-icon">🔍</span>
          <input
            type="text"
            placeholder={
              activeTab === "all_beds"
                ? "Tìm theo tên luống, cây trồng..."
                : "Tìm kiếm nhà kính..."
            }
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
      </nav>

      {/* ── BREADCRUMB EXPLORER HELPER ── */}
      {activeTab === "explorer" && (
        <div className="gh-breadcrumb-bar">
          <span className="gh-crumb-item" onClick={() => setSelectedGreenhouse(greenhouses[0] || null)}>
            🏡 Tất cả Nhà kính
          </span>
          {selectedGreenhouse && (
            <>
              <span className="gh-crumb-sep">›</span>
              <span
                className="gh-crumb-item"
                onClick={() => {
                  setSelectedCage(null);
                  setSelectedBed(null);
                }}
              >
                {selectedGreenhouse.name}
              </span>
            </>
          )}
          {selectedCage && (
            <>
              <span className="gh-crumb-sep">›</span>
              <span
                className="gh-crumb-item"
                onClick={() => setSelectedBed(null)}
              >
                {selectedCage.name}
              </span>
            </>
          )}
          {selectedBed && (
            <>
              <span className="gh-crumb-sep">›</span>
              <span className="gh-crumb-current">
                {selectedBed.name} ({selectedBed.size || 0} m²)
              </span>
            </>
          )}
        </div>
      )}

      {/* ── CONTENT SWITCHER ── */}
      {loading ? (
        <div className="gh-empty-box">
          <span style={{ fontSize: 32 }}>⏳</span>
          <p>Đang đồng bộ hạ tầng cơ sở dữ liệu nhà kính...</p>
        </div>
      ) : activeTab === "explorer" ? (
        /* ═══════════════════════════════════════════════════════
           TAB 1: 3-COLUMN TREE EXPLORER VIEW
           ═══════════════════════════════════════════════════════ */
        <div className="gh-explorer-layout">
          {/* CỘT 1: NHÀ KÍNH */}
          <section className="gh-column">
            <div className="gh-col-header">
              <div className="gh-col-title-group">
                <h3>🏡 Nhà Kính</h3>
                <p>{filteredGreenhouses.length} cơ sở sản xuất</p>
              </div>
              <button
                type="button"
                className="gh-col-btn-add"
                onClick={() => openModal("greenhouse")}
              >
                + Thêm
              </button>
            </div>

            <div className="gh-col-body">
              {!filteredGreenhouses.length && (
                <div className="gh-empty-box">
                  <span className="gh-empty-icon">🏡</span>
                  <p>Chưa có nhà kính nào.</p>
                </div>
              )}
              {filteredGreenhouses.map((gh) => {
                const ghCageCount = cages.filter(
                  (c) => (c.greenhouse?._id || c.greenhouse) === gh._id
                ).length;
                const isSelected = selectedGreenhouse?._id === gh._id;

                return (
                  <div
                    key={gh._id}
                    className={`gh-item-card ${isSelected ? "selected" : ""}`}
                    onClick={() => {
                      setSelectedGreenhouse(gh);
                      setSelectedCage(null);
                      setSelectedBed(null);
                    }}
                  >
                    {gh.image ? (
                      <img src={gh.image} alt={gh.name} className="gh-thumb" />
                    ) : (
                      <div className="gh-thumb">🏡</div>
                    )}
                    <div className="gh-item-info">
                      <div className="gh-item-title-row">
                        <span className="gh-item-name">{gh.name}</span>
                        {gh.status === "MAINTENANCE" ? (
                          <span className="gh-status-badge maintenance" title={`Bảo trì: ${gh.maintenanceReason || "Chưa rõ lý do"}`}>
                            🟠 Bảo trì
                          </span>
                        ) : (
                          <span className="gh-status-badge active" title="Đang hoạt động">
                            🟢 Hoạt động
                          </span>
                        )}
                      </div>
                      <div className="gh-item-sub">
                        <span>{gh.area != null && Number(gh.area) > 0 ? Number(gh.area).toLocaleString("vi-VN") : "—"} m²</span>
                        <span>• {ghCageCount} lồng</span>
                        {(() => {
                          const sup = gh.supervisor || (Array.isArray(gh.operator) ? gh.operator[0] : null);
                          const supObj = typeof sup === "object" ? sup : users.find((u) => (u._id || u.id) === sup);
                          return (
                            <span>• {supObj?.name ? `👤 ${supObj.name}` : "<em>Chưa phân công</em>"}</span>
                          );
                        })()}
                      </div>
                    </div>
                    {isManagerOrHigher && (
                      <div className="gh-card-quick-actions" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          className="gh-icon-btn"
                          title={gh.status === "MAINTENANCE" ? "Kích hoạt lại nhà kính" : "Chuyển sang bảo trì"}
                          onClick={() => handleToggleMaintenance(gh)}
                        >
                          {gh.status === "MAINTENANCE" ? "🟢" : "🟠"}
                        </button>
                        <button
                          type="button"
                          className="gh-icon-btn gh-icon-btn-edit"
                          title="Chỉnh sửa nhà kính"
                          onClick={() => openEditModal("greenhouse", gh)}
                        >
                          ✏️
                        </button>
                        <button
                          type="button"
                          className="gh-icon-btn gh-icon-btn-del"
                          title="Xóa nhà kính"
                          onClick={() => triggerDelete("greenhouse", gh)}
                        >
                          🗑️
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* CỘT 2: LỒNG KÍNH / NHÀ MÀNG */}
          <section className="gh-column">
            <div className="gh-col-header">
              <div className="gh-col-title-group">
                <h3>▦ Lồng / Nhà Màng</h3>
                <p>
                  {selectedGreenhouse
                    ? `Trong ${selectedGreenhouse.name}`
                    : "Chọn nhà kính bên trái"}
                </p>
              </div>
              {selectedGreenhouse && isManagerOrHigher && (
                <button
                  type="button"
                  className="gh-col-btn-add"
                  onClick={() => openModal("cage", { greenhouseId: selectedGreenhouse._id })}
                >
                  + Lồng
                </button>
              )}
            </div>

            <div className="gh-col-body">
              {!selectedGreenhouse ? (
                <div className="gh-empty-box">
                  <span className="gh-empty-icon">👈</span>
                  <p>Chọn một nhà kính ở cột bên trái để hiển thị các lồng kính.</p>
                </div>
              ) : !greenhouseCages.length ? (
                <div className="gh-empty-box">
                  <span className="gh-empty-icon">▦</span>
                  <p>Nhà kính này chưa có lồng kính nào.</p>
                  {isManagerOrHigher && (
                    <button
                      type="button"
                      className="gh-col-btn-add"
                      onClick={() => openModal("cage", { greenhouseId: selectedGreenhouse._id })}
                    >
                      + Tạo lồng kính đầu tiên
                    </button>
                  )}
                </div>
              ) : (
                greenhouseCages.map((cage) => {
                  const cageBedItems = beds.filter(
                    (b) => (b.cage?._id || b.cage) === cage._id
                  );
                  const plantedCount = cageBedItems.filter((b) => b.status === "planted").length;
                  const totalCount = cageBedItems.length;
                  const ratioPercent = totalCount ? Math.round((plantedCount / totalCount) * 100) : 0;
                  const totalArea = cageBedItems.reduce((acc, b) => acc + (Number(b.size) || 0), 0);
                  const isSelected = selectedCage?._id === cage._id;

                  return (
                    <div
                      key={cage._id}
                      className={`gh-cage-item ${isSelected ? "selected" : ""}`}
                      onClick={() => {
                        setSelectedCage(cage);
                        setSelectedBed(null);
                      }}
                    >
                      <div className="gh-cage-head">
                        <div className="gh-cage-title">
                          {cage.image ? (
                            <img src={cage.image} alt={cage.name} className="gh-cage-thumb" />
                          ) : (
                            <span className="gh-cage-icon">▦</span>
                          )}
                          <span className="gh-cage-name-text">{cage.name}</span>
                        </div>
                        {isManagerOrHigher && (
                          <div className="gh-card-quick-actions" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              className="gh-icon-btn gh-icon-btn-edit"
                              title="Chỉnh sửa lồng kính"
                              onClick={() => openEditModal("cage", cage)}
                            >
                              ✏️
                            </button>
                            <button
                              type="button"
                              className="gh-icon-btn gh-icon-btn-del"
                              title="Xóa lồng kính"
                              onClick={() => triggerDelete("cage", cage)}
                            >
                              🗑️
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="gh-cage-progress-wrap">
                        <div className="gh-cage-progress-info">
                          <span>Khai thác canh tác:</span>
                          <strong>{plantedCount}/{totalCount} luống ({ratioPercent}%)</strong>
                        </div>
                        <div className="gh-mini-progress-bar">
                          <div
                            className="gh-mini-progress-fill"
                            style={{ width: `${ratioPercent}%` }}
                          />
                        </div>
                      </div>

                      <div className="gh-cage-stats">
                        <span className="gh-cage-stat-item">
                          Diện tích: <strong>{totalArea} m²</strong>
                        </span>
                        <span className="gh-cage-stat-item">
                          Tổng luống: <strong>{totalCount}</strong>
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>

          {/* CỘT 3: LUỐNG ĐẤT & CÂY TRỒNG */}
          <section className="gh-column" style={{ minHeight: 450 }}>
            <div className="gh-col-header">
              <div className="gh-col-title-group" style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                {selectedCage?.image && (
                  <img
                    src={selectedCage.image}
                    alt={selectedCage.name}
                    style={{
                      width: "38px",
                      height: "38px",
                      borderRadius: "8px",
                      objectFit: "cover",
                      border: "1px solid #cbd5e1",
                      flexShrink: 0
                    }}
                  />
                )}
                <div>
                  <h3>▤ Danh Sách Luống Đất</h3>
                  <p>
                    {selectedCage
                      ? `${selectedCage.name} • ${cageBeds.length}/200 luống`
                      : "Chọn lồng kính để quản lý luống"}
                  </p>
                </div>
              </div>
              {selectedCage && isStaffOrHigher && (
                <button
                  type="button"
                  className="gh-col-btn-add"
                  disabled={cageBeds.length >= 200}
                  onClick={() => openModal("bed", { cageId: selectedCage._id })}
                  title={cageBeds.length >= 200 ? "Lồng kính này đã đạt giới hạn tối đa 200 luống" : "Thêm luống đất mới"}
                  style={cageBeds.length >= 200 ? { opacity: 0.6, cursor: "not-allowed" } : {}}
                >
                  {cageBeds.length >= 200 ? "Đầy 200/200" : "+ Luống Đất"}
                </button>
              )}
            </div>

            <div className="gh-col-body" style={{ padding: 18 }}>
              {!selectedCage ? (
                <div className="gh-empty-box" style={{ padding: "60px 20px" }}>
                  <span className="gh-empty-icon">▦</span>
                  <p>Vui lòng chọn một lồng kính ở cột giữa để quản lý danh sách luống đất và cây trồng.</p>
                </div>
              ) : !cageBeds.length ? (
                <div className="gh-empty-box" style={{ padding: "60px 20px" }}>
                  <span className="gh-empty-icon">🌱</span>
                  <p>Lồng kính này chưa có luống canh tác nào.</p>
                  {isStaffOrHigher && (
                    <button
                      type="button"
                      className="gh-btn-primary"
                      style={{ marginTop: 10 }}
                      onClick={() => openModal("bed", { cageId: selectedCage._id })}
                    >
                      + Tạo Luống Canh Tác Mới
                    </button>
                  )}
                </div>
              ) : (
                <div className="gh-beds-grid">
                  {cageBeds.map((bed) => {
                    const isSelected = selectedBed?._id === bed._id;
                    const st = getBedStatusInfo(bed.status);
                    const gr = getGrowthStatusInfo(bed.growthStatus, bed.status);
                    const pest = getPestStatusInfo(bed.pestStatus);
                    const activeCycle = bed.status === "planted" ? activeCyclesByBed[bed._id] : null;

                    return (
                      <div
                        key={bed._id}
                        className={`gh-bed-card ${isSelected ? "active-bed" : ""}`}
                        onClick={() => openBedDetail(bed)}
                        title="Nhấp để xem chi tiết & chỉnh sửa luống"
                      >
                        <div className="gh-bed-header">
                          <div>
                            <div className="gh-bed-name">
                              <span>▤</span> {bed.name}
                            </div>
                            <div style={{ display: "flex", gap: "6px", alignItems: "center", marginTop: "2px", flexWrap: "wrap" }}>
                              <span className="gh-bed-area">
                                Diện tích: <strong>{bed.size || 0} m²</strong>
                                {bed.length && bed.width ? ` (${bed.length}m × ${bed.width}m)` : ""}
                              </span>
                              <span
                                style={{
                                  fontSize: "11px",
                                  padding: "2px 6px",
                                  borderRadius: "6px",
                                  background: "#ecfdf5",
                                  color: "#047857",
                                  border: "1px solid #a7f3d0",
                                  fontWeight: "600",
                                }}
                                title="Loại đất canh tác"
                              >
                                🪴 {bed.soilType || "Loamy"}
                              </span>
                            </div>
                          </div>
                          <span
                            className="gh-status-pill"
                            style={{ background: st.bg, color: st.color, borderColor: st.border }}
                          >
                            {st.icon} {st.label}
                          </span>
                        </div>

                        {/* Active CropCycle / Crops in Bed */}
                        <div className="gh-bed-crops-section">
                          {bed.status === "under_renovation" ? (
                            <div style={{
                              background: "#fffbeb",
                              border: "1px dashed #f59e0b",
                              borderRadius: "8px",
                              padding: "8px 10px",
                              fontSize: "12px",
                              color: "#b45309"
                            }}>
                              <div style={{ fontWeight: 700, display: "flex", alignItems: "center", gap: "5px" }}>
                                <span>🚜</span> Đang cải tạo đất (0 cây)
                              </div>
                              <div style={{ fontSize: "11px", color: "#92400e", marginTop: "3px" }}>
                                Đất đang xử lý khử trùng & dinh dưỡng
                              </div>
                            </div>
                          ) : (
                            <>
                              {activeCycle && (
                                <div className="gh-active-cycle-box">
                                  <div className="gh-cycle-head">
                                    <span className="gh-cycle-chip-code">☵ {activeCycle.cycleCode}</span>
                                    <span className="gh-cycle-stage-tag">
                                      {GROWTH_STAGE_MAP[activeCycle.stage]?.icon || "🌱"} {CYCLE_STAGE_MAP[activeCycle.stage] || activeCycle.stage}
                                    </span>
                                  </div>
                                  <div className="gh-cycle-title">
                                    {activeCycle.name}
                                  </div>
                                  <div style={{ fontSize: "11.5px", color: "#065f46", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px" }}>
                                    <span>Giống vụ: <strong>🍃 {activeCycle.crop?.name || getCropName(activeCycle.crop)}</strong></span>
                                    {getBedPlantCount(bed, activeCycle) > 0 && (
                                      <span style={{ fontWeight: 700, color: "#047857", background: "#d1fae5", padding: "1px 6px", borderRadius: "4px" }}>
                                        🌾 {getBedPlantCount(bed, activeCycle)} cây
                                      </span>
                                    )}
                                  </div>
                                </div>
                              )}

                              {(() => {
                                const bedCropsList = getBedCrops(bed, activeCycle);
                                return (
                                  <>
                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: activeCycle ? "8px" : "0" }}>
                                      <span className="gh-section-label">Cây trồng ({bedCropsList.length}):</span>
                                      {bed.status === "empty" && isStaffOrHigher && (
                                        <Link
                                          to={`/crop-cycles?greenhouse=${selectedGreenhouse?._id || ""}&cage=${selectedCage?._id || ""}&bed=${bed._id}`}
                                          className="gh-quick-cycle-link"
                                          onClick={(e) => e.stopPropagation()}
                                          title="Tạo Vụ mùa mới cho luống này"
                                        >
                                          + Vụ Mùa
                                        </Link>
                                      )}
                                    </div>
                                    <div className="gh-crop-tags">
                                      {bedCropsList.length > 0 ? (
                                        bedCropsList.map((c) => (
                                          <span key={c._id || c.id || c} className="gh-crop-tag">
                                            🍃 {getCropName(c)}
                                          </span>
                                        ))
                                      ) : bed.status === "planted" ? (
                                        <span className="gh-crop-orphan-alert" title="Luống đánh dấu đang trồng nhưng chưa có giống cây hoặc vụ mùa">
                                          ⚠️ Chưa gán cây / vụ mùa
                                        </span>
                                      ) : (
                                        <span className="gh-crop-empty-text">Chưa gán loại cây</span>
                                      )}
                                    </div>
                                  </>
                                );
                              })()}
                            </>
                          )}
                        </div>

                        {/* Status indicators */}
                        <div className="gh-bed-health-indicators">
                          {bed.status === "planted" && (() => {
                            const bStageKey = (bed.growthStage && bed.growthStage !== "none" ? bed.growthStage : (activeCycle?.stage || "phat_trien"));
                            const bStageInfo = getGrowthStageInfo(bStageKey, bed.status);
                            return (
                              <span
                                className="gh-health-badge"
                                style={{ background: bStageInfo.bg, color: bStageInfo.color, borderColor: bStageInfo.border }}
                                title={`Giai đoạn: ${bStageInfo.label}`}
                              >
                                {bStageInfo.icon} {bStageInfo.label || bStageInfo.shortLabel}
                              </span>
                            );
                          })()}
                          {(() => {
                            const pCount = getBedPlantCount(bed, activeCycle);
                            if (pCount > 0 || bed.status === "planted") {
                              return (
                                <span
                                  className="gh-health-badge"
                                  style={{ background: "#f0fdf4", color: "#15803d", borderColor: "#86efac", fontWeight: "600" }}
                                  title={`Số cây đang trồng trên luống: ${pCount} cây${bed.maxPlantCapacity ? ` (Sức chứa tối đa: ${bed.maxPlantCapacity} cây)` : ""}`}
                                >
                                  🌾 {pCount} cây{bed.maxPlantCapacity ? ` / ${bed.maxPlantCapacity}` : ""}
                                </span>
                              );
                            }
                            return null;
                          })()}
                          <span
                            className="gh-health-badge"
                            style={{ background: gr.bg, color: gr.color, borderColor: gr.border }}
                            title="Tình trạng sinh trưởng"
                          >
                            {gr.icon} {gr.label}
                          </span>
                          <span
                            className="gh-health-badge"
                            style={{ background: pest.bg, color: pest.color, borderColor: pest.border }}
                            title="Tình trạng sâu bệnh"
                          >
                            {pest.icon} Sâu bệnh: {pest.label}
                          </span>
                        </div>

                        {/* Actions */}
                        <div className="gh-bed-actions" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            className="gh-btn-action gh-btn-view"
                            onClick={() => openBedDetail(bed)}
                            title="Xem chi tiết & sửa luống"
                          >
                            👁️ Chi tiết
                          </button>
                          {isStaffOrHigher && (
                            <button
                              type="button"
                              className="gh-btn-action gh-btn-edit"
                              onClick={() => openEditModal("bed", bed)}
                              title="Chỉnh sửa luống"
                            >
                              ✏️ Sửa
                            </button>
                          )}
                          {isStaffOrHigher && (
                            <button
                              type="button"
                              className="gh-btn-action gh-btn-assign"
                              onClick={() => {
                                setSelectedBed(bed);
                                openModal("assign");
                              }}
                              title="Gán cây trồng vào luống"
                            >
                              + Cây
                            </button>
                          )}
                          {bed.status === "empty" && isStaffOrHigher && (
                            <Link
                              to={`/crop-cycles?greenhouse=${selectedGreenhouse?._id || ""}&cage=${selectedCage?._id || ""}&bed=${bed._id}`}
                              className="gh-btn-action gh-btn-cycle"
                              title="Khởi tạo Vụ mùa mới cho luống này"
                              onClick={(e) => e.stopPropagation()}
                            >
                              + Vụ
                            </Link>
                          )}
                          {isManagerOrHigher && (
                            <button
                              type="button"
                              className="gh-btn-action gh-btn-delete"
                              onClick={() => triggerDelete("bed", bed)}
                              title="Xóa luống"
                            >
                              🗑
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </div>
      ) : activeTab === "facilities" ? (
        /* ═══════════════════════════════════════════════════════
           TAB 2: FACILITY CARDS SHOWCASE VIEW
           ═══════════════════════════════════════════════════════ */
        <div className="gh-facility-grid">
          {!filteredGreenhouses.length ? (
            <div className="gh-empty-box" style={{ gridColumn: "1 / -1" }}>
              <span className="gh-empty-icon">🏡</span>
              <p>{searchQuery ? "Không tìm thấy nhà kính nào phù hợp với từ khóa." : "Chưa có nhà kính nào được tạo."}</p>
              {isManagerOrHigher && !searchQuery && (
                <button
                  type="button"
                  className="gh-btn-primary"
                  onClick={() => openModal("greenhouse")}
                >
                  + Tạo Nhà Kính Đầu Tiên
                </button>
              )}
            </div>
          ) : (
            filteredGreenhouses.map((gh) => {
              const ghCages = cages.filter(
                (c) => (c.greenhouse?._id || c.greenhouse) === gh._id
              );
              const ghCageIds = ghCages.map((c) => c._id);
              const ghBeds = beds.filter((b) =>
                ghCageIds.includes(b.cage?._id || b.cage)
              );
              const ghPlanted = ghBeds.filter((b) => b.status === "planted").length;
              const registeredArea = gh.area != null && Number(gh.area) > 0 ? Number(gh.area).toLocaleString("vi-VN") : "—";
              const sup = gh.supervisor || (Array.isArray(gh.operator) ? gh.operator[0] : null);
              const supObj = typeof sup === "object" ? sup : users.find((u) => (u._id || u.id) === sup);

              return (
                <div key={gh._id} className="gh-facility-card">
                  <div className="gh-facility-img-box">
                    {gh.image ? (
                      <img src={gh.image} alt={gh.name} className="gh-facility-img" />
                    ) : (
                      <span className="gh-facility-placeholder">🏡</span>
                    )}
                    <span className="gh-facility-badge-stat">
                      Khai thác: {ghBeds.length ? Math.round((ghPlanted / ghBeds.length) * 100) : 0}%
                    </span>
                  </div>

                  <div className="gh-facility-content">
                    <div className="gh-facility-title-row">
                      <div style={{ width: "100%" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
                          <h3 className="gh-facility-title" style={{ margin: 0 }}>{gh.name}</h3>
                          {gh.status === "MAINTENANCE" ? (
                            <span className="gh-status-badge maintenance" title={`Lý do: ${gh.maintenanceReason || "Bảo dưỡng"}`}>
                              🟠 Đang bảo trì
                            </span>
                          ) : (
                            <span className="gh-status-badge active" title="Đang vận hành tốt">
                              🟢 Đang hoạt động
                            </span>
                          )}
                        </div>

                        {gh.status === "MAINTENANCE" && gh.maintenanceReason && (
                          <div style={{ fontSize: "12px", color: "#c2410c", background: "#fff7ed", padding: "4px 8px", borderRadius: "6px", marginBottom: "6px" }}>
                            🛠️ <em>{gh.maintenanceReason}</em>
                          </div>
                        )}

                        <div className="gh-facility-meta" style={{ display: "flex", alignItems: "center", gap: "6px", marginTop: "4px" }}>
                          {supObj?.name ? (
                            <>
                              {supObj.avatar ? (
                                <img src={supObj.avatar} alt={supObj.name} style={{ width: 22, height: 22, borderRadius: "50%", objectFit: "cover" }} />
                              ) : (
                                <span style={{ width: 22, height: 22, borderRadius: "50%", background: "#10b981", color: "#fff", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: "11px", fontWeight: "bold" }}>
                                  {supObj.name.charAt(0).toUpperCase()}
                                </span>
                              )}
                              <span>Phụ trách: <strong>{supObj.name}</strong></span>
                            </>
                          ) : (
                            <span style={{ color: "#94a3b8" }}>Phụ trách: <em>Chưa phân công</em></span>
                          )}
                        </div>

                        {gh.address && (
                          <div style={{ fontSize: "12px", color: "#64748b", marginTop: "4px", display: "flex", alignItems: "center", gap: "4px" }}>
                            <span>📍</span> <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{gh.address}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="gh-facility-stats-strip">
                      <div>
                        <div className="gh-strip-num">{ghCages.length}</div>
                        <div className="gh-strip-label">Lồng màng</div>
                      </div>
                      <div>
                        <div className="gh-strip-num">{ghBeds.length}</div>
                        <div className="gh-strip-label">Luống đất</div>
                      </div>
                      <div>
                        <div className="gh-strip-num">{registeredArea} m²</div>
                        <div className="gh-strip-label">Diện tích</div>
                      </div>
                    </div>

                    <div className="gh-facility-footer">
                      <button
                        type="button"
                        className="gh-btn-primary"
                        style={{ flex: 1, justifyContent: "center" }}
                        onClick={() => {
                          setSelectedGreenhouse(gh);
                          setActiveTab("explorer");
                        }}
                      >
                        Khám phá Cấu trúc ➔
                      </button>
                      {isManagerOrHigher && (
                        <>
                          <button
                            type="button"
                            className="gh-btn-action"
                            onClick={() => handleToggleMaintenance(gh)}
                            title={gh.status === "MAINTENANCE" ? "Kích hoạt lại nhà kính" : "Chuyển sang bảo trì"}
                            style={{
                              borderColor: gh.status === "MAINTENANCE" ? "#bbf7d0" : "#fed7aa",
                              color: gh.status === "MAINTENANCE" ? "#15803d" : "#c2410c",
                              fontWeight: 600,
                            }}
                          >
                            {gh.status === "MAINTENANCE" ? "🟢 Mở lại" : "🟠 Bảo trì"}
                          </button>
                          <button
                            type="button"
                            className="gh-btn-action"
                            onClick={() => openEditModal("greenhouse", gh)}
                            title="Chỉnh sửa nhà kính"
                          >
                            ✏️ Sửa
                          </button>
                          <button
                            type="button"
                            className="gh-btn-action gh-btn-delete"
                            onClick={() => triggerDelete("greenhouse", gh)}
                            title="Xóa nhà kính"
                          >
                            🗑 Xóa
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : (
        /* ═══════════════════════════════════════════════════════
           TAB 3: ALL BEDS MATRIX VIEW
           ═══════════════════════════════════════════════════════ */
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {/* Status Filter buttons */}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: "#64748b" }}>
              Lọc theo trạng thái:
            </span>
            {[
              { id: "all", label: "Tất cả luống" },
              { id: "planted", label: "🟢 Đang trồng" },
              { id: "empty", label: "⚪ Luống trống" },
              { id: "harvested", label: "🟡 Đã thu hoạch" },
              { id: "under_renovation", label: "🟠 Đang cải tạo" },
            ].map((st) => (
              <button
                key={st.id}
                type="button"
                className={`gh-tab-btn ${bedStatusFilter === st.id ? "active" : ""}`}
                style={{ background: bedStatusFilter === st.id ? "#10b981" : "#ffffff", color: bedStatusFilter === st.id ? "#fff" : "#475569" }}
                onClick={() => setBedStatusFilter(st.id)}
              >
                {st.label}
              </button>
            ))}
          </div>

          <div className="gh-beds-grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))" }}>
            {!filteredAllBeds.length ? (
              <div className="gh-empty-box" style={{ gridColumn: "1 / -1" }}>
                <span className="gh-empty-icon">🔍</span>
                <p>Không tìm thấy luống đất nào phù hợp với bộ lọc.</p>
              </div>
            ) : (
              filteredAllBeds.map((bed) => {
                const parentCage = cages.find(
                  (c) => c._id === (bed.cage?._id || bed.cage)
                );
                const parentGH = greenhouses.find(
                  (gh) => gh._id === (parentCage?.greenhouse?._id || parentCage?.greenhouse)
                );

                const st = getBedStatusInfo(bed.status);
                const gr = getGrowthStatusInfo(bed.growthStatus, bed.status);
                const pest = getPestStatusInfo(bed.pestStatus);
                const activeCycle = bed.status === "planted" ? activeCyclesByBed[bed._id] : null;

                return (
                  <div
                    key={bed._id}
                    className="gh-bed-card"
                    onClick={() => openBedDetail(bed)}
                    title="Nhấp để xem chi tiết & chỉnh sửa luống"
                  >
                    <div className="gh-bed-header">
                      <div>
                        <div className="gh-bed-name">
                          <span>▤</span> {bed.name}
                        </div>
                        <span className="gh-bed-area">
                          {parentGH?.name || "Nhà kính"} › {parentCage?.name || "Lồng kính"}
                        </span>
                      </div>
                      <span
                        className="gh-status-pill"
                        style={{ background: st.bg, color: st.color, borderColor: st.border }}
                      >
                        {st.icon} {st.label}
                      </span>
                    </div>

                    {/* Active CropCycle / Crops in Bed */}
                    <div className="gh-bed-crops-section">
                      {bed.status === "under_renovation" ? (
                        <div style={{
                          background: "#fffbeb",
                          border: "1px dashed #f59e0b",
                          borderRadius: "8px",
                          padding: "8px 10px",
                          fontSize: "12px",
                          color: "#b45309"
                        }}>
                          <div style={{ fontWeight: 700, display: "flex", alignItems: "center", gap: "5px" }}>
                            <span>🚜</span> Đang cải tạo đất (0 cây)
                          </div>
                          <div style={{ fontSize: "11px", color: "#92400e", marginTop: "3px" }}>
                            Đất đang xử lý khử trùng & dinh dưỡng
                          </div>
                        </div>
                      ) : (
                        <>
                          {activeCycle && (
                            <div className="gh-active-cycle-box">
                              <div className="gh-cycle-head">
                                <span className="gh-cycle-chip-code">☵ {activeCycle.cycleCode}</span>
                                <span className="gh-cycle-stage-tag">
                                  {GROWTH_STAGE_MAP[activeCycle.stage]?.icon || "🌱"} {CYCLE_STAGE_MAP[activeCycle.stage] || activeCycle.stage}
                                </span>
                              </div>
                              <div className="gh-cycle-title">
                                {activeCycle.name}
                              </div>
                              <div style={{ fontSize: "11.5px", color: "#065f46", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px" }}>
                                <span>Giống vụ: <strong>🍃 {activeCycle.crop?.name || getCropName(activeCycle.crop)}</strong></span>
                                {getBedPlantCount(bed, activeCycle) > 0 && (
                                  <span style={{ fontWeight: 700, color: "#047857", background: "#d1fae5", padding: "1px 6px", borderRadius: "4px" }}>
                                    🌾 {getBedPlantCount(bed, activeCycle)} cây
                                  </span>
                                )}
                              </div>
                              {Array.isArray(activeCycle.allocations) && activeCycle.allocations.length > 1 && (() => {
                                const thisAlloc = activeCycle.allocations.find((a) => (a.bed?._id || a.bed || a.bedId) === bed._id);
                                return thisAlloc ? (
                                  <div style={{ fontSize: "11px", color: "#047857", fontWeight: 600, marginTop: "3px" }}>
                                    🌿 Phân bổ vụ: {thisAlloc.allocatedQuantity} cây {thisAlloc.isPrimary ? "⭐" : ""}
                                  </div>
                                ) : null;
                              })()}
                            </div>
                          )}

                          {(() => {
                            const bedCropsList = getBedCrops(bed, activeCycle);
                            return (
                              <>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: activeCycle ? "8px" : "0" }}>
                                  <span className="gh-section-label">
                                    Cây trồng ({bedCropsList.length}):
                                  </span>
                                  {bed.status === "empty" && isStaffOrHigher && (
                                    <Link
                                      to={`/crop-cycles?greenhouse=${parentGH?._id || ""}&cage=${parentCage?._id || ""}&bed=${bed._id}`}
                                      className="gh-quick-cycle-link"
                                      onClick={(e) => e.stopPropagation()}
                                      title="Tạo Vụ mùa mới cho luống này"
                                    >
                                      + Vụ Mùa
                                    </Link>
                                  )}
                                </div>
                                <div className="gh-crop-tags">
                                  {bedCropsList.length > 0 ? (
                                    bedCropsList.map((c) => (
                                      <span key={c._id || c.id || c} className="gh-crop-tag">
                                        🍃 {getCropName(c)}
                                      </span>
                                    ))
                                  ) : bed.status === "planted" ? (
                                    <span className="gh-crop-orphan-alert" title="Luống đánh dấu đang trồng nhưng chưa có giống cây hoặc vụ mùa">
                                      ⚠️ Chưa gán cây / vụ mùa
                                    </span>
                                  ) : (
                                    <span className="gh-crop-empty-text">Chưa gán loại cây</span>
                                  )}
                                </div>
                              </>
                            );
                          })()}
                        </>
                      )}
                    </div>

                    <div className="gh-bed-health-indicators">
                      {bed.status === "planted" && (() => {
                        const bStageKey = (bed.growthStage && bed.growthStage !== "none" ? bed.growthStage : (activeCycle?.stage || "phat_trien"));
                        const bStageInfo = getGrowthStageInfo(bStageKey, bed.status);
                        return (
                          <span
                            className="gh-health-badge"
                            style={{ background: bStageInfo.bg, color: bStageInfo.color, borderColor: bStageInfo.border }}
                            title={`Giai đoạn: ${bStageInfo.label}`}
                          >
                            {bStageInfo.icon} {bStageInfo.label || bStageInfo.shortLabel}
                          </span>
                        );
                      })()}
                      {(() => {
                        const pCount = getBedPlantCount(bed, activeCycle);
                        if (pCount > 0 || bed.status === "planted") {
                          return (
                            <span
                              className="gh-health-badge"
                              style={{ background: "#f0fdf4", color: "#15803d", borderColor: "#86efac", fontWeight: "600" }}
                              title={`Số cây đang trồng trên luống: ${pCount} cây${bed.maxPlantCapacity ? ` (Sức chứa tối đa: ${bed.maxPlantCapacity} cây)` : ""}`}
                            >
                              🌾 {pCount} cây{bed.maxPlantCapacity ? ` / ${bed.maxPlantCapacity}` : ""}
                            </span>
                          );
                        }
                        return null;
                      })()}
                      <span
                        className="gh-health-badge"
                        style={{ background: gr.bg, color: gr.color, borderColor: gr.border }}
                        title="Tình trạng sinh trưởng"
                      >
                        {gr.icon} {gr.label}
                      </span>
                      <span
                        className="gh-health-badge"
                        style={{ background: pest.bg, color: pest.color, borderColor: pest.border }}
                        title="Tình trạng sâu bệnh"
                      >
                        {pest.icon} Sâu bệnh: {pest.label}
                      </span>
                    </div>

                    <div className="gh-bed-actions" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="gh-btn-action gh-btn-view"
                        onClick={() => openBedDetail(bed)}
                        title="Xem chi tiết & sửa luống"
                      >
                        👁️ Chi tiết
                      </button>
                      {isStaffOrHigher && (
                        <button
                          type="button"
                          className="gh-btn-action gh-btn-edit"
                          onClick={() => openEditModal("bed", bed)}
                          title="Chỉnh sửa luống"
                        >
                          ✏️ Sửa
                        </button>
                      )}
                      {isStaffOrHigher && (
                        <button
                          type="button"
                          className="gh-btn-action gh-btn-assign"
                          onClick={() => {
                            setSelectedBed(bed);
                            openModal("assign");
                          }}
                          title="Gán cây"
                        >
                          + Cây
                        </button>
                      )}
                      {bed.status === "empty" && isStaffOrHigher && (
                        <Link
                          to={`/crop-cycles?greenhouse=${parentGH?._id || ""}&cage=${parentCage?._id || ""}&bed=${bed._id}`}
                          className="gh-btn-action gh-btn-cycle"
                          title="Khởi tạo Vụ mùa cho luống này"
                          onClick={(e) => e.stopPropagation()}
                        >
                          + Vụ
                        </Link>
                      )}
                      {isManagerOrHigher && (
                        <button
                          type="button"
                          className="gh-btn-action gh-btn-delete"
                          onClick={() => triggerDelete("bed", bed)}
                          title="Xóa luống"
                        >
                          🗑
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════
         MODAL DIALOG POPUPS
         ═══════════════════════════════════════════════════════ */}
      {modalType && (
        <div className="gh-modal-backdrop" onClick={closeModal}>
          <div
            className={`gh-modal-card ${modalType === "bed_detail" ? "gh-bed-detail-modal-card" : ""}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="gh-modal-header">
              <h3 className="gh-modal-title">
                {modalType === "greenhouse" && "🏡 Tạo Nhà Kính Mới"}
                {modalType === "edit_greenhouse" && `✏️ Chỉnh Sửa: ${editTarget?.item?.name}`}
                {modalType === "cage" && "▦ Tạo Lồng Kính / Nhà Màng Mới"}
                {modalType === "edit_cage" && `✏️ Chỉnh Sửa: ${editTarget?.item?.name}`}
                {modalType === "bed" && "▤ Tạo Luống Canh Tác Mới"}
                {modalType === "edit_bed" && `✏️ Chỉnh Sửa: ${editTarget?.item?.name}`}
                {modalType === "crop" && "🍃 Thêm Loại Cây Mới"}
                {modalType === "assign" && `🌱 Gán Cây Trồng vào ${selectedBed?.name || "Luống"}`}
                {modalType === "delete" && "⚠️ Xác Nhận Xóa Dữ Liệu"}
                {modalType === "bed_detail" && `🌿 Chi Tiết & Quản Lý Luống: ${detailBed?.name}`}
              </h3>
              <button type="button" className="gh-modal-close-btn" onClick={closeModal}>
                ✕
              </button>
            </div>

            {/* Bed detail fixed tabs */}
            {modalType === "bed_detail" && detailBed && (
              <div className="gh-detail-tabs">
                <button
                  type="button"
                  className={`gh-detail-tab-btn ${detailTab === "view" ? "active" : ""}`}
                  onClick={() => setDetailTab("view")}
                >
                  👁️ Xem Chi Tiết
                </button>
                <button
                  type="button"
                  className={`gh-detail-tab-btn ${detailTab === "edit" ? "active" : ""}`}
                  onClick={switchToEditTab}
                >
                  ✏️ Chỉnh Sửa Luống
                </button>
              </div>
            )}

            {/* BED DETAIL MODAL */}
            {modalType === "bed_detail" && detailBed ? (() => {
              const bedId = detailBed._id || detailBed.id;
              const activeCycle = detailBed.status === "planted" ? activeCyclesByBed[bedId] : null;
              const canBePlanted = Boolean(
                (detailTab === "edit" ? (editBedForm.crops && editBedForm.crops.length > 0) : (detailBed.crops && detailBed.crops.length > 0)) || activeCyclesByBed[bedId]
              );
              const parentCage = cages.find(
                (c) => (c._id || c.id) === (detailBed.cage?._id || detailBed.cage?.id || detailBed.cage)
              );
              const parentGH = greenhouses.find(
                (gh) => (gh._id || gh.id) === (parentCage?.greenhouse?._id || parentCage?.greenhouse?.id || parentCage?.greenhouse)
              );
              const st = getBedStatusInfo(detailBed.status);
              const gr = getGrowthStatusInfo(detailBed.growthStatus, detailBed.status);
              const pest = getPestStatusInfo(detailBed.pestStatus);
              const currentStageKey = (detailBed.growthStage && detailBed.growthStage !== "none" ? detailBed.growthStage : (activeCycle?.stage || (detailBed.status === "planted" ? "phat_trien" : "none")));
              const stageInfo = getGrowthStageInfo(currentStageKey, detailBed.status);
              const currentPlantCount = getBedPlantCount(detailBed, activeCycle);
              const cycleBedQty = getCycleBedQuantity(activeCycle, detailBed);
              const bedCropsList = getBedCrops(detailBed, activeCycle);
              const isSingleCropMismatch = Boolean(
                activeCycle &&
                cycleBedQty > 0 &&
                bedCropsList.length <= 1 &&
                currentPlantCount > cycleBedQty
              );

              return (
                <div className="gh-bed-detail-body">
                  {detailTab === "view" ? (
                    <div className="gh-detail-view-content">
                      {/* Location breadcrumb */}
                      <div className="gh-detail-location-bar">
                        <span>🏡 {parentGH?.name || "Nhà Kính"}</span>
                        <span className="gh-sep">›</span>
                        <span>▦ {parentCage?.name || "Lồng Kính"}</span>
                        <span className="gh-sep">›</span>
                        <strong>▤ {detailBed.name}</strong>
                      </div>

                          <div className="gh-detail-hero">
                            <div className="gh-detail-hero-media">
                              {detailBed.image ? (
                                <img
                                  src={detailBed.image}
                                  alt={detailBed.name}
                                  className="gh-detail-bed-img"
                                />
                              ) : (
                                <div className="gh-detail-bed-img-placeholder">🌱</div>
                              )}
                            </div>
                            <div className="gh-detail-hero-info">
                              <div className="gh-detail-title-row">
                                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                                  <h2 className="gh-detail-bed-title">{detailBed.name}</h2>
                                  <span style={{
                                    fontSize: "12px",
                                    fontWeight: "800",
                                    color: "#0f766e",
                                    background: "#ccfbf1",
                                    border: "1px solid #99f6e4",
                                    padding: "2px 8px",
                                    borderRadius: "6px"
                                  }}>
                                    {detailBed.bedCode || `BED-${String(detailBed._id || detailBed.id).slice(-6).toUpperCase()}`}
                                  </span>
                                </div>
                                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                                  <span
                                    className="gh-status-pill"
                                    style={{
                                      background: st.bg,
                                      color: st.color,
                                      borderColor: st.border,
                                      fontSize: 13,
                                      padding: "4px 12px",
                                    }}
                                  >
                                    {st.icon} {st.label}
                                  </span>
                                  {detailBed.status === "planted" && (
                                    <span
                                      className="gh-status-pill"
                                      style={{
                                        background: stageInfo.bg,
                                        color: stageInfo.color,
                                        borderColor: stageInfo.border,
                                        fontSize: 13,
                                        padding: "4px 12px",
                                      }}
                                      title="Giai đoạn phát triển cây trồng"
                                    >
                                      {stageInfo.icon} Giai đoạn: {stageInfo.label}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <p className="gh-detail-intro">
                                Luống canh tác chuẩn quy trình kỹ thuật.
                                {detailBed.length && detailBed.width && (
                                  <span> Quy cách: <strong>{detailBed.length}m × {detailBed.width}m</strong> • </span>
                                )}
                                Diện tích <strong>{detailBed.size || 0} m²</strong>
                                {detailBed.height && <span> • Cao: <strong>{detailBed.height} cm</strong></span>}
                                {detailBed.maxPlantCapacity && <span> • Sức chứa thiết kế: <strong>{detailBed.maxPlantCapacity} cây</strong></span>}
                                {currentPlantCount > 0 && <span> • Đang trồng: <strong style={{ color: "#16a34a" }}>{currentPlantCount} cây</strong></span>}
                                .
                              </p>
                              <div style={{
                                display: "flex",
                                flexWrap: "wrap",
                                gap: "10px",
                                fontSize: "12px",
                                background: "#ffffff",
                                padding: "8px 12px",
                                borderRadius: "8px",
                                border: "1px solid #e2e8f0",
                                marginTop: "6px",
                                color: "#475569"
                              }}>
                                <span>🪴 <strong>Loại đất:</strong> {detailBed.soilType || "Loamy"}</span>
                                <span style={{ color: "#cbd5e1" }}>•</span>
                                <span>🧪 <strong>Giá thể:</strong> {detailBed.substrateType || "Đất thịt màu mỡ"} (pH {detailBed.targetPh || "6.5"})</span>
                                <span style={{ color: "#cbd5e1" }}>•</span>
                                <span>💧 <strong>Tưới:</strong> {detailBed.irrigationType || "Tưới nhỏ giọt"}</span>
                                <span style={{ color: "#cbd5e1" }}>•</span>
                                <span>🌾 <strong>Số cây đang trồng:</strong> <strong style={{ color: currentPlantCount > 0 ? (isSingleCropMismatch ? "#dc2626" : "#16a34a") : "#64748b" }}>{currentPlantCount > 0 ? `${currentPlantCount} cây` : "Chưa có"}</strong></span>
                              </div>
                            </div>
                          </div>

                          {/* Stats Grid */}
                          <div className="gh-detail-stats-grid">
                            <div className="gh-detail-stat-card">
                              <span className="gh-stat-card-label">🌾 Số Cây Đang Trồng</span>
                              <div
                                className="gh-detail-stat-card-value"
                                style={{ color: currentPlantCount > 0 ? (isSingleCropMismatch ? "#dc2626" : "#16a34a") : "#64748b" }}
                              >
                                {currentPlantCount > 0 ? `${currentPlantCount} cây` : "0 cây"}
                              </div>
                              <span className="gh-stat-card-hint">
                                {isSingleCropMismatch ? (
                                  <span style={{ color: "#dc2626", fontWeight: "600" }}>
                                    ⚠️ Lệch Vụ mùa ({cycleBedQty} cây)
                                  </span>
                                ) : detailBed.maxPlantCapacity ? (
                                  `Sức chứa: ${detailBed.maxPlantCapacity} cây (${currentPlantCount > 0 ? Math.round((currentPlantCount / detailBed.maxPlantCapacity) * 100) : 0}%)`
                                ) : (detailBed.size && currentPlantCount > 0 ? (
                                  `Mật độ: ${(currentPlantCount / detailBed.size).toFixed(1)} cây/m²`
                                ) : (
                                  "Số cây thực tế trên luống"
                                ))}
                              </span>
                            </div>

                            <div className="gh-detail-stat-card">
                              <span className="gh-stat-card-label">🌱 Giai Đoạn Phát Triển</span>
                              <div
                                className="gh-detail-stat-card-value"
                                style={{ color: stageInfo.color }}
                              >
                                {stageInfo.icon} {stageInfo.label}
                              </div>
                              <span className="gh-stat-card-hint">
                                {activeCycle ? "Đồng bộ theo Vụ Mùa" : "Thời kỳ sinh trưởng hiện tại"}
                              </span>
                            </div>

                            <div className="gh-detail-stat-card">
                              <span className="gh-stat-card-label">🌿 Sức Khỏe Sinh Trưởng</span>
                              <div
                                className="gh-detail-stat-card-value"
                                style={{ color: gr.color }}
                              >
                                {gr.icon} {gr.label}
                              </div>
                              <span className="gh-stat-card-hint">Tình trạng dinh dưỡng & phát triển</span>
                            </div>

                            <div className="gh-detail-stat-card">
                              <span className="gh-stat-card-label">🐛 Sâu Bệnh</span>
                              <div
                                className="gh-detail-stat-card-value"
                                style={{ color: pest.color }}
                              >
                                {pest.icon} {pest.label}
                              </div>
                              <span className="gh-stat-card-hint">Theo dõi sâu hại & dịch bệnh</span>
                            </div>

                            <div className="gh-detail-stat-card">
                              <span className="gh-stat-card-label">📏 Quy Cách & Diện Tích</span>
                              <div className="gh-stat-card-value" style={{ color: "#0f172a" }}>
                                {detailBed.size || 0} m²
                              </div>
                              <span className="gh-stat-card-hint">
                                {detailBed.length && detailBed.width ? `${detailBed.length}m × ${detailBed.width}m` : "Quy mô bề mặt luống đất"}
                              </span>
                            </div>
                          </div>

                          {/* Cảnh báo thông minh nếu số cây luống vượt quá số cây vụ mùa khi chỉ có 1 giống cây */}
                          {isSingleCropMismatch && (
                            <div style={{
                              margin: "12px 0",
                              padding: "10px 14px",
                              background: "#fff1f2",
                              border: "1px solid #fecaca",
                              borderRadius: "8px",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: "10px",
                              color: "#b91c1c",
                              fontSize: "13px"
                            }}>
                              <div>
                                <strong>⚠️ Cảnh báo lệch số lượng cây:</strong> Luống đang ghi nhận <strong>{currentPlantCount} cây</strong> nhưng Vụ mùa <strong>"{activeCycle.name}"</strong> chỉ gieo trồng <strong>{cycleBedQty} {activeCycle.crop?.name || getCropName(activeCycle.crop)}</strong> (Luống chưa khai báo giống cây trồng xen).
                              </div>
                              {isStaffOrHigher && (
                                <button
                                  type="button"
                                  className="gh-btn-primary"
                                  style={{ background: "#dc2626", fontSize: "12px", whiteSpace: "nowrap", padding: "6px 12px" }}
                                  onClick={switchToEditTab}
                                >
                                  ✏️ Điều Chỉnh Lại
                                </button>
                              )}
                            </div>
                          )}

                          {/* Under Renovation Banner */}
                          {detailBed.status === "under_renovation" && (
                            <div style={{
                              background: "#fffbeb",
                              border: "1px solid #fde68a",
                              borderRadius: "10px",
                              padding: "16px",
                              marginBottom: "16px",
                              display: "flex",
                              flexDirection: "column",
                              gap: "10px"
                            }}>
                              <div style={{ display: "flex", alignItems: "flex-start", gap: "12px" }}>
                                <span style={{ fontSize: "28px", lineHeight: 1 }}>🚜</span>
                                <div style={{ flex: 1 }}>
                                  <h4 style={{ margin: 0, color: "#92400e", fontSize: "15px", fontWeight: "700" }}>
                                    Luống đang trong quy trình Cải tạo đất
                                  </h4>
                                  <p style={{ margin: "4px 0 0", color: "#b45309", fontSize: "13px", lineHeight: "1.5" }}>
                                    Vụ mùa trước đã kết thúc hoặc hủy bỏ. Toàn bộ cây trồng đã được dọn sạch khỏi luống (0 cây). Đất đang được xử lý phơi ải, bón vôi khử trùng hoặc bổ sung dinh dưỡng để sẵn sàng cho vụ mùa kế tiếp.
                                  </p>
                                </div>
                              </div>
                              {isStaffOrHigher && (
                                <div style={{ display: "flex", gap: "10px", marginTop: "4px", paddingLeft: "40px" }}>
                                  <button
                                    type="button"
                                    className="gh-btn-primary"
                                    style={{ background: "#d97706", fontSize: "12.5px", padding: "7px 14px" }}
                                    onClick={() => handleQuickResetEmpty(detailBed._id || detailBed.id)}
                                    disabled={saving}
                                  >
                                    ✅ Hoàn tất cải tạo đất → Chuyển sang &quot;Luống trống&quot;
                                  </button>
                                </div>
                              )}
                            </div>
                          )}

                          {/* Active Crop Cycle Card */}
                          {activeCycle ? (
                            <div className="gh-detail-cycle-card">
                              <div className="gh-detail-cycle-header">
                                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                                  <span className="gh-cycle-chip-code">☵ {activeCycle.cycleCode}</span>
                                  <strong style={{ fontSize: "14px", color: "#166534" }}>{activeCycle.name}</strong>
                                </div>
                                <Link to="/crop-cycles" className="gh-quick-cycle-link" onClick={closeModal}>
                                  Xem Vụ Mùa →
                                </Link>
                              </div>
                              <div className="gh-detail-cycle-grid">
                                <div className="gh-detail-cycle-stat">
                                  <span>Giai đoạn sinh trưởng:</span>
                                  <strong>{GROWTH_STAGE_MAP[activeCycle.stage]?.icon || "🌱"} {CYCLE_STAGE_MAP[activeCycle.stage] || activeCycle.stage}</strong>
                                </div>
                                <div className="gh-detail-cycle-stat">
                                  <span>Trạng thái vụ:</span>
                                  <strong>{activeCycle.status === "ACTIVE" ? "🟢 Đang trồng" : activeCycle.status}</strong>
                                </div>
                                <div className="gh-detail-cycle-stat">
                                  <span>Số cây vụ này:</span>
                                  <strong style={{ color: "#166534" }}>🌾 {cycleBedQty > 0 ? `${cycleBedQty} cây` : (currentPlantCount > 0 ? `${currentPlantCount} cây` : "Chưa phân bổ")}</strong>
                                </div>
                                <div className="gh-detail-cycle-stat">
                                  <span>Sản lượng dự kiến:</span>
                                  <strong>{activeCycle.targetYield || 0} {activeCycle.yieldUnit || "kg"}</strong>
                                </div>
                                <div className="gh-detail-cycle-stat">
                                  <span>Giống cây:</span>
                                  <strong>🍃 {activeCycle.crop?.name || getCropName(activeCycle.crop)}</strong>
                                </div>
                              </div>
                            </div>
                          ) : detailBed.status === "planted" && (!detailBed.crops || detailBed.crops.length === 0) ? (
                            <div className="gh-inconsistency-banner">
                              <div className="gh-inconsistency-title">⚠️ Dữ liệu chưa đồng bộ</div>
                              <p>Luống đang ở trạng thái &quot;Đang trồng&quot; nhưng chưa được gán loại cây hoặc chưa liên kết với Vụ mùa nào. Vui lòng chuyển sang tab &quot;Chỉnh sửa luống&quot; để cập nhật thông tin.</p>
                              <div style={{ display: "flex", gap: "8px", marginTop: "10px", flexWrap: "wrap" }}>
                                {isStaffOrHigher && (
                                  <button
                                    type="button"
                                    className="gh-btn-primary"
                                    style={{ fontSize: 12, padding: "5px 12px" }}
                                    onClick={switchToEditTab}
                                  >
                                    ✏️ Chuyển Sang Chỉnh Sửa Luống
                                  </button>
                                )}
                                <Link
                                  to={`/crop-cycles?greenhouse=${parentGH?._id || ""}&cage=${parentCage?._id || ""}&bed=${detailBed._id}`}
                                  className="gh-btn-primary"
                                  style={{ background: "#059669", fontSize: 12, padding: "5px 12px", textDecoration: "none" }}
                                  onClick={closeModal}
                                >
                                  ☵ Lập Vụ Mùa
                                </Link>
                              </div>
                            </div>
                          ) : null}

                          {/* Crops Section */}
                          {(() => {
                            const detailCropsList = getBedCrops(detailBed, activeCycle);
                            return (
                              <div className="gh-detail-crops-block">
                                <div className="gh-detail-section-head">
                                  <h4>🍃 Cây Trồng Đang Canh Tác ({detailCropsList.length})</h4>
                                  <span style={{ fontSize: "12px", color: "#64748b" }}>
                                    (Chế độ xem • Chuyển sang tab Chỉnh sửa để thêm/bớt cây)
                                  </span>
                                </div>

                                {!detailCropsList.length ? (
                                  <div className="gh-detail-crops-empty">
                                    <span>{detailBed.status === "under_renovation" ? "🚜" : "🌾"}</span>
                                    <p>
                                      {detailBed.status === "under_renovation"
                                        ? "Luống đang trong quy trình cải tạo đất. Toàn bộ cây vụ trước đã được dọn sạch."
                                        : "Chưa có giống cây nào được gán vào luống này."}
                                    </p>
                                    {isStaffOrHigher && detailBed.status !== "under_renovation" && (
                                      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", justifyContent: "center" }}>
                                        <button
                                          type="button"
                                          className="gh-btn-primary"
                                          style={{ fontSize: 12 }}
                                          onClick={switchToEditTab}
                                        >
                                          ✏️ Chỉnh Sửa Luống Để Gán Cây
                                        </button>
                                        <Link
                                          to={`/crop-cycles?greenhouse=${parentGH?._id || ""}&cage=${parentCage?._id || ""}&bed=${detailBed._id}`}
                                          className="gh-btn-primary"
                                          style={{ background: "#059669", fontSize: 12, textDecoration: "none" }}
                                          onClick={closeModal}
                                        >
                                          ☵ Lập Vụ Mùa Cho Luống Này
                                        </Link>
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  <div className="gh-detail-crops-grid">
                                    {detailCropsList.map((cropRef) => {
                                      const cid = cropRef?._id || cropRef?.id || cropRef;
                                      const cropObj = crops.find((c) => c._id === cid || c.id === cid) || (typeof cropRef === 'object' ? cropRef : null);
                                      const cropName = cropObj?.name || getCropName(cropRef);
                                      const isFromCycle = Boolean(activeCycle?.crop && ((activeCycle.crop?._id || activeCycle.crop?.id || activeCycle.crop) === cid));
                                      return (
                                        <div key={cid} className="gh-crop-detail-chip">
                                          <div className="gh-crop-chip-icon">🍃</div>
                                          <div className="gh-crop-chip-info">
                                            <strong className="gh-crop-chip-name">
                                              {cropName}
                                            </strong>
                                            <span className="gh-crop-chip-sub">
                                              Chu kỳ: {cropObj?.harvestTime || 60} ngày • {cropObj?.soilType || "Đất thịt"}
                                              {isFromCycle && <span style={{ color: "#059669", marginLeft: "4px", fontWeight: "600" }}>(Theo Vụ Mùa)</span>}
                                            </span>
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            );
                          })()}

                          {/* Bottom Action Links */}
                          <div className="gh-detail-quick-links">
                            {isStaffOrHigher && (
                              <button
                                type="button"
                                className="gh-btn-detail-action gh-btn-detail-edit"
                                onClick={switchToEditTab}
                              >
                                ✏️ Chỉnh Sửa Luống Này
                              </button>
                            )}
                            <button
                              type="button"
                              className="gh-btn-detail-action"
                              style={{ color: "#059669", fontWeight: 600 }}
                              onClick={() => setQrModalBed(detailBed)}
                            >
                              📷 In Tem Mã QR
                            </button>
                            <Link
                              to="/crop-cycles"
                              className="gh-btn-detail-action"
                              onClick={closeModal}
                            >
                              ☵ Quản Lý Vụ Mùa
                            </Link>
                            <Link
                              to="/care"
                              className="gh-btn-detail-action"
                              onClick={closeModal}
                            >
                              💧 Nhật Ký Chăm Sóc
                            </Link>
                          </div>
                    </div>
                  ) : (
                  /* TAB 2: INLINE EDIT FORM INSIDE DETAIL MODAL */
                  <form className="gh-detail-edit-form" onSubmit={handleSaveBedDetail}>
                    
                    {/* KHỐI 1: QUY CÁCH VẬT LÝ & VỊ TRÍ LỒNG */}
                    <div className="gh-edit-section-card">
                      <div className="gh-edit-section-title">
                        <span>📐</span> Khối 1: Quy Cách Vật Lý & Vị Trí Lồng
                      </div>

                      <div className="gh-edit-grid-2">
                        <div className="gh-form-group">
                          <label className="gh-form-label">Tên Luống Canh Tác *</label>
                          <input
                            type="text"
                            name="name"
                            value={editBedForm.name}
                            onChange={(e) =>
                              setEditBedForm((prev) => ({ ...prev, name: e.target.value }))
                            }
                            className="gh-form-input"
                            placeholder="VD: Luống A-01"
                            required
                          />
                        </div>

                        <div className="gh-form-group">
                          <label className="gh-form-label">Mã Định Danh Luống (Bed Code)</label>
                          <input
                            type="text"
                            name="bedCode"
                            value={editBedForm.bedCode}
                            onChange={(e) =>
                              setEditBedForm((prev) => ({ ...prev, bedCode: e.target.value.toUpperCase() }))
                            }
                            className="gh-form-input"
                            placeholder="VD: BED-A01"
                          />
                        </div>
                      </div>

                      <div className="gh-form-group">
                        <label className="gh-form-label">Lồng / Nhà Màng Quản Lý *</label>
                        <select
                          name="cageId"
                          value={editBedForm.cageId}
                          onChange={(e) =>
                            setEditBedForm((prev) => ({ ...prev, cageId: e.target.value }))
                          }
                          className="gh-form-select"
                          required
                        >
                          <option value="">-- Chọn lồng / khu vực --</option>
                          {cages.map((c) => {
                            const cGh = greenhouses.find((g) => (g._id || g.id) === (c.greenhouse?._id || c.greenhouse?.id || c.greenhouse));
                            return (
                              <option key={c._id || c.id} value={c._id || c.id}>
                                ▦ {c.name} {cGh ? `(${cGh.name})` : ""}
                              </option>
                            );
                          })}
                        </select>
                      </div>

                      <div className="gh-edit-grid-3">
                        <div className="gh-form-group">
                          <label className="gh-form-label">Chiều Dài (m)</label>
                          <input
                            type="number"
                            name="length"
                            min="0"
                            step="0.1"
                            value={editBedForm.length}
                            onChange={(e) => {
                              const newL = e.target.value;
                              setEditBedForm((prev) => {
                                const l = parseFloat(newL) || 0;
                                const w = parseFloat(prev.width) || 0;
                                const calcArea = l > 0 && w > 0 ? (l * w).toFixed(1) : prev.size;
                                const calcCap = calcArea && !prev.maxPlantCapacity ? Math.floor(parseFloat(calcArea) * 25) : prev.maxPlantCapacity;
                                return { ...prev, length: newL, size: calcArea, maxPlantCapacity: calcCap };
                              });
                            }}
                            className="gh-form-input"
                            placeholder="VD: 10"
                          />
                        </div>

                        <div className="gh-form-group">
                          <label className="gh-form-label">Chiều Rộng (m)</label>
                          <input
                            type="number"
                            name="width"
                            min="0"
                            step="0.1"
                            value={editBedForm.width}
                            onChange={(e) => {
                              const newW = e.target.value;
                              setEditBedForm((prev) => {
                                const l = parseFloat(prev.length) || 0;
                                const w = parseFloat(newW) || 0;
                                const calcArea = l > 0 && w > 0 ? (l * w).toFixed(1) : prev.size;
                                const calcCap = calcArea && !prev.maxPlantCapacity ? Math.floor(parseFloat(calcArea) * 25) : prev.maxPlantCapacity;
                                return { ...prev, width: newW, size: calcArea, maxPlantCapacity: calcCap };
                              });
                            }}
                            className="gh-form-input"
                            placeholder="VD: 1.2"
                          />
                        </div>

                        <div className="gh-form-group">
                          <label className="gh-form-label">Chiều Cao Vách (cm)</label>
                          <input
                            type="number"
                            name="height"
                            min="0"
                            step="1"
                            value={editBedForm.height}
                            onChange={(e) =>
                              setEditBedForm((prev) => ({ ...prev, height: e.target.value }))
                            }
                            className="gh-form-input"
                            placeholder="VD: 25"
                          />
                        </div>
                      </div>

                      <div className="gh-edit-grid-2">
                        <div className="gh-form-group">
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <label className="gh-form-label" style={{ margin: 0 }}>Diện tích canh tác (m²)</label>
                            {editBedForm.length && editBedForm.width && (
                              <span style={{ fontSize: "11px", color: "#059669", fontWeight: "600" }}>
                                Dài × Rộng: {(Number(editBedForm.length) * Number(editBedForm.width)).toFixed(1)} m²
                              </span>
                            )}
                          </div>
                          <input
                            type="number"
                            name="size"
                            min="0"
                            step="0.1"
                            value={editBedForm.size}
                            onChange={(e) =>
                              setEditBedForm((prev) => ({ ...prev, size: e.target.value }))
                            }
                            className="gh-form-input"
                            placeholder="VD: 12"
                          />
                        </div>

                        <div className="gh-form-group">
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <label className="gh-form-label" style={{ margin: 0 }}>Sức chứa thiết kế (Cây)</label>
                            <span style={{ fontSize: "11px", color: "#64748b" }}>Gợi ý: ~25 cây/m²</span>
                          </div>
                          <input
                            type="number"
                            name="maxPlantCapacity"
                            min="0"
                            step="1"
                            value={editBedForm.maxPlantCapacity}
                            onChange={(e) =>
                              setEditBedForm((prev) => ({ ...prev, maxPlantCapacity: e.target.value }))
                            }
                            className="gh-form-input"
                            placeholder="VD: 300"
                          />
                        </div>
                      </div>
                    </div>

                    {/* KHỐI 2: CÂY TRỒNG & VỤ MÙA HOẠT ĐỘNG */}
                    <div className="gh-edit-section-card">
                      <div className="gh-edit-section-title">
                        <span>🍃</span> Khối 2: Cây Trồng & Vụ Mùa Hoạt Động
                      </div>

                      {/* VỤ MÙA LIÊN KẾT */}
                      <div className="gh-form-group">
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
                          <label className="gh-form-label" style={{ margin: 0 }}>☵ Vụ Mùa Đang Hoạt Động</label>
                          <Link
                            to={`/crop-cycles?greenhouse=${parentGH?._id || ""}&cage=${parentCage?._id || ""}&bed=${bedId}`}
                            style={{ fontSize: "12px", color: "#059669", textDecoration: "none", fontWeight: "600" }}
                            onClick={closeModal}
                          >
                            {activeCycle ? "Quản lý Vụ mùa →" : "+ Lập Vụ Mùa Cho Luống →"}
                          </Link>
                        </div>
                        {editBedForm.status === "under_renovation" ? (
                          <div style={{
                            padding: "10px 14px",
                            background: "#fffbeb",
                            border: "1px dashed #f59e0b",
                            borderRadius: "8px",
                            fontSize: "12.5px",
                            color: "#b45309",
                            display: "flex",
                            alignItems: "center",
                            gap: "8px"
                          }}>
                            <span>🚜</span> Luống đang cải tạo đất (không có vụ mùa hoạt động trên luống).
                          </div>
                        ) : activeCycle ? (
                          <div style={{
                            padding: "10px 14px",
                            background: "linear-gradient(135deg, #f0fdf4 0%, #ecfdf5 100%)",
                            border: "1px solid #bbf7d0",
                            borderRadius: "8px",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: "10px"
                          }}>
                            <div>
                              <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                                <span style={{
                                  background: "#dcfce7",
                                  color: "#166534",
                                  fontWeight: "700",
                                  fontSize: "11.5px",
                                  padding: "2px 6px",
                                  borderRadius: "4px",
                                  border: "1px solid #86efac"
                                }}>
                                  {activeCycle.cycleCode}
                                </span>
                                <strong style={{ color: "#166534", fontSize: "13.5px" }}>{activeCycle.name}</strong>
                              </div>
                              <div style={{ fontSize: "12px", color: "#15803d", marginTop: "4px" }}>
                                Giống: <strong>{activeCycle.crop?.name || getCropName(activeCycle.crop)}</strong> • Giai đoạn: <strong>{GROWTH_STAGE_MAP[activeCycle.stage]?.icon || "🌱"} {CYCLE_STAGE_MAP[activeCycle.stage] || activeCycle.stage}</strong>
                              </div>
                            </div>
                            <span style={{
                              fontSize: "11px",
                              background: "#22c55e",
                              color: "#fff",
                              fontWeight: "700",
                              padding: "3px 8px",
                              borderRadius: "10px",
                              whiteSpace: "nowrap"
                            }}>
                              ĐANG CANH TÁC
                            </span>
                          </div>
                        ) : (
                          <div style={{
                            padding: "10px 14px",
                            background: "#f8fafc",
                            border: "1px dashed #cbd5e1",
                            borderRadius: "8px",
                            fontSize: "12.5px",
                            color: "#64748b",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between"
                          }}>
                            <span>🌾 Luống hiện chưa nằm trong kế hoạch Vụ mùa nào.</span>
                            <Link
                              to={`/crop-cycles?greenhouse=${parentGH?._id || ""}&cage=${parentCage?._id || ""}&bed=${bedId}`}
                              className="gh-col-btn-add"
                              style={{ fontSize: "11.5px", padding: "4px 8px", textDecoration: "none" }}
                              onClick={closeModal}
                            >
                              + Tạo Vụ Mùa
                            </Link>
                          </div>
                        )}
                      </div>

                      {/* GIỐNG CÂY TRỒNG TRÊN LUỐNG */}
                      <div className="gh-form-group">
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
                          <label className="gh-form-label" style={{ margin: 0 }}>
                            Giống Cây Trồng Trên Luống ({editBedForm.crops?.length || 0})
                          </label>
                          {(!editBedForm.crops || editBedForm.crops.length === 0) && (
                            <span style={{ fontSize: "11.5px", color: "#f59e0b", fontWeight: "normal" }}>
                              Chưa gán cây trồng
                            </span>
                          )}
                        </div>

                        {/* Danh sách các cây đã gán */}
                        {(editBedForm.crops && editBedForm.crops.length > 0) && (
                          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginBottom: "10px" }}>
                            {editBedForm.crops.map((cid) => {
                              const cropObj = crops.find((c) => (c._id || c.id) === cid);
                              const cropName = cropObj?.name || getCropName(cid);
                              return (
                                <div
                                  key={cid}
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: "6px",
                                    background: "#ecfdf5",
                                    border: "1px solid #a7f3d0",
                                    color: "#065f46",
                                    padding: "4px 10px",
                                    borderRadius: "20px",
                                    fontSize: "12.5px",
                                    fontWeight: "500"
                                  }}
                                >
                                  <span>🍃 {cropName}</span>
                                  <button
                                    type="button"
                                    title="Gỡ giống cây này khỏi luống"
                                    style={{
                                      background: "none",
                                      border: "none",
                                      color: "#ef4444",
                                      cursor: "pointer",
                                      fontSize: "14px",
                                      fontWeight: "bold",
                                      lineHeight: 1,
                                      padding: "0 2px"
                                    }}
                                    onClick={() => {
                                      setEditBedForm((prev) => {
                                        const updated = (prev.crops || []).filter((id) => id !== cid);
                                        const willHaveCrops = updated.length > 0 || Boolean(activeCycle);
                                        return {
                                          ...prev,
                                          crops: updated,
                                          status: willHaveCrops ? prev.status : "empty",
                                          growthStatus: willHaveCrops ? prev.growthStatus : "none"
                                        };
                                      });
                                    }}
                                  >
                                    ✕
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* Dropdown để thêm giống cây */}
                        <select
                          className="gh-form-select"
                          value=""
                          onChange={(e) => {
                            const selectedId = e.target.value;
                            if (!selectedId) return;
                            setEditBedForm((prev) => {
                              const existing = prev.crops || [];
                              if (existing.includes(selectedId)) return prev;
                              const newCrops = [...existing, selectedId];
                              return {
                                ...prev,
                                crops: newCrops,
                                status: "planted",
                                growthStatus: prev.growthStatus === "none" ? "good" : prev.growthStatus
                              };
                            });
                          }}
                        >
                          <option value="">+ Thêm giống cây vào luống này...</option>
                          {crops
                            .filter((c) => !(editBedForm.crops || []).includes(c._id || c.id))
                            .map((c) => (
                              <option key={c._id || c.id} value={c._id || c.id}>
                                🌿 {c.name} ({c.harvestTime || 60} ngày • {c.soilType || "Đất thịt"})
                              </option>
                            ))}
                        </select>
                      </div>

                      {/* SỐ LƯỢNG CÂY TRỒNG & MẬT ĐỘ */}
                      <div className="gh-edit-grid-2">
                        <div className="gh-form-group">
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "4px" }}>
                            <label className="gh-form-label" style={{ margin: 0 }}>Số Cây Trồng Thực Tế (Cây)</label>
                            {activeCycle && cycleBedQty > 0 && (
                              <button
                                type="button"
                                style={{
                                  background: "#ecfdf5",
                                  border: "1px solid #a7f3d0",
                                  borderRadius: "6px",
                                  padding: "2px 8px",
                                  fontSize: "11px",
                                  fontWeight: "700",
                                  color: "#047857",
                                  cursor: "pointer",
                                }}
                                title="Điền đúng số lượng phân bổ của Vụ Mùa đang hoạt động"
                                onClick={() =>
                                  setEditBedForm((prev) => ({ ...prev, currentPlantCount: cycleBedQty }))
                                }
                              >
                                ⚡ Điền theo Vụ Mùa ({cycleBedQty} cây)
                              </button>
                            )}
                          </div>
                          <input
                            type="number"
                            name="currentPlantCount"
                            min="0"
                            step="1"
                            value={editBedForm.currentPlantCount}
                            onChange={(e) =>
                              setEditBedForm((prev) => ({ ...prev, currentPlantCount: e.target.value }))
                            }
                            className="gh-form-input"
                            placeholder={cycleBedQty > 0 ? `VD: ${cycleBedQty}` : "VD: 250"}
                          />
                        </div>

                        <div className="gh-form-group">
                          <label className="gh-form-label">Mật Độ Canh Tác Thực Tế</label>
                          <div style={{
                            padding: "9px 12px",
                            background: "#f8fafc",
                            border: "1px solid #e2e8f0",
                            borderRadius: "8px",
                            fontWeight: "600",
                            color: "#0f766e",
                            fontSize: "13.5px"
                          }}>
                            {editBedForm.currentPlantCount && editBedForm.size && Number(editBedForm.size) > 0 ? (
                              <span>🌱 {(Number(editBedForm.currentPlantCount) / Number(editBedForm.size)).toFixed(1)} cây / m²</span>
                            ) : (
                              <span style={{ color: "#94a3b8", fontWeight: "normal" }}>Cần nhập số cây & diện tích</span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* SMART VALIDATION & ADVICE */}
                      {activeCycle && cycleBedQty > 0 && (() => {
                        const count = Number(editBedForm.currentPlantCount) || 0;
                        const hasMultipleCrops = Array.isArray(editBedForm.crops) && editBedForm.crops.length > 1;
                        const cropName = activeCycle.crop?.name || getCropName(activeCycle.crop) || "cây";

                        if (!hasMultipleCrops && count > cycleBedQty) {
                          return (
                            <div style={{
                              marginTop: "4px",
                              marginBottom: "10px",
                              padding: "10px 14px",
                              background: "#fff1f2",
                              border: "1px solid #fecaca",
                              borderRadius: "8px",
                              color: "#b91c1c",
                              fontSize: "12.5px",
                              lineHeight: 1.5
                            }}>
                              <div style={{ fontWeight: 700, display: "flex", alignItems: "center", gap: "6px" }}>
                                <span>⚠️ Cảnh Báo Lệch Logic: Số lượng cây vượt quá Vụ Mùa</span>
                              </div>
                              <div style={{ marginTop: "4px" }}>
                                Vụ <strong>"{activeCycle.name}"</strong> chỉ gieo trồng <strong>{cycleBedQty} {cropName}</strong>. 
                                Luống hiện chỉ có 1 giống cây này nên số cây thực tế không thể là <strong>{count} cây</strong>.
                              </div>
                              <div style={{ marginTop: "6px", fontSize: "12px", color: "#991b1b", display: "flex", flexDirection: "column", gap: "3px" }}>
                                <span>👉 <strong>Nếu có trồng xen cây khác</strong>: Vui lòng thêm giống cây vào luống ở ô chọn cây phía trên.</span>
                                <span>👉 <strong>Nếu chỉ trồng {cropName}</strong>: Vui lòng nhập tối đa <strong>{cycleBedQty} cây</strong> (hoặc bấm nút "⚡ Điền theo Vụ Mùa").</span>
                              </div>
                            </div>
                          );
                        }

                        if (hasMultipleCrops && count > cycleBedQty) {
                          return (
                            <div style={{
                              marginTop: "4px",
                              marginBottom: "10px",
                              padding: "8px 12px",
                              background: "#f0fdf4",
                              border: "1px solid #bbf7d0",
                              borderRadius: "8px",
                              color: "#166534",
                              fontSize: "12px",
                              display: "flex",
                              alignItems: "center",
                              gap: "8px"
                            }}>
                              <span>🌿 <strong>Trồng xen canh hợp lệ:</strong> {cycleBedQty} {cropName} (Theo vụ) + {count - cycleBedQty} cây trồng xen = {count} cây.</span>
                            </div>
                          );
                        }

                        if (count > 0 && count < cycleBedQty) {
                          return (
                            <div style={{
                              marginTop: "4px",
                              marginBottom: "10px",
                              padding: "8px 12px",
                              background: "#eff6ff",
                              border: "1px solid #bfdbfe",
                              borderRadius: "8px",
                              color: "#1e40af",
                              fontSize: "12px",
                              display: "flex",
                              alignItems: "center",
                              gap: "8px"
                            }}>
                              <span>📉 <strong>Tỷ lệ sống:</strong> {Math.round((count / cycleBedQty) * 100)}% ({count}/{cycleBedQty} cây) • Hao hụt: <strong>{cycleBedQty - count} cây chết</strong>.</span>
                            </div>
                          );
                        }

                        return null;
                      })()}

                      {/* CẢNH BÁO QUÁ TẢI SỨC CHỨA */}
                      {Number(editBedForm.currentPlantCount) > 0 &&
                        Number(editBedForm.maxPlantCapacity) > 0 &&
                        Number(editBedForm.currentPlantCount) > Number(editBedForm.maxPlantCapacity) && (
                          <div className="gh-capacity-warning">
                            <strong>⚠️ Cảnh Báo Quá Tải Cây Trồng:</strong>
                            <div>
                              Số lượng cây thực tế ({editBedForm.currentPlantCount} cây) đang vượt quá sức chứa thiết kế ({editBedForm.maxPlantCapacity} cây). 
                              Trồng quá dày có thể làm giảm khả năng quang hợp và tăng nguy cơ sâu bệnh lan truyền.
                            </div>
                          </div>
                        )}
                    </div>

                    {/* KHỐI 3: THỔ NHƯỠNG, GIÁ THỂ & HỆ THỐNG TƯỚI */}
                    <div className="gh-edit-section-card">
                      <div className="gh-edit-section-title">
                        <span>🧪</span> Khối 3: Thổ Nhưỡng, Giá Thể & Hệ Thống Tưới
                      </div>

                      <div className="gh-edit-grid-2">
                        <div className="gh-form-group">
                          <label className="gh-form-label">Loại Đất Canh Tác (Soil Type)</label>
                          <select
                            name="soilType"
                            value={editBedForm.soilType || "Loamy"}
                            onChange={(e) => {
                              const val = e.target.value;
                              const subMap = {
                                Loamy: "Đất thịt màu mỡ (Loamy)",
                                Sandy: "Đất cát pha (Sandy)",
                                Clay: "Đất sét giữ nước (Clay)",
                                Silty: "Đất phù sa / bùn (Silty)",
                                Peaty: "Đất than bùn hữu cơ (Peaty)",
                                Saline: "Đất nhiễm mặn (Saline)",
                              };
                              setEditBedForm((prev) => ({
                                ...prev,
                                soilType: val,
                                substrateType: prev.substrateType === "Đất thịt tự nhiên" || !prev.substrateType ? (subMap[val] || `Đất ${val}`) : prev.substrateType,
                              }));
                            }}
                            className="gh-form-select"
                          >
                            <option value="Loamy">🪴 Đất thịt màu mỡ (Loamy)</option>
                            <option value="Sandy">🏖️ Đất cát pha (Sandy)</option>
                            <option value="Clay">🧱 Đất sét giữ nước (Clay)</option>
                            <option value="Silty">🌊 Đất phù sa / bùn (Silty)</option>
                            <option value="Peaty">🍂 Đất than bùn hữu cơ (Peaty)</option>
                            <option value="Saline">🧂 Đất nhiễm mặn (Saline)</option>
                          </select>
                        </div>

                        <div className="gh-form-group">
                          <label className="gh-form-label">Loại Giá Thể / Đất Trồng Chi Tiết</label>
                          <select
                            name="substrateType"
                            value={editBedForm.substrateType}
                            onChange={(e) =>
                              setEditBedForm((prev) => ({ ...prev, substrateType: e.target.value }))
                            }
                            className="gh-form-select"
                          >
                            <option value="Đất thịt màu mỡ (Loamy)">Đất thịt màu mỡ (Loamy)</option>
                            <option value="Đất cát pha (Sandy)">Đất cát pha (Sandy)</option>
                            <option value="Đất sét giữ nước (Clay)">Đất sét giữ nước (Clay)</option>
                            <option value="Đất phù sa / bùn (Silty)">Đất phù sa / bùn (Silty)</option>
                            <option value="Đất than bùn hữu cơ (Peaty)">Đất than bùn hữu cơ (Peaty)</option>
                            <option value="Đất nhiễm mặn (Saline)">Đất nhiễm mặn (Saline)</option>
                            <option value="Đất thịt tự nhiên">Đất thịt tự nhiên</option>
                            <option value="Xơ dừa xử lý">Xơ dừa xử lý (Cocopeat)</option>
                            <option value="Trấu hun & Mùn hữu cơ">Trấu hun & Mùn hữu cơ</option>
                            <option value="Giá thể hữu cơ vi sinh tổng hợp">Giá thể hữu cơ vi sinh tổng hợp</option>
                            <option value="Thủy canh / Giá thể Rockwool">Thủy canh / Giá thể Rockwool</option>
                            <option value="Đất cát pha thịt">Đất cát pha thịt</option>
                          </select>
                        </div>
                      </div>

                      <div className="gh-edit-grid-2" style={{ marginTop: "12px" }}>
                        <div className="gh-form-group">
                          <label className="gh-form-label">Phương Thức Tưới</label>
                          <select
                            name="irrigationType"
                            value={editBedForm.irrigationType}
                            onChange={(e) =>
                              setEditBedForm((prev) => ({ ...prev, irrigationType: e.target.value }))
                            }
                            className="gh-form-select"
                          >
                            <option value="Tưới nhỏ giọt rải luống">💧 Tưới nhỏ giọt rải luống (Drip)</option>
                            <option value="Tưới phun sương mịn">🚿 Tưới phun sương mịn (Mist)</option>
                            <option value="Tưới ngầm bán tự động">🌊 Tưới ngầm bán tự động</option>
                            <option value="Tưới rãnh truyền thống">🏞️ Tưới rãnh truyền thống</option>
                            <option value="Tưới tay thủ công">🚿 Tưới tay thủ công</option>
                          </select>
                        </div>
                      </div>

                      <div className="gh-edit-grid-2">
                        <div className="gh-form-group">
                          <label className="gh-form-label">Độ pH Đất Mục Tiêu</label>
                          <input
                            type="number"
                            name="targetPh"
                            min="3.0"
                            max="9.0"
                            step="0.1"
                            value={editBedForm.targetPh}
                            onChange={(e) =>
                              setEditBedForm((prev) => ({ ...prev, targetPh: e.target.value }))
                            }
                            className="gh-form-input"
                            placeholder="VD: 6.5 (Tối ưu 5.5 - 7.0)"
                          />
                        </div>

                        <div className="gh-form-group">
                          <label className="gh-form-label">Độ EC Dinh Dưỡng Mục Tiêu (mS/cm)</label>
                          <input
                            type="number"
                            name="targetEc"
                            min="0"
                            step="0.1"
                            value={editBedForm.targetEc}
                            onChange={(e) =>
                              setEditBedForm((prev) => ({ ...prev, targetEc: e.target.value }))
                            }
                            className="gh-form-input"
                            placeholder="VD: 1.8"
                          />
                        </div>
                      </div>
                    </div>

                    {/* KHỐI 4: TRẠNG THÁI, SỨC KHỎE & GHI CHÚ */}
                    <div className="gh-edit-section-card">
                      <div className="gh-edit-section-title">
                        <span>🛡️</span> Khối 4: Trạng Thái, Sức Khỏe & Ghi Chú Kỹ Thuật
                      </div>

                      <div className="gh-edit-grid-2">
                        <div className="gh-form-group">
                          <label className="gh-form-label">Trạng thái canh tác *</label>
                          <select
                            name="status"
                            value={editBedForm.status}
                            onChange={(e) => {
                              const newStatus = e.target.value;
                              setEditBedForm((prev) => {
                                let nextCrops = prev.crops || [];
                                if (newStatus === "planted" && nextCrops.length === 0 && activeCycle?.crop) {
                                  const cid = activeCycle.crop?._id || activeCycle.crop?.id || activeCycle.crop;
                                  if (cid) nextCrops = [String(cid)];
                                }
                                if (newStatus !== "planted") {
                                  nextCrops = [];
                                }
                                return {
                                  ...prev,
                                  status: newStatus,
                                  crops: nextCrops,
                                  currentPlantCount: newStatus === "planted" ? prev.currentPlantCount : "0",
                                  growthStatus: newStatus === "planted" ? (prev.growthStatus === "none" ? "good" : prev.growthStatus) : "none",
                                  growthStage: newStatus === "planted" ? (prev.growthStage === "none" ? (activeCycle?.stage || "phat_trien") : prev.growthStage) : "none"
                                };
                              });
                            }}
                            className="gh-form-select"
                          >
                            <option value="planted" disabled={!canBePlanted}>
                              🟢 Đang trồng {!canBePlanted ? "(Cần gán cây hoặc có Vụ mùa)" : ""}
                            </option>
                            <option value="empty">⚪ Luống trống</option>
                            <option value="harvested">🟡 Đã thu hoạch</option>
                            <option value="under_renovation">🟠 Đang cải tạo đất</option>
                          </select>
                          {!canBePlanted && (
                            <div style={{ fontSize: "11.5px", color: "#64748b", marginTop: "4px" }}>
                              * Để chọn &quot;Đang trồng&quot;, luống cần có ít nhất 1 loại giống cây hoặc có Vụ mùa đang hoạt động.
                            </div>
                          )}
                        </div>

                        <div className="gh-form-group">
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <label className="gh-form-label" style={{ margin: 0 }}>Giai Đoạn Phát Triển *</label>
                            {activeCycle && (
                              <span style={{ fontSize: "11px", color: "#059669", fontWeight: "600" }}>
                                (Đồng bộ Vụ Mùa)
                              </span>
                            )}
                          </div>
                          {editBedForm.status !== "planted" ? (
                            <div style={{
                              padding: "9px 12px",
                              background: "#f8fafc",
                              border: "1px dashed #cbd5e1",
                              borderRadius: "8px",
                              display: "flex",
                              alignItems: "center",
                              gap: "8px"
                            }}>
                              <span style={{
                                padding: "3px 10px",
                                borderRadius: "12px",
                                fontSize: "12px",
                                fontWeight: "600",
                                background: "#f1f5f9",
                                color: "#64748b",
                                border: "1px solid #cbd5e1"
                              }}>
                                ⚪ Chưa canh tác
                              </span>
                              <span style={{ fontSize: "12px", color: "#64748b" }}>
                                (Chỉ mở khi luống &quot;Đang trồng&quot;)
                              </span>
                            </div>
                          ) : (
                            <select
                              name="growthStage"
                              value={editBedForm.growthStage === "none" ? "phat_trien" : editBedForm.growthStage}
                              onChange={(e) =>
                                setEditBedForm((prev) => ({ ...prev, growthStage: e.target.value }))
                              }
                              className="gh-form-select"
                            >
                              <option value="gieo_uom">🌱 Gieo ươm / Cây mầm</option>
                              <option value="cay_con">🌿 Cây con xuất vườn / Bén rễ</option>
                              <option value="phat_trien">🍃 Phát triển thân lá (Sinh dưỡng)</option>
                              <option value="ra_hoa">🌸 Ra hoa thụ phấn</option>
                              <option value="dau_qua">🍅 Đậu quả / Nuôi củ</option>
                              <option value="thu_hoach">🌾 Sắp & Đang thu hoạch</option>
                            </select>
                          )}
                        </div>
                      </div>

                      <div className="gh-edit-grid-2">
                        <div className="gh-form-group">
                          <label className="gh-form-label">Tình trạng Sinh Trưởng (Sức khỏe)</label>
                          {editBedForm.status !== "planted" ? (
                            <div style={{
                              padding: "9px 12px",
                              background: "#f8fafc",
                              border: "1px dashed #cbd5e1",
                              borderRadius: "8px",
                              display: "flex",
                              alignItems: "center",
                              gap: "8px"
                            }}>
                              <span style={{
                                padding: "3px 10px",
                                borderRadius: "12px",
                                fontSize: "12px",
                                fontWeight: "600",
                                background: "#f1f5f9",
                                color: "#64748b",
                                border: "1px solid #cbd5e1"
                              }}>
                                ⚪ Chưa canh tác
                              </span>
                              <span style={{ fontSize: "12px", color: "#64748b" }}>
                                (Chỉ mở khi luống &quot;Đang trồng&quot;)
                              </span>
                            </div>
                          ) : (
                            <select
                              name="growthStatus"
                              value={editBedForm.growthStatus === "none" ? "good" : editBedForm.growthStatus}
                              onChange={(e) =>
                                setEditBedForm((prev) => ({ ...prev, growthStatus: e.target.value }))
                              }
                              className="gh-form-select"
                            >
                              <option value="excellent">🌟 Rất tốt (Phát triển vượt bậc)</option>
                              <option value="good">🌿 Tốt (Khỏe mạnh, đều cây)</option>
                              <option value="average">⚠️ Trung bình (Cần thêm dinh dưỡng)</option>
                              <option value="poor">🥀 Kém / Cần chú ý</option>
                            </select>
                          )}
                        </div>

                        <div className="gh-form-group">
                          <label className="gh-form-label">Tình trạng Sâu Bệnh</label>
                          <select
                            name="pestStatus"
                            value={editBedForm.pestStatus}
                            onChange={(e) =>
                              setEditBedForm((prev) => ({ ...prev, pestStatus: e.target.value }))
                            }
                            className="gh-form-select"
                          >
                            <option value="none">🛡️ Không có</option>
                            <option value="low">🔍 Nhẹ / Thấp</option>
                            <option value="medium">⚠️ Trung bình</option>
                            <option value="high">🚨 Báo động / Nghiêm trọng</option>
                          </select>
                        </div>
                      </div>

                      <div className="gh-form-group">
                        <label className="gh-form-label">Chi tiết sâu bệnh hại (nếu có)</label>
                        <input
                          type="text"
                          name="pestDetail"
                          value={editBedForm.pestDetail}
                          onChange={(e) =>
                            setEditBedForm((prev) => ({ ...prev, pestDetail: e.target.value }))
                          }
                          className="gh-form-input"
                          placeholder="VD: Bọ phấn trắng ở ngọn, bọ trĩ nhẹ..."
                        />
                      </div>

                      <div className="gh-form-group">
                        <label className="gh-form-label">Ghi Chú Kỹ Thuật & Nhật Ký Luống</label>
                        <textarea
                          name="notes"
                          rows="2"
                          value={editBedForm.notes}
                          onChange={(e) =>
                            setEditBedForm((prev) => ({ ...prev, notes: e.target.value }))
                          }
                          className="gh-form-input"
                          placeholder="Ghi chú về phân bón lót, lịch xới đất, các lưu ý sinh học..."
                          style={{ resize: "vertical" }}
                        />
                      </div>

                      <div className="gh-form-group">
                        <label className="gh-form-label">Ảnh đại diện luống (Tùy chọn)</label>

                        {/* Ảnh hiện tại của luống */}
                        {detailBed?.image && !editBedImage && (
                          <div style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "12px",
                            padding: "10px",
                            background: "#f8fafc",
                            border: "1px solid #e2e8f0",
                            borderRadius: "8px",
                            marginBottom: "10px"
                          }}>
                            <img
                              src={detailBed.image}
                              alt="Ảnh hiện tại"
                              style={{
                                width: "56px",
                                height: "56px",
                                borderRadius: "8px",
                                objectFit: "cover",
                                border: "1px solid #cbd5e1",
                                boxShadow: "0 1px 3px rgba(0,0,0,0.08)"
                              }}
                            />
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <span style={{
                                fontSize: "11px",
                                fontWeight: "700",
                                padding: "2px 6px",
                                borderRadius: "4px",
                                background: "#dbeafe",
                                color: "#1e40af"
                              }}>
                                Ảnh hiện tại
                              </span>
                              <p style={{ margin: "4px 0 0", fontSize: "12px", color: "#64748b" }}>
                                Luống này đã có ảnh đại diện. Chọn tệp bên dưới nếu bạn muốn thay đổi.
                              </p>
                            </div>
                          </div>
                        )}

                        {/* Xem trước ảnh mới vừa chọn */}
                        {editBedImage && (
                          <div style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "12px",
                            padding: "10px",
                            background: "#f0fdf4",
                            border: "1px solid #86efac",
                            borderRadius: "8px",
                            marginBottom: "10px"
                          }}>
                            <img
                              src={URL.createObjectURL(editBedImage)}
                              alt="Xem trước ảnh mới"
                              style={{
                                width: "56px",
                                height: "56px",
                                borderRadius: "8px",
                                objectFit: "cover",
                                border: "1px solid #4ade80",
                                boxShadow: "0 1px 3px rgba(0,0,0,0.08)"
                              }}
                            />
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <span style={{
                                fontSize: "11px",
                                fontWeight: "700",
                                padding: "2px 6px",
                                borderRadius: "4px",
                                background: "#dcfce7",
                                color: "#166534"
                              }}>
                                Sẵn sàng tải lên (Mới)
                              </span>
                              <p style={{ margin: "4px 0 0", fontSize: "12px", color: "#166534", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                {editBedImage.name} ({Math.round(editBedImage.size / 1024)} KB)
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setEditBedImage(null)}
                              style={{
                                background: "#fee2e2",
                                color: "#b91c1c",
                                border: "1px solid #fca5a5",
                                borderRadius: "6px",
                                padding: "4px 8px",
                                fontSize: "11.5px",
                                cursor: "pointer",
                                fontWeight: "600"
                              }}
                              title="Hủy bỏ ảnh mới vừa chọn"
                            >
                              ✕ Bỏ chọn
                            </button>
                          </div>
                        )}

                        <input
                          type="file"
                          accept="image/*"
                          className="gh-form-input"
                          onChange={(e) => setEditBedImage(e.target.files?.[0] || null)}
                        />
                      </div>
                    </div>

                    <div className="gh-modal-footer" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                        <button
                          type="button"
                          className="gh-btn-cancel"
                          onClick={() => setDetailTab("view")}
                          disabled={saving}
                        >
                          ← Quay lại xem
                        </button>
                        {isManagerOrHigher && (
                          <button
                            type="button"
                            className="gh-col-btn-action"
                            style={{
                              padding: "9px 14px",
                              fontSize: "13px",
                              fontWeight: "600",
                              borderRadius: "8px",
                              border: "1px solid #fecaca",
                              background: "#fff1f2",
                              color: "#e11d48",
                              cursor: "pointer",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "6px"
                            }}
                            onClick={() => {
                              closeModal();
                              triggerDelete("bed", detailBed);
                            }}
                          >
                            🗑️ Xóa Luống
                          </button>
                        )}
                      </div>
                      <div style={{ display: "flex", gap: "10px" }}>
                        <button
                          type="button"
                          className="gh-col-btn-action"
                          style={{
                            padding: "9px 16px",
                            fontSize: "13px",
                            fontWeight: "600",
                            borderRadius: "8px",
                            border: "1px solid #cbd5e1",
                            background: "#f8fafc",
                            color: "#334155",
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "6px"
                          }}
                          onClick={() => setQrModalBed(detailBed)}
                        >
                          📷 In Tem QR
                        </button>
                        <LoadingButton
                          type="submit"
                          variant="primary"
                          loading={saving}
                          loadingText="Đang lưu..."
                          icon="💾"
                        >
                          Lưu Thay Đổi
                        </LoadingButton>
                      </div>
                    </div>
                  </form>
                )}
              </div>
              );
            })() : modalType === "delete" ? (
              /* DELETE MODAL */
              <div className="gh-modal-form">
                <p style={{ margin: "10px 0 20px 0", fontSize: 14.5, color: "#334155", lineHeight: 1.5 }}>
                  Bạn có chắc chắn muốn xóa{" "}
                  <strong>{deleteTarget?.name}</strong>?
                  <br />
                  <span style={{ color: "#dc2626", fontSize: 13 }}>
                    * Thao tác này không thể hoàn tác nếu các mục con đã bị xóa.
                  </span>
                </p>
                <div className="gh-modal-footer">
                  <button type="button" className="gh-btn-cancel" onClick={closeModal} disabled={saving}>
                    Hủy bỏ
                  </button>
                  <LoadingButton
                    type="button"
                    variant="danger"
                    loading={saving}
                    loadingText="Đang xóa..."
                    icon="🗑️"
                    onClick={handleConfirmDelete}
                  >
                    Xác nhận Xóa
                  </LoadingButton>
                </div>
              </div>
            ) : modalType === "assign" ? (
              /* ASSIGN CROP MODAL */
              <div className="gh-modal-form">
                <p style={{ margin: 0, fontSize: 13, color: "#64748b" }}>
                  Chọn một loại cây trồng đã có trong danh mục để gán vào luống này:
                </p>
                <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 300, overflowY: "auto", padding: 4 }}>
                  {!crops.length ? (
                    <p style={{ fontStyle: "italic", color: "#94a3b8" }}>Chưa có cây nào trong danh mục.</p>
                  ) : (
                    crops.map((crop) => {
                      const cropId = crop._id || crop.id;
                      const currentBedCropIds = (selectedBed?.crops || []).map((c) => (typeof c === "object" ? (c._id || c.id) : c));
                      const isAssigned = currentBedCropIds.includes(cropId);
                      return (
                        <div
                          key={cropId}
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            padding: "10px 14px",
                            borderRadius: 10,
                            border: isAssigned ? "1px solid #86efac" : "1px solid #e2e8f0",
                            background: isAssigned ? "#f0fdf4" : "#f8fafc",
                          }}
                        >
                          <div>
                            <strong style={{ fontSize: 14, color: "#0f172a" }}>{crop.name}</strong>
                            <div style={{ fontSize: 12, color: "#64748b" }}>
                              Thu hoạch: {crop.harvestTime || 60} ngày • Đất: {crop.soilType || "Loamy"}
                            </div>
                          </div>
                          {isAssigned ? (
                            <span style={{ fontSize: 12, fontWeight: 600, color: "#166534", background: "#dcfce7", padding: "5px 12px", borderRadius: 8 }}>
                              ✓ Đã trong luống
                            </span>
                          ) : (
                            <button
                              type="button"
                              className="gh-btn-primary"
                              style={{ padding: "6px 14px", fontSize: 12 }}
                              onClick={() => handleAssignCrop(cropId)}
                              disabled={saving}
                            >
                              Chọn
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                <div style={{ borderTop: "1px dashed #cbd5e1", paddingTop: 12, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: 12.5, color: "#64748b" }}>Không tìm thấy giống cây cần gán?</span>
                  <button
                    type="button"
                    className="gh-btn-ghost"
                    style={{ color: "#166534", border: "1px solid #166534", background: "transparent" }}
                    onClick={() => openModal("crop")}
                  >
                    + Tạo Giống Cây Mới
                  </button>
                </div>

                <div className="gh-modal-footer">
                  <button type="button" className="gh-btn-cancel" onClick={closeModal}>
                    Đóng
                  </button>
                </div>
              </div>
            ) : (
              /* CREATE / EDIT FORM MODAL (greenhouse, cage, bed, crop, edit_greenhouse, edit_cage, edit_bed) */
              <form className="gh-modal-form" onSubmit={handleSubmitForm}>
                {/* Name */}
                <div className="gh-form-group">
                  <label className="gh-form-label">
                    Tên {modalType.includes("greenhouse") ? "Nhà Kính" : modalType.includes("cage") ? "Lồng Kính" : modalType.includes("bed") ? "Luống Canh Tác" : "Cây Trồng"} *
                  </label>
                  <input
                    name="name"
                    value={form.name}
                    onChange={(e) => {
                      updateForm(e);
                      if (formErrors.name) setFormErrors((prev) => ({ ...prev, name: null }));
                    }}
                    placeholder={`Ví dụ: ${
                      modalType.includes("greenhouse")
                        ? "Nhà kính Công nghệ cao 01"
                        : modalType.includes("cage")
                        ? "Khu màng 01 - Phân khu Dâu tây"
                        : modalType.includes("bed")
                        ? "Luống A-01"
                        : "Cà chua bi Cherry F1"
                    }`}
                    className={`gh-form-input ${formErrors.name ? "error-border" : ""}`}
                    required
                  />
                  {formErrors.name && (
                    <span style={{ color: "#ef4444", fontSize: "12px", marginTop: "4px", display: "block", fontWeight: "600" }}>
                      {formErrors.name}
                    </span>
                  )}
                </div>

                {/* Location, Supervisor, Status & Map for Greenhouse */}
                {(modalType === "greenhouse" || modalType === "edit_greenhouse") && (
                  <>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                      <div className="gh-form-group">
                        <label className="gh-form-label">🚦 Trạng thái</label>
                        <select
                          name="status"
                          value={form.status || "ACTIVE"}
                          onChange={updateForm}
                          className="gh-form-input"
                        >
                          <option value="ACTIVE">🟢 Đang hoạt động</option>
                          <option value="MAINTENANCE">🟠 Đang bảo trì</option>
                        </select>
                      </div>
                      <div className="gh-form-group">
                        <label className="gh-form-label">👤 Người phụ trách chính</label>
                        <select
                          name="supervisor"
                          value={form.supervisor || ""}
                          onChange={updateForm}
                          className="gh-form-input"
                        >
                          <option value="">-- Chưa phân công --</option>
                          {users
                            .filter((u) => ["admin", "manager", "staff"].includes(u.role))
                            .map((u) => (
                              <option key={u._id || u.id} value={u._id || u.id}>
                                {u.name} ({u.role === "admin" ? "Quản trị" : u.role === "manager" ? "Quản lý" : "Kỹ thuật viên"})
                              </option>
                            ))}
                        </select>
                      </div>
                    </div>

                    {form.status === "MAINTENANCE" && (
                      <div className="gh-form-group">
                        <label className="gh-form-label">🛠️ Lý do bảo trì</label>
                        <input
                          name="maintenanceReason"
                          value={form.maintenanceReason || ""}
                          onChange={updateForm}
                          placeholder="Ví dụ: Thay màng PE nóc và khử trùng đất"
                          className="gh-form-input"
                        />
                      </div>
                    )}

                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                      <div className="gh-form-group">
                        <label className="gh-form-label">📐 Diện tích (m²) *</label>
                        <input
                          name="area"
                          type="number"
                          step="any"
                          value={form.area ?? ""}
                          onChange={(e) => {
                            updateForm(e);
                            if (formErrors.area) setFormErrors((prev) => ({ ...prev, area: null }));
                          }}
                          placeholder="Ví dụ: 1200"
                          className={`gh-form-input ${formErrors.area ? "error-border" : ""}`}
                          required
                        />
                        {formErrors.area && (
                          <span style={{ color: "#ef4444", fontSize: "12px", marginTop: "4px", display: "block", fontWeight: "600" }}>
                            {formErrors.area}
                          </span>
                        )}
                      </div>
                      <div className="gh-form-group">
                        <label className="gh-form-label">📞 Hotline liên hệ</label>
                        <input
                          name="phone"
                          value={form.phone || ""}
                          onChange={updateForm}
                          placeholder="0988 123 456"
                          className="gh-form-input"
                        />
                      </div>
                    </div>

                    <div className="gh-form-group">
                      <label className="gh-form-label">📍 Địa chỉ cơ sở nhà kính</label>
                      <input
                        name="address"
                        value={form.address || ""}
                        onChange={updateForm}
                        placeholder="Ví dụ: Thôn Đa Quý, Xã Xuân Thọ, TP. Đà Lạt, Lâm Đồng"
                        className="gh-form-input"
                      />
                    </div>

                    <div className="gh-form-group">
                      <label className="gh-form-label">🗺️ Chọn vị trí trên bản đồ tương tác</label>
                      <LocationPickerMap
                        latitude={form.latitude}
                        longitude={form.longitude}
                        address={form.address}
                        onChangeLocation={({ latitude, longitude, address: newAddr }) => {
                          setForm((prev) => ({
                            ...prev,
                            latitude,
                            longitude,
                            address: newAddr || prev.address,
                          }));
                        }}
                        height="240px"
                      />
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                      <div className="gh-form-group">
                        <label className="gh-form-label">🌐 Vĩ độ (Latitude)</label>
                        <input
                          name="latitude"
                          type="number"
                          step="any"
                          value={form.latitude != null ? form.latitude : ""}
                          onChange={updateForm}
                          placeholder="Ví dụ: 11.9404"
                          className="gh-form-input"
                        />
                      </div>
                      <div className="gh-form-group">
                        <label className="gh-form-label">🌐 Kinh độ (Longitude)</label>
                        <input
                          name="longitude"
                          type="number"
                          step="any"
                          value={form.longitude != null ? form.longitude : ""}
                          onChange={updateForm}
                          placeholder="Ví dụ: 108.4583"
                          className="gh-form-input"
                        />
                      </div>
                    </div>

                    <div className="gh-form-group">
                      <label className="gh-form-label">📝 Mô tả nhà kính & Chuyên canh</label>
                      <textarea
                        name="description"
                        rows="2"
                        value={form.description || ""}
                        onChange={updateForm}
                        placeholder="Ví dụ: Chuyên canh dâu tây New Zealand và rau thủy canh công nghệ cao..."
                        className="gh-form-input"
                        style={{ resize: "vertical" }}
                      />
                    </div>
                  </>
                )}

                {/* Greenhouse parent picker for Cage */}
                {modalType === "cage" && (
                  <div className="gh-form-group">
                    <label className="gh-form-label">Trực thuộc Nhà Kính *</label>
                    <select
                      name="greenhouseId"
                      value={form.greenhouseId}
                      onChange={updateForm}
                      className="gh-form-select"
                      required
                    >
                      {greenhouses.map((gh) => (
                        <option key={gh._id} value={gh._id}>
                          {gh.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Cage parent picker for Bed creation */}
                {modalType === "bed" && (
                  <div className="gh-form-group">
                    <label className="gh-form-label">Trực thuộc Lồng Kính *</label>
                    <select
                      name="cageId"
                      value={form.cageId}
                      onChange={updateForm}
                      className="gh-form-select"
                      required
                    >
                      {cages.map((c) => (
                        <option key={c._id} value={c._id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Bed Dimensions, Soil Type & Statuses (For both create bed and edit bed) */}
                {(modalType === "bed" || modalType === "edit_bed") && (
                  <>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                      <div className="gh-form-group">
                        <label className="gh-form-label">Chiều dài (m)</label>
                        <input
                          name="length"
                          type="number"
                          step="0.1"
                          min="0"
                          value={form.length ?? ""}
                          onChange={updateForm}
                          placeholder="Ví dụ: 20"
                          className="gh-form-input"
                        />
                      </div>
                      <div className="gh-form-group">
                        <label className="gh-form-label">Chiều rộng (m)</label>
                        <input
                          name="width"
                          type="number"
                          step="0.1"
                          min="0"
                          value={form.width ?? ""}
                          onChange={updateForm}
                          placeholder="Ví dụ: 1.2"
                          className="gh-form-input"
                        />
                      </div>
                    </div>

                    <div className="gh-form-group">
                      <label className="gh-form-label">Diện tích Luống (m²)</label>
                      <input
                        name="size"
                        type="number"
                        step="0.1"
                        min="0"
                        value={form.size ?? ""}
                        onChange={updateForm}
                        placeholder="Ví dụ: 24 (Tự động tính khi nhập Dài × Rộng)"
                        className="gh-form-input"
                      />
                    </div>

                    <div className="gh-form-group">
                      <label className="gh-form-label">Loại Đất Canh Tác (Soil Type) *</label>
                      <select
                        name="soilType"
                        value={form.soilType || "Loamy"}
                        onChange={updateForm}
                        className="gh-form-select"
                        required
                      >
                        <option value="Loamy">🪴 Đất thịt màu mỡ (Loamy)</option>
                        <option value="Sandy">🏖️ Đất cát pha (Sandy)</option>
                        <option value="Clay">🧱 Đất sét giữ nước (Clay)</option>
                        <option value="Silty">🌊 Đất phù sa / bùn (Silty)</option>
                        <option value="Peaty">🍂 Đất than bùn hữu cơ (Peaty)</option>
                        <option value="Saline">🧂 Đất nhiễm mặn (Saline)</option>
                      </select>
                      <div style={{ fontSize: "11.5px", color: "#64748b", marginTop: "4px" }}>
                        * Phù hợp quy chuẩn canh tác: Loamy, Sandy, Clay, Silty, Peaty, Saline.
                      </div>
                    </div>

                    <div className="gh-form-group">
                      <label className="gh-form-label">Trạng thái Canh Tác</label>
                      <select
                        name="status"
                        value={form.status || "empty"}
                        onChange={updateForm}
                        className="gh-form-select"
                      >
                        {modalType === "edit_bed" ? (
                          <>
                            <option
                              value="planted"
                              disabled={
                                !((editTarget?.item?.crops && editTarget.item.crops.length > 0) || activeCyclesByBed[editTarget?.item?._id])
                              }
                            >
                              🟢 Đang trồng {!((editTarget?.item?.crops && editTarget.item.crops.length > 0) || activeCyclesByBed[editTarget?.item?._id]) ? "(Cần gán cây hoặc có Vụ)" : ""}
                            </option>
                            <option value="empty">⚪ Luống trống</option>
                            <option value="harvested">🟡 Đã thu hoạch</option>
                            <option value="under_renovation">🟠 Đang cải tạo đất</option>
                          </>
                        ) : (
                          <>
                            <option value="empty">⚪ Luống trống (Mặc định cho luống mới)</option>
                            <option value="under_renovation">🟠 Đang cải tạo đất</option>
                          </>
                        )}
                      </select>
                      {modalType === "bed" && (
                        <div style={{ fontSize: "11.5px", color: "#64748b", marginTop: "4px" }}>
                          * Luống mới tạo mặc định ở trạng thái Luống trống. Bạn có thể gán cây hoặc tạo Vụ mùa sau khi tạo luống.
                        </div>
                      )}
                    </div>

                    <div className="gh-form-group">
                      <label className="gh-form-label">Tình trạng Sinh Trưởng</label>
                      {form.status !== "planted" ? (
                        <div style={{
                          padding: "9px 12px",
                          background: "#f8fafc",
                          border: "1px dashed #cbd5e1",
                          borderRadius: "8px",
                          display: "flex",
                          alignItems: "center",
                          gap: "8px"
                        }}>
                          <span style={{
                            padding: "3px 10px",
                            borderRadius: "12px",
                            fontSize: "12px",
                            fontWeight: "600",
                            background: "#f1f5f9",
                            color: "#64748b",
                            border: "1px solid #cbd5e1"
                          }}>
                            ⚪ Chưa canh tác
                          </span>
                          <span style={{ fontSize: "12px", color: "#64748b" }}>
                            (Chỉ mở đánh giá khi luống ở trạng thái &quot;Đang trồng&quot;)
                          </span>
                        </div>
                      ) : (
                        <select
                          name="growthStatus"
                          value={form.growthStatus === "none" ? "good" : (form.growthStatus || "good")}
                          onChange={updateForm}
                          className="gh-form-select"
                        >
                          <option value="excellent">🌟 Rất tốt</option>
                          <option value="good">🌿 Tốt</option>
                          <option value="average">⚠️ Trung bình</option>
                          <option value="poor">🥀 Kém / Cần chú ý</option>
                        </select>
                      )}
                    </div>

                    <div className="gh-form-group">
                      <label className="gh-form-label">Tình trạng Sâu Bệnh</label>
                      <select
                        name="pestStatus"
                        value={form.pestStatus || "none"}
                        onChange={updateForm}
                        className="gh-form-select"
                      >
                        <option value="none">🛡️ Không có</option>
                        <option value="low">🔍 Nhẹ / Thấp</option>
                        <option value="medium">⚠️ Trung bình</option>
                        <option value="high">🚨 Báo động / Cao</option>
                      </select>
                    </div>
                  </>
                )}

                {/* Crop details */}
                {modalType === "crop" && (
                  <>
                    <div className="gh-form-group">
                      <label className="gh-form-label">Thời gian sinh trưởng (ngày)</label>
                      <input
                        name="harvestTime"
                        type="number"
                        min="1"
                        value={form.harvestTime}
                        onChange={updateForm}
                        placeholder="Ví dụ: 60"
                        className="gh-form-input"
                      />
                    </div>

                    <div className="gh-form-group">
                      <label className="gh-form-label">Loại đất thích hợp</label>
                      <select
                        name="soilType"
                        value={form.soilType}
                        onChange={updateForm}
                        className="gh-form-select"
                      >
                        <option value="Loamy">Loamy (Đất thịt)</option>
                        <option value="Clay">Clay (Đất sét)</option>
                        <option value="Sandy">Sandy (Đất cát)</option>
                        <option value="Peaty">Peaty (Đất than bùn)</option>
                        <option value="Saline">Saline (Đất nhiễm mặn)</option>
                      </select>
                    </div>
                  </>
                )}

                {/* Image Upload */}
                <div className="gh-form-group">
                  <label className="gh-form-label">Ảnh đại diện (tùy chọn)</label>

                  {/* Ảnh hiện tại nếu đang chỉnh sửa và chưa chọn file mới */}
                  {editTarget?.item?.image && !image && (
                    <div style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "12px",
                      padding: "10px",
                      background: "#f8fafc",
                      border: "1px solid #e2e8f0",
                      borderRadius: "8px",
                      marginBottom: "10px"
                    }}>
                      <img
                        src={editTarget.item.image}
                        alt="Ảnh hiện tại"
                        style={{
                          width: "56px",
                          height: "56px",
                          borderRadius: "8px",
                          objectFit: "cover",
                          border: "1px solid #cbd5e1",
                          boxShadow: "0 1px 3px rgba(0,0,0,0.08)"
                        }}
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <span style={{
                          fontSize: "11px",
                          fontWeight: "700",
                          padding: "2px 6px",
                          borderRadius: "4px",
                          background: "#dbeafe",
                          color: "#1e40af"
                        }}>
                          Ảnh hiện tại của {editTarget?.item?.name || "đối tượng"}
                        </span>
                        <p style={{ margin: "4px 0 0", fontSize: "12px", color: "#64748b" }}>
                          Đã lưu trên hệ thống. Chọn tệp bên dưới nếu bạn muốn thay đổi bằng ảnh mới.
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Xem trước ảnh mới vừa chọn */}
                  {image && (
                    <div style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "12px",
                      padding: "10px",
                      background: "#f0fdf4",
                      border: "1px solid #86efac",
                      borderRadius: "8px",
                      marginBottom: "10px"
                    }}>
                      <img
                        src={URL.createObjectURL(image)}
                        alt="Xem trước ảnh mới"
                        style={{
                          width: "56px",
                          height: "56px",
                          borderRadius: "8px",
                          objectFit: "cover",
                          border: "1px solid #4ade80",
                          boxShadow: "0 1px 3px rgba(0,0,0,0.08)"
                        }}
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <span style={{
                          fontSize: "11px",
                          fontWeight: "700",
                          padding: "2px 6px",
                          borderRadius: "4px",
                          background: "#dcfce7",
                          color: "#166534"
                        }}>
                          Sẵn sàng tải lên (Mới)
                        </span>
                        <p style={{ margin: "4px 0 0", fontSize: "12px", color: "#166534", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {image.name} ({Math.round(image.size / 1024)} KB)
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setImage(null)}
                        style={{
                          background: "#fee2e2",
                          color: "#b91c1c",
                          border: "1px solid #fca5a5",
                          borderRadius: "6px",
                          padding: "4px 8px",
                          fontSize: "11.5px",
                          cursor: "pointer",
                          fontWeight: "600"
                        }}
                        title="Hủy bỏ ảnh mới vừa chọn"
                      >
                        ✕ Bỏ chọn
                      </button>
                    </div>
                  )}

                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => setImage(e.target.files?.[0] || null)}
                    className="gh-form-input"
                  />
                </div>

                <div className="gh-modal-footer">
                  <button type="button" className="gh-btn-cancel" onClick={closeModal} disabled={saving}>
                    Hủy
                  </button>
                  <LoadingButton
                    type="submit"
                    variant="primary"
                    loading={saving}
                    loadingText="Đang lưu..."
                    icon="💾"
                  >
                    {modalType === "greenhouse" ? "Tạo" : "Lưu Thông Tin"}
                  </LoadingButton>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* ── MODAL XÁC NHẬN BẢO TRÌ NHÀ KÍNH ── */}
      {maintenanceModal.open && (
        <div className="gh-modal-backdrop" onClick={() => setMaintenanceModal({ open: false, greenhouse: null, reason: "" })}>
          <div className="gh-modal-card" style={{ maxWidth: "480px" }} onClick={(e) => e.stopPropagation()}>
            <div className="gh-modal-header">
              <h2 className="gh-modal-title">🛠️ Chuyển sang Đang bảo trì</h2>
              <button
                type="button"
                className="gh-modal-close"
                onClick={() => setMaintenanceModal({ open: false, greenhouse: null, reason: "" })}
              >
                ✕
              </button>
            </div>
            <div className="gh-modal-body" style={{ padding: "20px" }}>
              <p style={{ fontSize: "14px", color: "#475569", marginBottom: "16px", lineHeight: "1.5" }}>
                Bạn đang chuyển nhà kính <strong>"{maintenanceModal.greenhouse?.name}"</strong> sang trạng thái <strong>Đang bảo trì</strong>. Vui lòng ghi rõ nội dung/lý do bảo trì để nhân viên kỹ thuật nắm rõ:
              </p>
              <div className="gh-form-group">
                <label className="gh-form-label">Lý do bảo trì *</label>
                <textarea
                  rows={3}
                  className="gh-form-input"
                  placeholder="Ví dụ: Thay màng PE nóc và khử trùng đất"
                  value={maintenanceModal.reason}
                  onChange={(e) => setMaintenanceModal((prev) => ({ ...prev, reason: e.target.value }))}
                  style={{ resize: "vertical", width: "100%" }}
                  required
                />
              </div>
              <div className="gh-modal-footer" style={{ marginTop: "20px" }}>
                <button
                  type="button"
                  className="gh-btn-cancel"
                  onClick={() => setMaintenanceModal({ open: false, greenhouse: null, reason: "" })}
                  disabled={submittingMaintenance}
                >
                  Hủy
                </button>
                <LoadingButton
                  type="button"
                  variant="primary"
                  loading={submittingMaintenance}
                  loadingText="Đang lưu..."
                  onClick={() => {
                    const r = (maintenanceModal.reason || "").trim() || "Bảo dưỡng định kỳ";
                    handleSaveMaintenanceStatus(maintenanceModal.greenhouse, "MAINTENANCE", r);
                  }}
                >
                  Xác nhận Bảo trì
                </LoadingButton>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL IN TEM QR LUỐNG ── */}
      {qrModalBed && (() => {
        const qrCage = cages.find(
          (c) => (c._id || c.id) === (qrModalBed.cage?._id || qrModalBed.cage?.id || qrModalBed.cage)
        );
        const qrGH = greenhouses.find(
          (gh) => (gh._id || gh.id) === (qrCage?.greenhouse?._id || qrCage?.greenhouse?.id || qrCage?.greenhouse)
        );
        const bedCodeStr = qrModalBed.bedCode || `BED-${String(qrModalBed._id || qrModalBed.id).slice(-6).toUpperCase()}`;
        const qrDataPayload = JSON.stringify({
          id: qrModalBed._id || qrModalBed.id,
          code: bedCodeStr,
          name: qrModalBed.name,
          cage: qrCage?.name || "",
          farm: "Greenhouse Smart Farm"
        });
        const qrImgUrl = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(qrDataPayload)}`;

        return (
          <div className="gh-modal-backdrop" onClick={() => setQrModalBed(null)}>
            <div
              className="gh-modal-card"
              style={{ maxWidth: 440 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="gh-modal-header">
                <h3 className="gh-modal-title">📷 Tem Mã QR Định Danh Luống</h3>
                <button
                  type="button"
                  className="gh-modal-close-btn"
                  onClick={() => setQrModalBed(null)}
                >
                  ✕
                </button>
              </div>

              <div style={{ padding: "20px 24px" }}>
                <div id="bed-qr-print-area" className="gh-qr-print-card">
                  <div className="gh-qr-print-logo">🌿 SMART GREENHOUSE IOT</div>
                  <div className="gh-qr-print-code">{bedCodeStr}</div>
                  <img
                    src={qrImgUrl}
                    alt={`Mã QR ${bedCodeStr}`}
                    className="gh-qr-print-img"
                  />
                  <div style={{ fontWeight: 700, fontSize: "16px", color: "#1e293b", marginBottom: "4px" }}>
                    {qrModalBed.name}
                  </div>
                  <div className="gh-qr-print-meta">
                    <div>Khu vực: <strong>{qrGH?.name || "Khu Nhà Kính"} › {qrCage?.name || "Lồng Canh Tác"}</strong></div>
                    <div>
                      Kích thước: <strong>{qrModalBed.length ? `${qrModalBed.length}m × ${qrModalBed.width || "?"}m` : `${qrModalBed.size || 0} m²`} ({qrModalBed.size || 0} m²)</strong>
                    </div>
                    <div>Sức chứa: <strong>{qrModalBed.maxPlantCapacity || "--"} cây</strong> • Mật độ tối ưu</div>
                    <div style={{ marginTop: "4px", fontSize: "11px", color: "#059669" }}>
                      Loại đất: <strong>{qrModalBed.soilType || "Loamy"}</strong> • Giá thể: {qrModalBed.substrateType || "Đất thịt màu mỡ"}
                    </div>
                  </div>
                </div>

                <div style={{ fontSize: "12px", color: "#64748b", textAlign: "center", marginBottom: "16px" }}>
                  💡 Dán mã này tại đầu luống để kỹ thuật viên quét mã kiểm tra quy trình tưới, nhật ký và tiến độ vụ mùa.
                </div>
              </div>

              <div className="gh-modal-footer" style={{ display: "flex", justifyContent: "space-between" }}>
                <button
                  type="button"
                  className="gh-btn-cancel"
                  onClick={() => setQrModalBed(null)}
                >
                  Đóng
                </button>
                <button
                  type="button"
                  className="gh-btn-submit"
                  style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
                  onClick={() => window.print()}
                >
                  🖨️ In Tem Mã QR Ngay
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
