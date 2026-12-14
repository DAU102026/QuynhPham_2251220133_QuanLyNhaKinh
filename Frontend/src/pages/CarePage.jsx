import { useEffect, useState, useMemo, useRef } from "react";
import * as XLSX from "xlsx";
import api from "../api/client";
import useRealtime from "../hooks/useRealtime";
import usePermission from "../hooks/usePermission";
import DiagnosisSection from "../components/diagnosis/DiagnosisSection";
import useCascadingFilter, { getRefId } from "../hooks/useCascadingFilter";
import CascadingFilterBar from "../components/common/CascadingFilterBar";
import LoadingButton from "../components/common/LoadingButton";
import ActionConfirmModal from "../components/common/ActionConfirmModal";
import PestDetailModal from "../components/pest/PestDetailModal";
import Pagination, { paginateItems } from "../components/common/Pagination";
import "./CarePage.css";

const CARE_PAGE_SIZE = 10;
const PEST_PAGE_SIZE = 12;

export default function CarePage() {
  const { isStaffOrHigher, isManagerOrHigher, user } = usePermission();

  const [activeTab, setActiveTab] = useState("care"); // 'care' | 'pest' | 'diagnosis'
  const [careTasks, setCareTasks] = useState([]);
  const [pests, setPests] = useState([]);
  const [selectedPest, setSelectedPest] = useState(null);
  const [greenhouses, setGreenhouses] = useState([]);
  const [beds, setBeds] = useState([]);
  const [cycles, setCycles] = useState([]);
  const [crops, setCrops] = useState([]);
  const [staffList, setStaffList] = useState([]);

  // View mode and filters
  const [viewMode, setViewMode] = useState("grouped"); // 'grouped' | 'table'
  const [carePage, setCarePage] = useState(1);
  const [pestPage, setPestPage] = useState(1);
  const [myTasksOnly, setMyTasksOnly] = useState(false);
  const [careShiftFilter, setCareShiftFilter] = useState("all"); // 'all' | 'morning' | 'afternoon'
  const [careStatusFilter, setCareStatusFilter] = useState("all"); // 'all' | 'overdue' | 'scheduled' | 'in_progress' | 'completed' | 'delayed' | 'cancelled'
  const [careTypeFilter, setCareTypeFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedWeekOffset, setSelectedWeekOffset] = useState(0);
  const [collapsedDates, setCollapsedDates] = useState({});

  // Pest filters
  const [pestStatusFilter, setPestStatusFilter] = useState("all"); // 'all' | 'monitoring' | 'resolved'
  const [pestSeverityFilter, setPestSeverityFilter] = useState("all"); // 'all' | 'low' | 'medium' | 'high' | 'critical'

  // Modal states for Care operations
  const [completeModal, setCompleteModal] = useState({
    isOpen: false,
    task: null,
    proofImage: null,
    proofImagePreview: "",
    notes: "",
    submitting: false,
  });

  const [delayModal, setDelayModal] = useState({
    isOpen: false,
    task: null,
    reason: "",
    submitting: false,
  });

  const [delegateModal, setDelegateModal] = useState({
    isOpen: false,
    task: null,
    newAssignee: "",
    reason: "",
    submitting: false,
  });

  const [detailModal, setDetailModal] = useState({
    isOpen: false,
    task: null,
  });

  const [previewImage, setPreviewImage] = useState(null);

  // Dropdown More Actions menu for table view
  const [openCareActionMenuId, setOpenCareActionMenuId] = useState(null);

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (!e.target.closest(".care-more-actions-wrapper")) {
        setOpenCareActionMenuId(null);
      }
    };
    document.addEventListener("click", handleOutsideClick);
    return () => document.removeEventListener("click", handleOutsideClick);
  }, []);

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

  const [showCareForm, setShowCareForm] = useState(false);
  const [bedDropdownOpen, setBedDropdownOpen] = useState(false);
  const bedDropdownRef = useRef(null);
  const [showPestForm, setShowPestForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState("success"); // 'success' | 'error' | 'info'

  // Confirmation modal state
  const [confirmModal, setConfirmModal] = useState({
    isOpen: false,
    isLoading: false,
    type: "", // 'cancel_schedule' | 'delete_task' | 'delete_pest'
    data: null,
    title: "",
    message: "",
    confirmText: "",
    confirmClass: "danger",
  });

  // Care task multi-activity form state
  const getTodayStr = () => new Date().toISOString().split("T")[0];

  const [careCommon, setCareCommon] = useState({
    bed: "",
    beds: [],
    cropCycle: "",
    performedBy: user?.name || "Kỹ thuật viên chăm sóc",
    assignedTo: user?._id || user?.id || "",
    taskDate: getTodayStr(),
    shift: "morning", // 'morning' | 'afternoon'
    status: "completed",
    notes: "",
    isRecurring: false,
    frequency: "daily",
    recurringTimes: 3,
  });

  useEffect(() => {
    if (user && !careCommon.assignedTo) {
      setCareCommon((prev) => ({
        ...prev,
        performedBy: prev.performedBy === "Kỹ thuật viên chăm sóc" ? (user.name || "Kỹ thuật viên chăm sóc") : prev.performedBy,
        assignedTo: prev.assignedTo || user._id || user.id || "",
      }));
    }
  }, [user]);

  const taskPresets = [
    { type: "tuoi_nuoc", icon: "💧", label: "Tưới nước", title: "Tưới nước nhỏ giọt", unit: "lít", defAmount: 20 },
    { type: "bon_phan", icon: "🧪", label: "Bón phân", title: "Bón dinh dưỡng Fertigation", unit: "ml", defAmount: 50 },
    { type: "phun_thuoc", icon: "🧴", label: "Phun thuốc", title: "Phun thuốc BVTV / Vi sinh", unit: "bình", defAmount: 1 },
    { type: "tia_canh", icon: "✂️", label: "Tỉa cành / chồi", title: "Tỉa nhánh gốc và lá già", unit: "luống", defAmount: 1 },
    { type: "lam_gian", icon: "🎋", label: "Làm giàn leo", title: "Cố định thân dây leo", unit: "luống", defAmount: 1 },
    { type: "ve_sinh", icon: "🧹", label: "Vệ sinh luống", title: "Vệ sinh giá thể và lối đi", unit: "khu vực", defAmount: 1 },
    { type: "kiem_tra", icon: "🔍", label: "Kiểm tra", title: "Kiểm tra sinh trưởng và rễ", unit: "lần", defAmount: 1 },
    { type: "khac", icon: "⚙️", label: "Việc khác", title: "Hoạt động canh tác khác", unit: "lần", defAmount: 1 },
  ];

  const [careTasksList, setCareTasksList] = useState([
    {
      id: "init_1",
      taskType: "tuoi_nuoc",
      title: "Tưới nước nhỏ giọt ca sáng",
      amount: 20,
      unit: "lít",
      status: "completed",
      notes: "",
    },
  ]);

  const handleCommonStatusChange = (newStatus) => {
    setCareCommon((prev) => ({ ...prev, status: newStatus }));
    setCareTasksList((prev) => prev.map((t) => ({ ...t, status: newStatus })));
  };

  const handleAddTaskRow = (preset) => {
    const item = preset || taskPresets[0];
    setCareTasksList((prev) => [
      ...prev,
      {
        id: `task_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        taskType: item.type,
        title: item.title,
        amount: item.defAmount,
        unit: item.unit,
        status: careCommon.status || "completed",
        notes: "",
      },
    ]);
  };

  const handleRemoveTaskRow = (id) => {
    if (careTasksList.length <= 1) {
      showToast("Ca làm việc cần có ít nhất 1 hoạt động (không thể xóa hết).", "error");
      return;
    }
    setCareTasksList((prev) => prev.filter((t) => t.id !== id));
  };

  const handleUpdateTaskField = (id, field, value) => {
    setCareTasksList((prev) =>
      prev.map((t) => (t.id === id ? { ...t, [field]: value } : t))
    );
  };

  // Pest observation form
  const [pestForm, setPestForm] = useState({
    bed: "",
    cropCycle: "",
    pestType: "",
    severity: "low",
    symptoms: "",
    treatmentMeasure: "Phun dung dịch sinh học tỏi ớt / dầu neem",
    treatmentMethod: "biological",
  });
  const [pestImage, setPestImage] = useState(null);

  const showToast = (msg, type = "success") => {
    setMessage(msg);
    setMessageType(type);
  };

  const loadData = async (isInitial = false) => {
    try {
      const [careRes, pestRes, bedRes, cycleRes, cropRes, ghRes, userRes] = await Promise.all([
        api.get("/care-task?limit=1000", { silent: !isInitial }),
        api.get("/pest?limit=1000", { silent: !isInitial }),
        api.get("/bed?limit=1000", { silent: !isInitial }),
        api.get("/crop-cycle?limit=1000", { silent: !isInitial }),
        api.get("/crop?limit=1000", { silent: !isInitial }),
        api.get("/greenhouse?limit=1000", { silent: !isInitial }),
        api.get("/user?role=staff&limit=1000", { silent: !isInitial }).catch(() => ({ data: { data: [] } })),
      ]);
      setCareTasks(careRes.data?.data || []);
      setPests(pestRes.data?.data || []);
      setBeds(bedRes.data?.data || []);
      setCycles(cycleRes.data?.data || []);
      setCrops(cropRes.data?.data || []);
      setGreenhouses(ghRes.data?.data || []);
      setStaffList(userRes.data?.data || userRes.data?.users || []);
    } catch (err) {
      console.error("Lỗi tải dữ liệu chăm sóc / sâu bệnh:", err);
    }
  };

  useEffect(() => {
    loadData(true);
  }, []);
  useRealtime(() => loadData(false), ["care_task", "pest"]);

  useEffect(() => {
    if (message) {
      const timer = setTimeout(() => setMessage(""), 5000);
      return () => clearTimeout(timer);
    }
  }, [message]);

  // Statistics
  const stats = useMemo(() => {
    const totalCare = careTasks.length;
    const completedCare = careTasks.filter((t) => t.status === "completed").length;
    const scheduledCare = careTasks.filter((t) => t.status === "scheduled" || t.status === "pending").length;
    const inProgressCare = careTasks.filter((t) => t.status === "in_progress").length;
    const delayedCare = careTasks.filter((t) => t.status === "delayed").length;
    const overdueCare = careTasks.filter((t) => t.isOverdue && t.status !== "completed" && t.status !== "cancelled").length;
    const cancelledCare = careTasks.filter((t) => t.status === "cancelled").length;

    const totalPest = pests.length;
    const activePest = pests.filter((p) => p.status !== "resolved").length;
    const resolvedPest = pests.filter((p) => p.status === "resolved").length;
    const criticalPest = pests.filter(
      (p) => p.status !== "resolved" && (p.severity === "high" || p.severity === "critical")
    ).length;

    const controlRate = totalPest > 0 ? Math.round((resolvedPest / totalPest) * 100) : 100;

    return {
      totalCare,
      completedCare,
      scheduledCare,
      inProgressCare,
      delayedCare,
      overdueCare,
      cancelledCare,
      totalPest,
      activePest,
      resolvedPest,
      criticalPest,
      controlRate,
    };
  }, [careTasks, pests]);

  // Filtered Care Tasks
  const filteredCareTasks = useMemo(() => {
    const curUserId = String(user?._id || user?.id || "");

    return careTasks.filter((task) => {
      // 0. My Tasks Only Filter
      if (myTasksOnly) {
        const assignedId = String(task.assignedTo?._id || task.assignedTo?.id || task.assignedTo || "");
        if (assignedId !== curUserId) return false;
      }

      // 1. Cascading Greenhouse filter
      if (cascadeFilters.greenhouseId !== "all") {
        let taskGhId = getRefId(task.greenhouse);
        if (!taskGhId && task.bed) {
          const bedObj = beds.find((b) => String(b._id || b.id) === getRefId(task.bed));
          taskGhId = getRefId(bedObj?.greenhouse);
        }
        if (!taskGhId && task.cropCycle) {
          const cycleObj = cycles.find((c) => String(c._id || c.id) === getRefId(task.cropCycle));
          taskGhId = getRefId(cycleObj?.greenhouse);
        }
        if (taskGhId !== String(cascadeFilters.greenhouseId)) return false;
      }

      // 2. Cascading Bed filter
      if (cascadeFilters.bedId !== "all") {
        const bId = getRefId(task.bed);
        if (bId !== String(cascadeFilters.bedId)) return false;
      }

      // 4. Cascading CropCycle filter
      if (cascadeFilters.cropCycleId !== "all") {
        const cId = getRefId(task.cropCycle);
        if (cId !== String(cascadeFilters.cropCycleId)) return false;
      }

      // 5. Cascading Crop filter
      if (cascadeFilters.cropName !== "all") {
        let taskCropName = "";
        if (task.cropCycle) {
          const cycleObj = cycles.find((c) => String(c._id || c.id) === getRefId(task.cropCycle));
          taskCropName = cycleObj?.crop?.name || (typeof cycleObj?.crop === "string" ? cycleObj?.crop : "");
        }
        if (!taskCropName && task.bed) {
          const bedObj = beds.find((b) => String(b._id || b.id) === getRefId(task.bed));
          if (Array.isArray(bedObj?.crops)) {
            const hasCrop = bedObj.crops.some((cr) => {
              const name = typeof cr === "object" ? cr.name : cr;
              return String(name).toLowerCase() === cascadeFilters.cropName.toLowerCase();
            });
            if (hasCrop) taskCropName = cascadeFilters.cropName;
          }
        }
        if (taskCropName.toLowerCase() !== cascadeFilters.cropName.toLowerCase()) {
          return false;
        }
      }

      // 6. Shift Filter
      if (careShiftFilter !== "all") {
        const taskShift = task.shift || "morning";
        if (taskShift !== careShiftFilter) return false;
      }

      // 7. Status Filter (including 'overdue')
      if (careStatusFilter !== "all") {
        if (careStatusFilter === "overdue") {
          if (!task.isOverdue || task.status === "completed" || task.status === "cancelled") {
            return false;
          }
        } else if (careStatusFilter === "scheduled") {
          if (task.status !== "scheduled" && task.status !== "pending") return false;
        } else if (task.status !== careStatusFilter) {
          return false;
        }
      }

      // 8. Type Filter
      if (careTypeFilter !== "all" && task.taskType !== careTypeFilter) {
        return false;
      }

      // 9. Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const titleMatch = task.title?.toLowerCase().includes(q);
        const bedMatch = task.bed?.name?.toLowerCase().includes(q);
        const ghMatch = task.greenhouse?.name?.toLowerCase().includes(q);
        const cycleMatch = task.cropCycle?.cycleCode?.toLowerCase().includes(q);
        const performerMatch = task.performedBy?.toLowerCase().includes(q);
        const assignedMatch = task.assignedTo?.name?.toLowerCase().includes(q);
        const notesMatch = task.notes?.toLowerCase().includes(q);
        if (!titleMatch && !bedMatch && !ghMatch && !cycleMatch && !performerMatch && !assignedMatch && !notesMatch) {
          return false;
        }
      }
      return true;
    });
  }, [careTasks, myTasksOnly, cascadeFilters, careShiftFilter, careStatusFilter, careTypeFilter, searchQuery, beds, cycles, user]);

  const paginatedCareTasks = useMemo(
    () => paginateItems(filteredCareTasks, carePage, CARE_PAGE_SIZE),
    [filteredCareTasks, carePage]
  );

  // Grouped Care Tasks: Date -> Shift -> Location -> Activities
  const groupedCareTasks = useMemo(() => {
    const groups = {};

    paginatedCareTasks.forEach((task) => {
      // Determine date key
      let dateKey = task.taskDate;
      if (!dateKey && task.performedAt) {
        dateKey = new Date(task.performedAt).toISOString().split("T")[0];
      }
      if (!dateKey && task.createdAt) {
        dateKey = new Date(task.createdAt).toISOString().split("T")[0];
      }
      if (!dateKey) dateKey = "Chưa có ngày";

      if (!groups[dateKey]) {
        groups[dateKey] = {
          dateStr: dateKey,
          shifts: {
            morning: { label: "Ca Sáng (07:00 - 11:30)", key: "morning", locations: {} },
            afternoon: { label: "Ca Chiều (13:30 - 17:30)", key: "afternoon", locations: {} },
          },
        };
      }

      const shiftKey = task.shift === "afternoon" ? "afternoon" : "morning";
      const shiftObj = groups[dateKey].shifts[shiftKey];

      // Determine Location key (Greenhouse + Bed)
      const ghName = task.greenhouse?.name || "Nhà kính";
      const bedName = task.bed?.name || "Luống canh tác";
      const locKey = `${ghName} — ${bedName}`;

      if (!shiftObj.locations[locKey]) {
        shiftObj.locations[locKey] = {
          greenhouseName: ghName,
          bedName: bedName,
          cropCycle: task.cropCycle,
          tasks: [],
        };
      }

      shiftObj.locations[locKey].tasks.push(task);
    });

    // Convert to sorted array of dates descending
    const sortedDates = Object.keys(groups).sort((a, b) => b.localeCompare(a));
    return sortedDates.map((d) => groups[d]);
  }, [paginatedCareTasks]);

  useEffect(() => {
    setCarePage(1);
  }, [activeTab, viewMode, searchQuery, myTasksOnly, careShiftFilter, careStatusFilter, careTypeFilter, cascadeFilters]);

  useEffect(() => {
    setPestPage(1);
  }, [activeTab, searchQuery, pestStatusFilter, pestSeverityFilter, cascadeFilters]);

  useEffect(() => {
    if (!bedDropdownOpen) return;
    const handleClickOutside = (event) => {
      if (bedDropdownRef.current && !bedDropdownRef.current.contains(event.target)) {
        setBedDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [bedDropdownOpen]);

  useEffect(() => {
    if (!showCareForm) setBedDropdownOpen(false);
  }, [showCareForm]);

  const filteredCareCycles = useMemo(() => {
    const selectedBedIds = new Set(
      (careCommon.beds?.length ? careCommon.beds : careCommon.bed ? [careCommon.bed] : []).map((id) => String(id))
    );
    if (selectedBedIds.size === 0) return [];
    return cycles.filter((c) => {
      if (c.status !== "ACTIVE" && c.status !== "HARVESTING") return false;
      const primaryBedId = String(c.bed?._id || c.bed || "");
      if (primaryBedId && selectedBedIds.has(primaryBedId)) return true;
      if (Array.isArray(c.allocations)) {
        return c.allocations.some((a) => {
          const allocBedId = String(a.bed?._id || a.bed || a.bedId || "");
          return allocBedId && selectedBedIds.has(allocBedId);
        });
      }
      return false;
    });
  }, [cycles, careCommon.beds, careCommon.bed]);

  useEffect(() => {
    if (careCommon.cropCycle && !filteredCareCycles.some((c) => String(c._id) === String(careCommon.cropCycle))) {
      setCareCommon((prev) => ({ ...prev, cropCycle: "" }));
    }
  }, [careCommon.cropCycle, filteredCareCycles]);

  // Filtered Pests
  const filteredPests = useMemo(() => {
    return pests.filter((pest) => {
      // 1. Cascading Greenhouse filter
      if (cascadeFilters.greenhouseId !== "all") {
        let pestGhId = "";
        if (pest.bed) {
          const bedObj = beds.find((b) => String(b._id || b.id) === getRefId(pest.bed));
          pestGhId = getRefId(bedObj?.greenhouse);
        }
        if (!pestGhId && pest.cropCycle) {
          const cycleObj = cycles.find((c) => String(c._id || c.id) === getRefId(pest.cropCycle));
          pestGhId = getRefId(cycleObj?.greenhouse);
        }
        if (pestGhId !== String(cascadeFilters.greenhouseId)) return false;
      }

      // 2. Cascading Bed filter (Pest)
      if (cascadeFilters.bedId !== "all") {
        const bId = getRefId(pest.bed);
        if (bId !== String(cascadeFilters.bedId)) return false;
      }

      // 4. Cascading CropCycle filter
      if (cascadeFilters.cropCycleId !== "all") {
        const cId = getRefId(pest.cropCycle);
        if (cId !== String(cascadeFilters.cropCycleId)) return false;
      }

      // 5. Status Filter
      if (pestStatusFilter === "monitoring" && pest.status === "resolved") return false;
      if (pestStatusFilter === "resolved" && pest.status !== "resolved") return false;

      // 6. Severity Filter
      if (pestSeverityFilter !== "all" && pest.severity !== pestSeverityFilter) {
        return false;
      }

      // 7. Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const typeMatch = pest.pestType?.toLowerCase().includes(q);
        const bedMatch = pest.bed?.name?.toLowerCase().includes(q);
        const cycleMatch = pest.cropCycle?.name?.toLowerCase().includes(q) || pest.cropCycle?.cycleCode?.toLowerCase().includes(q);
        const symptomMatch = pest.symptoms?.toLowerCase().includes(q);
        const measureMatch = pest.treatment?.measure?.toLowerCase().includes(q);
        if (!typeMatch && !bedMatch && !cycleMatch && !symptomMatch && !measureMatch) {
          return false;
        }
      }
      return true;
    });
  }, [pests, cascadeFilters, pestStatusFilter, pestSeverityFilter, searchQuery, beds, cycles]);

  // Create Care Task
  const handleCreateCareTask = async (e) => {
    e.preventDefault();
    if (!isStaffOrHigher) {
      showToast("Bạn không có quyền thực hiện. Yêu cầu quyền Kỹ thuật viên (Staff) trở lên.", "error");
      return;
    }
    const selectedBedIds = (careCommon.beds && careCommon.beds.length > 0)
      ? careCommon.beds
      : (careCommon.bed ? [careCommon.bed] : []);

    if (selectedBedIds.length === 0) {
      showToast("Vui lòng chọn ít nhất một luống canh tác thực hiện.", "error");
      return;
    }

    if (careTasksList.length === 0) {
      showToast("Ca làm việc cần có ít nhất 1 hoạt động.", "error");
      return;
    }

    const invalidTask = careTasksList.find((t) => !t.title.trim());
    if (invalidTask) {
      showToast("Vui lòng nhập đầy đủ tiêu đề cho tất cả các hoạt động.", "error");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        beds: selectedBedIds,
        bed: selectedBedIds[0],
        cropCycle: careCommon.cropCycle ? careCommon.cropCycle : null,
        performedBy: careCommon.performedBy,
        assignedTo: careCommon.assignedTo || null,
        taskDate: careCommon.taskDate || getTodayStr(),
        shift: careCommon.shift || "morning",
        status: careCommon.status || "completed",
        notes: careCommon.notes,
        isRecurring: careCommon.isRecurring,
        frequency: careCommon.frequency,
        recurringTimes: Number(careCommon.recurringTimes) || 3,
        tasks: careTasksList.map((t) => ({
          taskType: t.taskType,
          title: t.title,
          amount: Number(t.amount) || 0,
          unit: t.unit,
          status: t.status || careCommon.status || "completed",
          notes: t.notes,
        })),
      };

      const res = await api.post("/care-task", payload);
      const created = res.data?.data || res.data;
      if (created) {
        if (Array.isArray(created)) {
          setCareTasks((prev) => [...created, ...prev]);
        } else {
          setCareTasks((prev) => [created, ...prev]);
        }
      }
      showToast(`Ghi nhận thành công ca làm việc với ${careTasksList.length} hoạt động trên ${selectedBedIds.length} luống!`, "success");
      setShowCareForm(false);
      setCareCommon({
        bed: "",
        beds: [],
        cropCycle: "",
        performedBy: user?.name || "Kỹ thuật viên chăm sóc",
        assignedTo: user?._id || user?.id || "",
        taskDate: getTodayStr(),
        shift: "morning",
        status: "completed",
        notes: "",
        isRecurring: false,
        frequency: "daily",
        recurringTimes: 3,
      });
      setCareTasksList([
        {
          id: "init_1",
          taskType: "tuoi_nuoc",
          title: "Tưới nước nhỏ giọt ca sáng",
          amount: 20,
          unit: "lít",
          status: "completed",
          notes: "",
        },
      ]);
      loadData(false);
    } catch (err) {
      showToast(err?.response?.data?.message || "Lỗi ghi nhận chăm sóc.", "error");
    } finally {
      setSaving(false);
    }
  };

  // Operation Handlers: Start, Complete, Delay, Delegate, Send Reminders
  const handleStartTask = async (task) => {
    if (task.isLocked) {
      showToast("Hồ sơ canh tác này đã được khóa sổ và ghi nhận lên Blockchain. Không thể chỉnh sửa.", "error");
      return;
    }
    try {
      await api.put(`/care-task/${task._id}`, { status: "in_progress" });
      setCareTasks((prev) =>
        prev.map((t) => (t._id === task._id ? { ...t, status: "in_progress", actualStartTime: new Date().toISOString() } : t))
      );
      showToast(`Đã bắt đầu thực hiện ca "${task.title}".`, "success");
    } catch (err) {
      showToast(err?.response?.data?.message || "Không thể cập nhật trạng thái.", "error");
    }
  };

  const handleOpenCompleteModal = (task) => {
    if (task.isLocked) {
      showToast("Hồ sơ canh tác này đã được khóa sổ và ghi nhận lên Blockchain. Không thể chỉnh sửa.", "error");
      return;
    }
    setCompleteModal({
      isOpen: true,
      task,
      proofImage: null,
      proofImagePreview: "",
      notes: task.notes || "",
      submitting: false,
    });
  };

  const handleProofImageChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Check size <= 5MB
    if (file.size > 5 * 1024 * 1024) {
      showToast("Kích thước ảnh chụp minh chứng tối đa là 5MB.", "error");
      return;
    }

    const reader = new FileReader();
    reader.onload = (uploadEvent) => {
      setCompleteModal((prev) => ({
        ...prev,
        proofImage: file,
        proofImagePreview: uploadEvent.target.result,
      }));
    };
    reader.readAsDataURL(file);
  };

  const handleConfirmComplete = async () => {
    const { task, proofImagePreview, notes } = completeModal;
    if (!task) return;

    setCompleteModal((prev) => ({ ...prev, submitting: true }));
    try {
      const payload = {
        status: "completed",
        notes: notes,
      };
      if (proofImagePreview) {
        payload.proofImages = [proofImagePreview];
      }
      const res = await api.put(`/care-task/${task._id}`, payload);
      const updated = res.data?.data || res.data;
      setCareTasks((prev) => prev.map((t) => (t._id === task._id ? { ...t, ...updated, status: "completed" } : t)));
      showToast(`Đã xác nhận hoàn thành công việc "${task.title}" kèm minh chứng thực địa!`, "success");
      setCompleteModal({
        isOpen: false,
        task: null,
        proofImage: null,
        proofImagePreview: "",
        notes: "",
        submitting: false,
      });
      loadData(false);
    } catch (err) {
      showToast(err?.response?.data?.message || "Lỗi cập nhật hoàn thành.", "error");
      setCompleteModal((prev) => ({ ...prev, submitting: false }));
    }
  };

  const handleOpenDelayModal = (task) => {
    if (task.isLocked) {
      showToast("Hồ sơ canh tác này đã được khóa sổ và ghi nhận lên Blockchain. Không thể chỉnh sửa.", "error");
      return;
    }
    setDelayModal({
      isOpen: true,
      task,
      reason: "",
      submitting: false,
    });
  };

  const handleConfirmDelay = async () => {
    const { task, reason } = delayModal;
    if (!task) return;
    if (!reason || !reason.trim()) {
      showToast("Vui lòng nhập lý do tạm hoãn công việc (Bắt buộc theo quy trình VietGAP).", "error");
      return;
    }

    setDelayModal((prev) => ({ ...prev, submitting: true }));
    try {
      const res = await api.put(`/care-task/${task._id}`, {
        status: "delayed",
        delayReason: reason.trim(),
      });
      const updated = res.data?.data || res.data;
      setCareTasks((prev) => prev.map((t) => (t._id === task._id ? { ...t, ...updated, status: "delayed", delayReason: reason } : t)));
      showToast(`Đã ghi nhận tạm hoãn công việc "${task.title}".`, "success");
      setDelayModal({
        isOpen: false,
        task: null,
        reason: "",
        submitting: false,
      });
      loadData(false);
    } catch (err) {
      showToast(err?.response?.data?.message || "Lỗi tạm hoãn công việc.", "error");
      setDelayModal((prev) => ({ ...prev, submitting: false }));
    }
  };

  const handleOpenDelegateModal = (task) => {
    if (!isManagerOrHigher) {
      showToast("Chỉ Quản lý (Manager) mới có quyền chuyển giao công việc.", "error");
      return;
    }
    if (task.isLocked) {
      showToast("Hồ sơ canh tác này đã được khóa sổ và ghi nhận lên Blockchain. Không thể chỉnh sửa.", "error");
      return;
    }
    setDelegateModal({
      isOpen: true,
      task,
      newAssignee: "",
      reason: "",
      submitting: false,
    });
  };

  const handleConfirmDelegate = async () => {
    const { task, newAssignee, reason } = delegateModal;
    if (!task) return;
    if (!newAssignee) {
      showToast("Vui lòng chọn nhân viên tiếp nhận công việc.", "error");
      return;
    }

    setDelegateModal((prev) => ({ ...prev, submitting: true }));
    try {
      const res = await api.post(`/care-task/${task._id}/delegate`, {
        newAssigneeId: newAssignee,
        reason: reason.trim() || "Điều phối công việc theo ca",
      });
      const updated = res.data?.data || res.data;
      setCareTasks((prev) => prev.map((t) => (t._id === task._id ? { ...t, ...updated } : t)));
      showToast(`Đã chuyển giao công việc "${task.title}" cho nhân viên mới và thông báo riêng!`, "success");
      setDelegateModal({
        isOpen: false,
        task: null,
        newAssignee: "",
        reason: "",
        submitting: false,
      });
      loadData(false);
    } catch (err) {
      showToast(err?.response?.data?.message || "Không thể chuyển giao công việc (Kiểm tra phân công nhà kính).", "error");
      setDelegateModal((prev) => ({ ...prev, submitting: false }));
    }
  };

  const handleSendShiftReminders = async () => {
    try {
      const res = await api.post("/care-task/send-reminders", { shift: careShiftFilter !== "all" ? careShiftFilter : null });
      showToast(res.data?.message || "Đã gửi thông báo nhắc việc ca thành công!", "success");
    } catch (err) {
      showToast(err?.response?.data?.message || "Lỗi gửi nhắc việc ca.", "error");
    }
  };

  // Client-side VietGAP Excel Export
  const handleExportVietGAPExcel = () => {
    try {
      const rows = [
        [
          "STT",
          "Ngày thực hiện",
          "Ca làm việc",
          "Nhà kính",
          "Luống canh tác",
          "Mã vụ mùa",
          "Hoạt động",
          "Tiêu đề chi tiết",
          "Định lượng",
          "Đơn vị",
          "Người thực hiện",
          "Người được giao",
          "Trạng thái",
          "Tình trạng quá hạn",
          "Ghi chú / Lý do hoãn",
          "Khóa Blockchain",
        ],
      ];

      filteredCareTasks.forEach((t, idx) => {
        const ghName = t.greenhouse?.name || "Nhà kính";
        const bedName = t.bed?.name || "Luống";
        const cycleCode = t.cropCycle?.cycleCode || "";
        const shiftDisplay = t.shift === "afternoon" ? "Ca Chiều (13:30 - 17:30)" : "Ca Sáng (07:00 - 11:30)";
        const statusDisplay =
          t.status === "completed"
            ? "Đã hoàn thành"
            : t.status === "in_progress"
            ? "Đang thực hiện"
            : t.status === "delayed"
            ? "Tạm hoãn"
            : t.status === "cancelled"
            ? "Đã hủy"
            : "Chờ thực hiện";
        const overdueDisplay = t.isOverdue ? `Quá hạn ${t.overdueDays} ngày` : "Đúng hạn";
        const lockedDisplay = t.isLocked ? "Đã khóa (Blockchain)" : "Chưa khóa";
        const noteText = t.delayReason ? `[Hoãn]: ${t.delayReason}` : t.notes || "";

        rows.push([
          idx + 1,
          t.taskDate || (t.performedAt ? t.performedAt.split("T")[0] : ""),
          shiftDisplay,
          ghName,
          bedName,
          cycleCode,
          t.taskType || "",
          t.title || "",
          t.amount || 0,
          t.unit || "",
          t.performedBy || "",
          t.assignedTo?.name || "",
          statusDisplay,
          overdueDisplay,
          noteText,
          lockedDisplay,
        ]);
      });

      const ws = XLSX.utils.aoa_to_sheet(rows);
      // Auto col widths
      ws["!cols"] = [
        { wch: 6 },
        { wch: 14 },
        { wch: 22 },
        { wch: 18 },
        { wch: 16 },
        { wch: 14 },
        { wch: 14 },
        { wch: 28 },
        { wch: 12 },
        { wch: 10 },
        { wch: 20 },
        { wch: 20 },
        { wch: 16 },
        { wch: 16 },
        { wch: 30 },
        { wch: 20 },
      ];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "NhatKy_VietGAP");
      XLSX.writeFile(wb, `NhatKy_ChamSoc_VietGAP_${getTodayStr()}.xlsx`);
      showToast("Xuất file Excel nhật ký chăm sóc VietGAP thành công!", "success");
    } catch (err) {
      console.error("Export error:", err);
      showToast("Lỗi khi xuất file Excel.", "error");
    }
  };

  // Create Pest Observation
  const handleCreatePest = async (e) => {
    e.preventDefault();
    if (!isStaffOrHigher) {
      showToast("Bạn không có quyền thực hiện. Yêu cầu quyền Kỹ thuật viên (Staff) trở lên.", "error");
      return;
    }
    if (!pestForm.bed || !pestForm.pestType) {
      showToast("Vui lòng chọn luống và tên loại sâu bệnh.", "error");
      return;
    }

    setSaving(true);
    try {
      const formData = new FormData();
      formData.append("bed", pestForm.bed);
      if (pestForm.cropCycle) formData.append("cropCycle", pestForm.cropCycle);
      formData.append("pestType", pestForm.pestType);
      formData.append("severity", pestForm.severity);
      formData.append("symptoms", pestForm.symptoms);
      if (pestForm.treatmentMeasure) {
        formData.append("treatment[measure]", pestForm.treatmentMeasure);
        formData.append("treatment[method]", pestForm.treatmentMethod);
        formData.append("treatment[result]", "monitoring");
      }
      if (pestImage) {
        formData.append("image", pestImage);
      }

      const res = await api.post("/pest", formData);
      const created = res.data?.data;
      if (created) {
        setPests((prev) => [created, ...prev]);
      }
      showToast("Ghi nhận phát hiện dịch hại IPM thành công!", "success");
      setShowPestForm(false);
      setPestImage(null);
      setPestForm({
        bed: "",
        cropCycle: "",
        pestType: "",
        severity: "low",
        symptoms: "",
        treatmentMeasure: "Phun dung dịch sinh học tỏi ớt / dầu neem",
        treatmentMethod: "biological",
      });
      loadData(false);
    } catch (err) {
      showToast(err?.response?.data?.message || "Lỗi ghi nhận sâu bệnh.", "error");
    } finally {
      setSaving(false);
    }
  };

  // Trigger Cancel Schedule
  const triggerCancelSchedule = (task) => {
    if (task.isLocked) {
      showToast("Hồ sơ canh tác này đã được khóa sổ và ghi nhận lên Blockchain. Không thể chỉnh sửa.", "error");
      return;
    }
    setConfirmModal({
      isOpen: true,
      type: "cancel_schedule",
      data: task,
      title: "Xác nhận hủy lịch chăm sóc",
      message: `Bạn có chắc chắn muốn hủy lịch công việc "${task.title}" tại ${task.bed?.name || "luống"}? Lịch sẽ được chuyển sang trạng thái "Đã hủy".`,
      confirmText: "🚫 Xác nhận Hủy Lịch",
      confirmClass: "warning",
    });
  };

  // Trigger Delete Task
  const triggerDeleteTask = (task) => {
    if (!isManagerOrHigher) {
      showToast("Nhân viên kỹ thuật không có quyền xóa công việc. Vui lòng liên hệ Quản lý.", "error");
      return;
    }
    if (task.status === "completed") {
      showToast("Không thể xóa hoạt động chăm sóc đã hoàn thành. Hãy dùng chức năng hủy hoặc lưu trữ.", "error");
      return;
    }
    if (task.isLocked) {
      showToast("Hồ sơ canh tác này đã được khóa sổ và ghi nhận lên Blockchain. Không thể xóa.", "error");
      return;
    }
    setConfirmModal({
      isOpen: true,
      type: "delete_task",
      data: task,
      title: "Xác nhận xóa hoạt động chăm sóc",
      message: `Bạn có chắc chắn muốn xóa bản ghi "${task.title}"? Dữ liệu đã xóa sẽ không thể phục hồi.`,
      confirmText: "🗑️ Xóa vĩnh viễn",
      confirmClass: "danger",
    });
  };

  // Trigger Delete Pest
  const triggerDeletePest = (pest) => {
    if (!isStaffOrHigher) {
      showToast("Bạn không có quyền xóa. Yêu cầu quyền Kỹ thuật viên trở lên.", "error");
      return;
    }
    setConfirmModal({
      isOpen: true,
      type: "delete_pest",
      data: pest,
      title: "Xác nhận xóa bản ghi sâu bệnh",
      message: `Bạn có chắc chắn muốn xóa bản ghi dịch hại "${pest.pestType}" tại ${pest.bed?.name || "vườn"}?`,
      confirmText: "🗑️ Xóa bản ghi",
      confirmClass: "danger",
    });
  };

  // Execute Confirmed Modal Action
  const handleModalConfirm = async () => {
    const { type, data } = confirmModal;
    if (!data) return;

    setConfirmModal((prev) => ({ ...prev, isLoading: true }));

    try {
      if (type === "cancel_schedule") {
        await api.put(`/care-task/${data._id}`, { status: "cancelled" });
        setCareTasks((prev) => prev.map((t) => ((t._id || t.id) === data._id ? { ...t, status: "cancelled" } : t)));
        showToast(`Đã hủy lịch chăm sóc "${data.title}" thành công.`, "success");
        loadData(false);
      } else if (type === "delete_task") {
        await api.delete(`/care-task/${data._id}`);
        setCareTasks((prev) => prev.filter((t) => (t._id || t.id) !== data._id));
        showToast("Đã xóa hoạt động chăm sóc thành công.", "success");
        loadData(false);
      } else if (type === "delete_pest") {
        await api.delete(`/pest/${data._id}`);
        setPests((prev) => prev.filter((p) => (p._id || p.id) !== data._id));
        showToast("Đã xóa bản ghi sâu bệnh thành công.", "success");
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
      });
    } catch (err) {
      setConfirmModal((prev) => ({ ...prev, isLoading: false }));
      showToast(err?.response?.data?.message || "Thao tác không thành công.", "error");
    }
  };

  // Quick Resolve Pest / Toggle Status
  const handleResolvePest = async (id, newStatus = "resolved") => {
    if (!isStaffOrHigher) {
      showToast("Bạn không có quyền cập nhật. Yêu cầu quyền Kỹ thuật viên trở lên.", "error");
      return;
    }
    try {
      await api.put(`/pest/${id}`, {
        status: newStatus,
        treatment: { result: newStatus },
      });
      setPests((prev) =>
        prev.map((p) =>
          (p._id || p.id) === id
            ? {
                ...p,
                status: newStatus,
                treatment: { ...(p.treatment || {}), result: newStatus },
              }
            : p
        )
      );
      showToast(
        newStatus === "resolved"
          ? "Đã đánh dấu xử lý sâu bệnh thành công và giải phóng trạng thái luống!"
          : "Đã chuyển ca bệnh sang trạng thái đang theo dõi!",
        "success"
      );
      loadData(false);
      setSelectedPest((prev) =>
        prev && prev._id === id
          ? {
              ...prev,
              status: newStatus,
              treatment: { ...(prev.treatment || {}), result: newStatus },
            }
          : prev
      );
    } catch (err) {
      showToast("Lỗi cập nhật trạng thái xử lý.", "error");
    }
  };

  const taskTypeIcons = {
    tuoi_nuoc: "💧 Tưới nước",
    bon_phan: "🧪 Bón dinh dưỡng (Fertigation)",
    phun_thuoc: "🧴 Phun thuốc / Vi sinh",
    tia_canh: "✂️ Tỉa cành / chồi",
    lam_gian: "🎋 Làm giàn cố định",
    ve_sinh: "🧹 Vệ sinh khu trồng",
    kiem_tra: "🔍 Kiểm tra sinh trưởng",
    khac: "⚙️ Hoạt động khác",
  };

  const getTaskTypeDisplay = (t) => {
    if (t.taskType === "phun_thuoc" || (t.title && /phun|thuốc|diệt nấm|trừ sâu|sinh học|neem|trichoderma/i.test(t.title))) {
      return "🧴 Phun thuốc / Vi sinh";
    }
    if (t.taskType === "bon_phan" || (t.title && /bón|phân|dinh dưỡng|fertigation|npk/i.test(t.title))) {
      return "🧪 Bón dinh dưỡng (Fertigation)";
    }
    if (t.taskType === "tia_canh" || (t.title && /tỉa|chồi|nhánh|lá già/i.test(t.title))) {
      return "✂️ Tỉa cành / chồi";
    }
    if (t.taskType === "lam_gian" || (t.title && /giàn|quấn|cố định/i.test(t.title))) {
      return "🎋 Làm giàn cố định";
    }
    if (t.taskType === "ve_sinh" || (t.title && /vệ sinh|khởi tạo|chuẩn bị|làm đất/i.test(t.title))) {
      return "🧹 Vệ sinh & Chuẩn bị";
    }
    if (t.taskType === "kiem_tra" || (t.title && /kiểm tra|soi|đo/i.test(t.title))) {
      return "🔍 Kiểm tra sinh trưởng";
    }
    if (t.taskType === "tuoi_nuoc" || (t.title && /tưới|nước/i.test(t.title))) {
      return "💧 Tưới nước";
    }
    return taskTypeIcons[t.taskType] || t.title;
  };

  // Helper to toggle collapse date group
  const toggleCollapseDate = (dateKey) => {
    setCollapsedDates((prev) => ({ ...prev, [dateKey]: !prev[dateKey] }));
  };

  return (
    <div className="care-page-container">
      {/* ── 1. HEADER BANNER ── */}
      <div className="care-header-banner">
        <div className="care-banner-left">
          <div className="care-eyebrow">
            <span className="pulse-dot" />
            VẬN HÀNH & BẢO VỆ MÙA VỤ
          </div>
          <h1 className="care-banner-title">Chăm sóc & Quản lý sâu bệnh (IPM)</h1>
          <p className="care-banner-desc">
            Theo dõi nhật ký tưới, bón phân dinh dưỡng Fertigation theo ca (Sáng / Chiều), quản lý công việc phân cấp, ảnh thực địa và khóa sổ VietGAP tự động.
          </p>
        </div>
        <div className="care-banner-actions">
          <button className="care-btn-ghost" onClick={() => loadData()} title="Tải lại dữ liệu mới nhất">
            🔄 Làm mới
          </button>
          {activeTab === "care" ? (
            <button
              className="care-btn-primary"
              onClick={() => {
                if (!isStaffOrHigher) {
                  showToast("Bạn cần quyền Kỹ thuật viên (Staff) trở lên để tạo ca chăm sóc.", "info");
                  return;
                }
                setShowCareForm(!showCareForm);
              }}
            >
              {showCareForm ? "✕ Đóng form" : "+ Ghi nhận ca chăm sóc / tưới"}
            </button>
          ) : activeTab === "pest" ? (
            <button
              className="care-btn-primary"
              onClick={() => {
                if (!isStaffOrHigher) {
                  showToast("Bạn cần quyền Kỹ thuật viên (Staff) trở lên để báo cáo dịch hại.", "info");
                  return;
                }
                setShowPestForm(!showPestForm);
              }}
            >
              {showPestForm ? "✕ Đóng form" : "+ Báo cáo dịch hại mới"}
            </button>
          ) : null}
        </div>
      </div>

      {/* Toast Message */}
      {message && (
        <div className={`toast-message ${messageType === "error" ? "toast-error" : ""}`}>
          {messageType === "error" ? "⚠️ " : messageType === "info" ? "ℹ️ " : "✅ "}
          {message}
        </div>
      )}

      {/* ── 2. EXECUTIVE KPI CARDS ── */}
      <div className="care-kpi-grid">
        <div className="care-kpi-card">
          <div className="care-kpi-icon blue">💧</div>
          <div className="care-kpi-body">
            <span className="care-kpi-label">Tổng hoạt động chăm sóc</span>
            <span className="care-kpi-value">{stats.totalCare}</span>
            <span className="care-kpi-sub">
              {stats.completedCare} ca hoàn thành • {stats.inProgressCare} đang làm
            </span>
          </div>
        </div>

        <div className="care-kpi-card">
          <div className="care-kpi-icon amber">⏰</div>
          <div className="care-kpi-body">
            <span className="care-kpi-label">Lịch trình chờ thực hiện</span>
            <span className="care-kpi-value">{stats.scheduledCare}</span>
            <span className="care-kpi-sub">
              {stats.delayedCare > 0 ? `⚠️ ${stats.delayedCare} ca tạm hoãn` : "Ca sáng & Ca chiều"}
            </span>
          </div>
        </div>

        <div className="care-kpi-card">
          <div className="care-kpi-icon rose">🚨</div>
          <div className="care-kpi-body">
            <span className="care-kpi-label">Công việc quá hạn</span>
            <span className="care-kpi-value" style={{ color: stats.overdueCare > 0 ? "#dc2626" : "inherit" }}>
              {stats.overdueCare}
            </span>
            <span className="care-kpi-sub">
              {stats.overdueCare > 0 ? "⚠️ Cần ưu tiên xử lý ngay!" : "Không có việc tồn đọng"}
            </span>
          </div>
        </div>

        <div className="care-kpi-card">
          <div className="care-kpi-icon emerald">🛡️</div>
          <div className="care-kpi-body">
            <span className="care-kpi-label">Kiểm soát sâu bệnh IPM</span>
            <span className="care-kpi-value">{stats.resolvedPest}/{stats.totalPest}</span>
            <span className="care-kpi-sub">Tỷ lệ khống chế: {stats.controlRate}%</span>
          </div>
        </div>
      </div>

      {/* ── 3. SEGMENTED TABS ── */}
      <div className="care-tabs-toolbar">
        <div className="care-tab-pills">
          <button
            className={`care-tab-btn ${activeTab === "care" ? "active" : ""}`}
            onClick={() => setActiveTab("care")}
          >
            💧 Nhật ký Chăm sóc ({careTasks.length})
          </button>
          <button
            className={`care-tab-btn ${activeTab === "pest" ? "active" : ""}`}
            onClick={() => setActiveTab("pest")}
          >
            🐛 Quản lý Dịch hại IPM ({pests.length})
          </button>
          <button
            className={`care-tab-btn ${activeTab === "diagnosis" ? "active" : ""}`}
            onClick={() => setActiveTab("diagnosis")}
          >
            🔬 Chẩn đoán AI (AI Plant Doctor)
          </button>
        </div>
      </div>

      {/* ── BỘ LỌC PHÂN CẤP THÔNG MINH (CASCADING FILTER) ── */}
      {activeTab === "care" && (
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
          showCropCycle={true}
          showCrop={true}
          extraFilters={
            <>
              <div className="cascading-filter-item">
                <label htmlFor="care-status-filter">📊 Trạng thái</label>
                <select
                  id="care-status-filter"
                  className="cascading-filter-select"
                  value={careStatusFilter}
                  onChange={(e) => setCareStatusFilter(e.target.value)}
                >
                  <option value="all">Tất cả trạng thái ({careTasks.length})</option>
                  <option value="overdue">🚨 Quá hạn ({stats.overdueCare})</option>
                  <option value="scheduled">⏰ Chờ thực hiện ({stats.scheduledCare})</option>
                  <option value="in_progress">⚡ Đang làm ({stats.inProgressCare})</option>
                  <option value="delayed">⏸️ Tạm hoãn ({stats.delayedCare})</option>
                  <option value="completed">✓ Đã hoàn thành ({stats.completedCare})</option>
                  <option value="cancelled">🚫 Đã hủy ({stats.cancelledCare})</option>
                </select>
              </div>

              <div className="cascading-filter-item">
                <label htmlFor="care-shift-filter">🌅 Ca làm</label>
                <select
                  id="care-shift-filter"
                  className="cascading-filter-select"
                  value={careShiftFilter}
                  onChange={(e) => setCareShiftFilter(e.target.value)}
                >
                  <option value="all">Tất cả các ca</option>
                  <option value="morning">🌅 Ca Sáng (07:00 - 11:30)</option>
                  <option value="afternoon">🌇 Ca Chiều (13:30 - 17:30)</option>
                </select>
              </div>

              <div className="cascading-filter-item">
                <label htmlFor="care-type-filter">🧪 Loại công việc</label>
                <select
                  id="care-type-filter"
                  className="cascading-filter-select"
                  value={careTypeFilter}
                  onChange={(e) => setCareTypeFilter(e.target.value)}
                >
                  <option value="all">Tất cả loại việc</option>
                  <option value="tuoi_nuoc">💧 Tưới nước</option>
                  <option value="bon_phan">🧪 Bón phân</option>
                  <option value="phun_thuoc">🧴 Phun thuốc</option>
                  <option value="tia_canh">✂️ Tỉa cành</option>
                  <option value="lam_gian">🎋 Làm giàn</option>
                  <option value="ve_sinh">🧹 Vệ sinh</option>
                  <option value="kiem_tra">🔍 Kiểm tra</option>
                  <option value="khac">⚙️ Việc khác</option>
                </select>
              </div>

              <div className="cascading-filter-item" style={{ flex: "2 1 200px" }}>
                <label htmlFor="care-search-input">🔍 Tìm kiếm</label>
                <input
                  id="care-search-input"
                  type="text"
                  className="cascading-filter-select"
                  placeholder="Tìm hoạt động, luống, người làm..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
            </>
          }
        />
      )}

      {/* ── VIEW TOOLBAR (GROUPED vs TABLE + MY TASKS + EXCEL + REMINDERS) ── */}
      {activeTab === "care" && (
        <div className="care-view-toolbar">
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <div className="care-view-modes">
              <button
                type="button"
                className={`care-view-btn ${viewMode === "grouped" ? "active" : ""}`}
                onClick={() => setViewMode("grouped")}
                title="Xem theo phân cấp Ngày -> Ca Sáng/Chiều -> Nhà kính & Luống"
              >
                📑 Phân Cấp Ca Làm
              </button>
              <button
                type="button"
                className={`care-view-btn ${viewMode === "table" ? "active" : ""}`}
                onClick={() => setViewMode("table")}
                title="Xem danh sách chi tiết dạng bảng"
              >
                📋 Bảng Chi Tiết
              </button>
            </div>

            <label
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                fontSize: "13.5px",
                fontWeight: 600,
                color: myTasksOnly ? "#059669" : "#475569",
                background: myTasksOnly ? "#ecfdf5" : "#f8fafc",
                padding: "6px 14px",
                borderRadius: "8px",
                border: myTasksOnly ? "1px solid #10b981" : "1px solid #cbd5e1",
                cursor: "pointer",
                userSelect: "none",
              }}
            >
              <input
                type="checkbox"
                checked={myTasksOnly}
                onChange={(e) => setMyTasksOnly(e.target.checked)}
              />
              <span>👤 Chỉ xem việc của tôi</span>
            </label>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            {isManagerOrHigher && (
              <button
                type="button"
                className="care-btn-ghost"
                style={{ fontSize: "13px", padding: "6px 12px", background: "#fef3c7", borderColor: "#fde68a", color: "#92400e" }}
                onClick={handleSendShiftReminders}
                title="Gửi thông báo nhắc nhở 30 phút trước ca làm cho nhân viên được giao việc"
              >
                🔔 Nhắc Việc Ca
              </button>
            )}

            <button
              type="button"
              className="care-btn-ghost"
              style={{ fontSize: "13px", padding: "6px 14px", background: "#f0fdf4", borderColor: "#86efac", color: "#166534", fontWeight: 700 }}
              onClick={handleExportVietGAPExcel}
              title="Xuất nhật ký chăm sóc chuẩn VietGAP ra tệp Excel (.xlsx)"
            >
              📊 Xuất Excel VietGAP
            </button>
          </div>
        </div>
      )}

      {/* ── 4. FORM CHĂM SÓC ĐA NHIỆM (MODAL) ── */}
      {showCareForm && activeTab === "care" && (
        <div className="care-modal-overlay" onClick={() => setShowCareForm(false)}>
          <form
            className="care-task-modal-card"
            onSubmit={handleCreateCareTask}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="agri-form-header">
            <div className="agri-header-info">
              <div className="agri-header-icon">💧</div>
              <div className="agri-header-text">
                <h2>Ghi Nhận Ca Chăm Sóc Đa Nhiệm & Lịch Trình</h2>
                <p>
                  Thiết lập ca làm việc (Sáng/Chiều), nhiều hoạt động cùng lúc, hỗ trợ lặp định kỳ và thông báo riêng cho nhân viên
                </p>
              </div>
            </div>
            <button
              type="button"
              className="btn-close-circle"
              onClick={() => setShowCareForm(false)}
              title="Đóng form"
            >
              ✕
            </button>
          </div>

          <div className="agri-form-body">
            {/* Khối 1: Ca làm việc, Thời gian & Nhân sự */}
            <div className="agri-section-card">
              <div className="section-card-title">
                <div className="section-title-left">
                  <span>📍</span> 1. Ca làm việc, Vị trí & Nhân viên phụ trách
                </div>
                <span className="section-badge-hint">Thông tin ca</span>
              </div>
              <div className="agri-grid-4">
                {/* Ngày thực hiện */}
                <div className="agri-field">
                  <label className="agri-label">
                    Ngày thực hiện <span className="agri-required">*</span>
                  </label>
                  <input
                    type="date"
                    className="agri-input"
                    value={careCommon.taskDate}
                    onChange={(e) => setCareCommon({ ...careCommon, taskDate: e.target.value })}
                    required
                  />
                </div>

                {/* Ca làm việc */}
                <div className="agri-field">
                  <label className="agri-label">
                    Ca làm việc <span className="agri-required">*</span>
                  </label>
                  <select
                    className="agri-select"
                    value={careCommon.shift}
                    onChange={(e) => setCareCommon({ ...careCommon, shift: e.target.value })}
                  >
                    <option value="morning">🌅 Ca Sáng (07:00 - 11:30)</option>
                    <option value="afternoon">🌇 Ca Chiều (13:30 - 17:30)</option>
                  </select>
                </div>

                {/* Trạng thái ca */}
                <div className="agri-field">
                  <label className="agri-label">
                    Trạng thái ca làm việc <span className="agri-required">*</span>
                  </label>
                  <select
                    className="agri-select"
                    value={careCommon.status}
                    onChange={(e) => handleCommonStatusChange(e.target.value)}
                  >
                    <option value="completed">✓ Đã hoàn thành (Ghi nhận)</option>
                    <option value="scheduled">⏰ Chờ thực hiện (Lên lịch)</option>
                    <option value="in_progress">⚡ Đang thực hiện</option>
                    <option value="cancelled">🚫 Đã hủy</option>
                  </select>
                </div>

                {/* Người phụ trách */}
                <div className="agri-field">
                  <label className="agri-label">Người phụ trách</label>
                  {isManagerOrHigher && staffList.length > 0 ? (
                    <select
                      className="agri-select"
                      value={careCommon.assignedTo || ""}
                      onChange={(e) => {
                        const selId = e.target.value;
                        const selStaff = staffList.find((s) => (s._id || s.id) === selId);
                        setCareCommon({
                          ...careCommon,
                          assignedTo: selId,
                          performedBy: selStaff ? selStaff.name : (selId ? careCommon.performedBy : "Kỹ thuật viên chăm sóc"),
                        });
                      }}
                    >
                      <option value="">-- Chọn nhân viên phụ trách ca --</option>
                      {staffList.map((s) => {
                        const sId = s._id || s.id;
                        const ghObj = s.greenhouse;
                        const ghName = ghObj?.name || (greenhouses.find((g) => (g._id || g.id) === (ghObj?._id || ghObj))?.name) || "Toàn trại";
                        return (
                          <option key={sId} value={sId}>
                            👨‍🌾 {s.name} ({ghName})
                          </option>
                        );
                      })}
                    </select>
                  ) : (
                    <input
                      className="agri-input"
                      placeholder="Tên kỹ thuật viên..."
                      value={careCommon.performedBy}
                      onChange={(e) => setCareCommon({ ...careCommon, performedBy: e.target.value })}
                      readOnly={!isManagerOrHigher}
                    />
                  )}
                </div>

                {/* Nhà kính (Chọn để lọc luống) */}
                <div className="agri-field">
                  <label className="agri-label">Nhà kính <span className="agri-required">*</span></label>
                  <select
                    className="agri-select"
                    value={careCommon.ghFilter || ""}
                    onChange={(e) => {
                      setBedDropdownOpen(false);
                      setCareCommon({
                        ...careCommon,
                        ghFilter: e.target.value,
                        beds: [],
                        bed: "",
                      });
                    }}
                  >
                    <option value="">-- Chọn nhà kính --</option>
                    {greenhouses.map((gh) => (
                      <option key={gh._id} value={gh._id}>
                        {gh.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Luống canh tác thực hiện (Multi-select Dropdown có checkbox, phụ thuộc Nhà kính) */}
                {(() => {
                  const ghBeds = careCommon.ghFilter
                    ? beds.filter((b) => String(b.greenhouse?._id || b.greenhouse) === String(careCommon.ghFilter))
                    : [];
                  const selectedGhBeds = ghBeds.filter((b) => careCommon.beds.includes(b._id));
                  const triggerLabel = !careCommon.ghFilter
                    ? "-- Vui lòng chọn nhà kính trước --"
                    : ghBeds.length === 0
                    ? "-- Nhà kính này chưa có luống --"
                    : selectedGhBeds.length === 0
                    ? "-- Chọn luống canh tác --"
                    : selectedGhBeds.length <= 2
                    ? selectedGhBeds.map((b) => b.name).join(", ")
                    : `Đã chọn ${selectedGhBeds.length} luống (${selectedGhBeds.slice(0, 2).map((b) => b.name).join(", ")}...)`;

                  return (
                    <div className="agri-field" style={{ gridColumn: "span 2" }} ref={bedDropdownRef}>
                      <label className="agri-label">
                        Luống canh tác thực hiện ({careCommon.beds.length > 0 ? `${careCommon.beds.length} luống đã chọn` : "Chưa chọn"}) <span className="agri-required">*</span>
                      </label>
                      <div className="care-multi-select-wrap">
                        <button
                          type="button"
                          className={`agri-select care-multi-select-trigger ${!careCommon.ghFilter || ghBeds.length === 0 ? "is-disabled" : ""} ${bedDropdownOpen ? "is-open" : ""}`}
                          disabled={!careCommon.ghFilter || ghBeds.length === 0}
                          onClick={() => setBedDropdownOpen((prev) => !prev)}
                          title={selectedGhBeds.map((b) => b.name).join(", ") || triggerLabel}
                        >
                          <span className="care-multi-select-text">{triggerLabel}</span>
                          <span className="care-multi-select-caret">▾</span>
                        </button>

                        {bedDropdownOpen && careCommon.ghFilter && ghBeds.length > 0 && (
                          <div className="care-multi-select-menu">
                            {ghBeds.length > 1 && (
                              <div className="care-multi-select-toolbar">
                                <button
                                  type="button"
                                  className="care-multi-select-action"
                                  onClick={() => {
                                    const allIds = ghBeds.map((b) => b._id);
                                    setCareCommon({
                                      ...careCommon,
                                      beds: allIds,
                                      bed: allIds[0] || "",
                                    });
                                  }}
                                >
                                  ✓ Chọn tất cả ({ghBeds.length})
                                </button>
                                {careCommon.beds.length > 0 && (
                                  <button
                                    type="button"
                                    className="care-multi-select-action clear"
                                    onClick={() => {
                                      setCareCommon({
                                        ...careCommon,
                                        beds: [],
                                        bed: "",
                                      });
                                    }}
                                  >
                                    Bỏ chọn
                                  </button>
                                )}
                              </div>
                            )}

                            <div className="care-multi-select-list">
                              {ghBeds.map((b) => {
                                const isChecked = careCommon.beds.includes(b._id);
                                return (
                                  <label
                                    key={b._id}
                                    className={`care-multi-select-option ${isChecked ? "is-checked" : ""}`}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={isChecked}
                                      onChange={(e) => {
                                        const newBeds = e.target.checked
                                          ? [...careCommon.beds, b._id]
                                          : careCommon.beds.filter((id) => id !== b._id);
                                        setCareCommon({
                                          ...careCommon,
                                          beds: newBeds,
                                          bed: newBeds[0] || "",
                                        });
                                      }}
                                    />
                                    <span>{b.name}</span>
                                  </label>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {/* Vụ trồng liên quan */}
                <div className="agri-field">
                  <label className="agri-label">Vụ trồng liên quan</label>
                  <select
                    className="agri-select"
                    disabled={careCommon.beds.length === 0 && !careCommon.bed}
                    value={careCommon.cropCycle}
                    onChange={(e) => setCareCommon({ ...careCommon, cropCycle: e.target.value })}
                  >
                    <option value="">
                      {careCommon.beds.length === 0 && !careCommon.bed
                        ? "-- Vui lòng chọn luống canh tác trước --"
                        : filteredCareCycles.length === 0
                        ? "-- Không có vụ trồng đang diễn ra trên luống đã chọn --"
                        : "-- Chọn vụ trồng đang diễn ra --"}
                    </option>
                    {filteredCareCycles.map((c) => (
                      <option key={c._id} value={c._id}>
                        {c.cycleCode} — {c.name} ({c.status === "ACTIVE" ? "Đang trồng" : "Đang thu hoạch"})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Tùy chọn lặp lại định kỳ */}
              <div style={{ marginTop: 14, paddingTop: 14, borderTop: "1px dashed #e2e8f0", display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: "13px", fontWeight: 600, color: "#334155", cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={careCommon.isRecurring}
                    onChange={(e) => setCareCommon({ ...careCommon, isRecurring: e.target.checked })}
                  />
                  <span>🔁 Tạo lịch lặp lại định kỳ</span>
                </label>

                {careCommon.isRecurring && (
                  <>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ fontSize: "12.5px", color: "#64748b" }}>Tần suất:</span>
                      <select
                        className="agri-select"
                        style={{ padding: "4px 8px", fontSize: "12px", width: "auto" }}
                        value={careCommon.frequency}
                        onChange={(e) => setCareCommon({ ...careCommon, frequency: e.target.value })}
                      >
                        <option value="daily">Hàng ngày (Daily)</option>
                        <option value="weekly">Hàng tuần (Weekly)</option>
                      </select>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ fontSize: "12.5px", color: "#64748b" }}>Số lần lặp tiếp theo:</span>
                      <input
                        type="number"
                        min="1"
                        max="14"
                        className="agri-input"
                        style={{ padding: "4px 8px", fontSize: "12px", width: "70px" }}
                        value={careCommon.recurringTimes}
                        onChange={(e) => setCareCommon({ ...careCommon, recurringTimes: e.target.value })}
                      />
                      <span style={{ fontSize: "12px", color: "#64748b" }}>lần</span>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Khối 2: Danh sách các hoạt động trong ca */}
            <div className="agri-section-card">
              <div className="section-card-title">
                <div className="section-title-left">
                  <span>⚡</span> 2. Danh sách hoạt động thực hiện trong ca ({careTasksList.length} việc)
                </div>
                <span className="section-badge-hint">Tối thiểu 1 hoạt động</span>
              </div>

              {/* Quick Add Presets */}
              <div className="quick-add-bar">
                <span className="quick-add-label">Thêm nhanh việc:</span>
                {taskPresets.map((preset) => (
                  <button
                    key={preset.type}
                    type="button"
                    className="quick-add-chip"
                    onClick={() => handleAddTaskRow(preset)}
                    title={`Thêm công việc ${preset.label}`}
                  >
                    <span>{preset.icon}</span>
                    <span>+ {preset.label}</span>
                  </button>
                ))}
              </div>

              {/* Task Items Container */}
              <div className="task-items-container">
                {careTasksList.map((task, index) => (
                  <div key={task.id} className="task-row-card">
                    <div className="task-row-header">
                      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                        <div className="task-row-badge">
                          <span>#Việc {index + 1}:</span>
                          <span>{taskPresets.find((p) => p.type === task.taskType)?.icon || "🌱"}</span>
                          <span>{taskPresets.find((p) => p.type === task.taskType)?.label || "Hoạt động"}</span>
                        </div>
                        <span
                          className={`care-badge ${
                            task.status === "scheduled"
                              ? "care-badge-scheduled"
                              : task.status === "cancelled"
                              ? "care-badge-cancelled"
                              : "care-badge-completed"
                          }`}
                        >
                          {task.status === "scheduled"
                            ? "⏰ Chờ thực hiện"
                            : task.status === "cancelled"
                            ? "🚫 Đã hủy"
                            : "✓ Đã hoàn thành"}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="task-row-delete-btn"
                        onClick={() => handleRemoveTaskRow(task.id)}
                        disabled={careTasksList.length <= 1}
                        title={careTasksList.length <= 1 ? "Ca làm việc phải có ít nhất 1 hoạt động" : "Xóa hoạt động này"}
                        style={{
                          opacity: careTasksList.length <= 1 ? 0.4 : 1,
                          cursor: careTasksList.length <= 1 ? "not-allowed" : "pointer",
                        }}
                      >
                        ✕ Xóa việc này
                      </button>
                    </div>

                    <div className="agri-grid-3">
                      <div className="agri-field">
                        <label className="agri-label">Loại hoạt động</label>
                        <select
                          className="agri-select"
                          value={task.taskType}
                          onChange={(e) => {
                            const selectedType = e.target.value;
                            const matched = taskPresets.find((p) => p.type === selectedType);
                            handleUpdateTaskField(task.id, "taskType", selectedType);
                            if (matched) {
                              handleUpdateTaskField(task.id, "unit", matched.unit);
                              if (!task.title || taskPresets.some((p) => p.title === task.title)) {
                                handleUpdateTaskField(task.id, "title", matched.title);
                              }
                            }
                          }}
                        >
                          {taskPresets.map((p) => (
                            <option key={p.type} value={p.type}>
                              {p.icon} {p.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="agri-field" style={{ gridColumn: "span 2" }}>
                        <label className="agri-label">
                          Tiêu đề công việc <span className="agri-required">*</span>
                        </label>
                        <input
                          className="agri-input"
                          placeholder="VD: Tưới nước nhỏ giọt / Bón phân NPK đợt 1 / Tỉa lá già..."
                          value={task.title}
                          onChange={(e) => handleUpdateTaskField(task.id, "title", e.target.value)}
                          required
                        />
                      </div>

                      <div className="agri-field">
                        <label className="agri-label">Định lượng / Liều lượng</label>
                        <input
                          className="agri-input"
                          type="number"
                          min="0"
                          step="0.1"
                          placeholder="20"
                          value={task.amount}
                          onChange={(e) => handleUpdateTaskField(task.id, "amount", e.target.value)}
                        />
                      </div>

                      <div className="agri-field">
                        <label className="agri-label">Đơn vị đo</label>
                        <select
                          className="agri-select"
                          value={task.unit}
                          onChange={(e) => handleUpdateTaskField(task.id, "unit", e.target.value)}
                        >
                          <option value="lít">lít (Liters)</option>
                          <option value="ml">ml (Milliliters)</option>
                          <option value="gram">gram (g)</option>
                          <option value="kg">kg (Kilograms)</option>
                          <option value="luống">luống (Beds)</option>
                          <option value="khu vực">khu vực (Zones)</option>
                          <option value="lần">lần (Times)</option>
                        </select>
                      </div>

                      <div className="agri-field">
                        <label className="agri-label">
                          Trạng thái hoạt động <span className="agri-required">*</span>
                        </label>
                        <select
                          className="agri-select"
                          value={task.status || "completed"}
                          onChange={(e) => handleUpdateTaskField(task.id, "status", e.target.value)}
                        >
                          <option value="completed">✓ Đã hoàn thành</option>
                          <option value="scheduled">⏰ Chờ thực hiện (Lên lịch)</option>
                          <option value="in_progress">⚡ Đang làm</option>
                          <option value="cancelled">🚫 Đã hủy</option>
                        </select>
                      </div>

                      <div className="agri-field" style={{ gridColumn: "1 / -1" }}>
                        <label className="agri-label">Ghi chú cụ thể</label>
                        <input
                          className="agri-input"
                          placeholder="Tỷ lệ pha, vị trí nhánh, lưu ý thực hiện..."
                          value={task.notes}
                          onChange={(e) => handleUpdateTaskField(task.id, "notes", e.target.value)}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <button
                type="button"
                className="btn-add-row-outline"
                onClick={() => handleAddTaskRow(taskPresets[0])}
              >
                ➕ Thêm một hoạt động khác vào ca này
              </button>
            </div>
          </div>

          <div className="agri-form-footer">
            <button type="button" className="btn-ghost" onClick={() => setShowCareForm(false)}>
              Hủy bỏ
            </button>
            <LoadingButton
              type="submit"
              variant="primary"
              loading={saving}
              loadingText={`Đang lưu ${careTasksList.length} hoạt động...`}
              icon="✓"
            >
              Lưu ca làm việc ({careTasksList.length} hoạt động)
            </LoadingButton>
          </div>
        </form>
        </div>
      )}

      {/* ── 5. FORM BÁO CÁO SÂU BỆNH IPM (MODAL) ── */}
      {showPestForm && activeTab === "pest" && (
        <div className="care-modal-overlay" onClick={() => setShowPestForm(false)}>
          <form
            className="care-task-modal-card"
            onSubmit={handleCreatePest}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="agri-form-header">
            <div className="agri-header-info">
              <div className="agri-header-icon" style={{ background: "#78350f" }}>🐛</div>
              <div className="agri-header-text">
                <h2>Báo Cáo Phát Hiện Sâu Bệnh Hại (IPM)</h2>
                <p>Khởi tạo hồ sơ quản lý dịch hại tổng hợp và kích hoạt phác đồ xử lý an toàn sinh học</p>
              </div>
            </div>
            <button
              type="button"
              className="btn-close-circle"
              onClick={() => setShowPestForm(false)}
              title="Đóng form"
            >
              ✕
            </button>
          </div>

          <div className="agri-form-body">
            {/* Khối 1: Mức độ nghiêm trọng */}
            <div className="agri-section-card">
              <div className="section-card-title">
                <div className="section-title-left">
                  <span>⚠️</span> 1. Mức độ nghiêm trọng & Tình trạng lây lan
                </div>
                <span className="section-badge-hint">Đánh giá nguy cơ</span>
              </div>
              <div className="severity-cards-grid">
                {[
                  { id: "low", label: "Thấp", desc: "Xuất hiện lẻ tẻ vài lá", icon: "🟢", cls: "severity-low" },
                  { id: "medium", label: "Trung bình", desc: "Bắt đầu lan cục bộ", icon: "🟡", cls: "severity-medium" },
                  { id: "high", label: "Cao", desc: "Lan rộng toàn luống", icon: "🟠", cls: "severity-high" },
                  { id: "critical", label: "Nguy cấp", desc: "Nguy cơ bùng phát dịch", icon: "🔴", cls: "severity-critical" },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`severity-card-btn ${item.cls} ${pestForm.severity === item.id ? `active ${item.cls}` : ""}`}
                    onClick={() => setPestForm({ ...pestForm, severity: item.id })}
                  >
                    <span>{item.icon}</span>
                    <strong>{item.label}</strong>
                    <small>{item.desc}</small>
                  </button>
                ))}
              </div>
            </div>

            {/* Khối 2: Thông tin dịch hại & Vị trí */}
            <div className="agri-section-card">
              <div className="section-card-title">
                <div className="section-title-left">
                  <span>🔍</span> 2. Thông tin dịch hại & Vị trí phát hiện
                </div>
                <span className="section-badge-hint">Chẩn đoán</span>
              </div>
              <div className="agri-grid-3">
                <div className="agri-field">
                  <label className="agri-label">
                    Tên loại sâu bệnh hại <span className="agri-required">*</span>
                  </label>
                  <input
                    className="agri-input"
                    placeholder="VD: Bọ trĩ, Nhện đỏ, Bệnh phấn trắng..."
                    value={pestForm.pestType}
                    onChange={(e) => setPestForm({ ...pestForm, pestType: e.target.value })}
                    required
                  />
                </div>

                <div className="agri-field">
                  <label className="agri-label">
                    Luống bị ảnh hưởng <span className="agri-required">*</span>
                  </label>
                  <select
                    className="agri-select"
                    value={pestForm.bed}
                    onChange={(e) => setPestForm({ ...pestForm, bed: e.target.value })}
                    required
                  >
                    <option value="">-- Chọn luống --</option>
                    {beds.map((b) => (
                      <option key={b._id} value={b._id}>
                        {b.name} ({b.status})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="agri-field">
                  <label className="agri-label">Vụ trồng liên quan</label>
                  <select
                    className="agri-select"
                    value={pestForm.cropCycle}
                    onChange={(e) => setPestForm({ ...pestForm, cropCycle: e.target.value })}
                  >
                    <option value="">-- Chọn vụ trồng --</option>
                    {cycles.map((c) => (
                      <option key={c._id} value={c._id}>
                        {c.cycleCode} — {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="agri-field agri-field--full">
                  <label className="agri-label">Triệu chứng quan sát được thực tế</label>
                  <textarea
                    className="agri-textarea"
                    placeholder="Mô tả chi tiết: Đọt non bị quăn, mặt dưới lá có đốm nâu xám hoặc mạng tơ, rầy bám thân cây..."
                    value={pestForm.symptoms}
                    onChange={(e) => setPestForm({ ...pestForm, symptoms: e.target.value })}
                  />
                </div>
              </div>
            </div>

            {/* Khối 3: Phác đồ xử lý IPM */}
            <div className="agri-section-card">
              <div className="section-card-title">
                <div className="section-title-left">
                  <span>🌿</span> 3. Phác đồ xử lý dịch hại tổng hợp (IPM)
                </div>
                <span className="section-badge-hint">Biện pháp kiểm soát</span>
              </div>
              <div className="agri-grid-2">
                <div className="agri-field agri-field--full">
                  <label className="agri-label">Phương pháp xử lý khuyến nghị</label>
                  <div className="method-pills-group">
                    {[
                      { id: "biological", label: "🌿 Sinh học (Biological - Khuyến nghị)" },
                      { id: "physical", label: "🪤 Cơ học / Bẫy dính (Physical)" },
                      { id: "cultural", label: "🌾 Canh tác / Tỉa bỏ (Cultural)" },
                      { id: "chemical", label: "🧪 Hóa học an toàn (Chemical)" },
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        className={`method-pill-btn ${pestForm.treatmentMethod === m.id ? "active" : ""}`}
                        onClick={() => setPestForm({ ...pestForm, treatmentMethod: m.id })}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="agri-field agri-field--full">
                  <label className="agri-label">Biện pháp xử lý & Liều lượng dự kiến</label>
                  <input
                    className="agri-input"
                    placeholder="VD: Phun tinh dầu neem hữu cơ tỷ lệ 1:200 kết hợp bẫy dính vàng"
                    value={pestForm.treatmentMeasure}
                    onChange={(e) => setPestForm({ ...pestForm, treatmentMeasure: e.target.value })}
                  />
                </div>
              </div>
            </div>

            {/* Khối 4: Tải ảnh chụp thực địa */}
            <div className="agri-section-card">
              <div className="section-card-title">
                <div className="section-title-left">
                  <span>📸</span> 4. Ảnh chụp thực địa / Hiện trường dịch hại
                </div>
                <span className="section-badge-hint">Tùy chọn tải lên</span>
              </div>
              <div className="agri-field agri-field--full">
                {pestImage ? (
                  <div className="dropzone-preview-wrap">
                    <img
                      src={URL.createObjectURL(pestImage)}
                      alt="Ảnh thực địa"
                      className="dropzone-preview-img"
                    />
                    <button
                      type="button"
                      className="dropzone-remove-btn"
                      onClick={() => setPestImage(null)}
                      title="Xóa ảnh này"
                    >
                      ✕
                    </button>
                  </div>
                ) : (
                  <label className="agri-dropzone-box">
                    <span className="agri-dropzone-icon">📷</span>
                    <span className="agri-dropzone-text">Kéo thả hoặc bấm để tải ảnh chụp sâu bệnh</span>
                    <span className="agri-dropzone-hint">Hỗ trợ định dạng JPG, PNG — Tối đa 2MB</span>
                    <input
                      type="file"
                      className="hidden"
                      accept="image/*"
                      onChange={(e) => setPestImage(e.target.files?.[0] || null)}
                    />
                  </label>
                )}
              </div>
            </div>
          </div>

          <div className="agri-form-footer">
            <button type="button" className="btn-ghost" onClick={() => setShowPestForm(false)}>
              Hủy bỏ
            </button>
            <LoadingButton
              type="submit"
              variant="danger"
              loading={saving}
              loadingText="Đang ghi nhận..."
              icon="🚨"
            >
              Báo cáo & Ghi nhận dịch hại
            </LoadingButton>
          </div>
        </form>
        </div>
      )}

      {/* ── 6. TAB 1: DANH SÁCH NHẬT KÝ CHĂM SÓC ── */}
      {activeTab === "care" && viewMode === "grouped" && (
        <div className="care-grouped-container">
          {groupedCareTasks.map((dateGroup) => {
            const isDateCollapsed = Boolean(collapsedDates[dateGroup.dateStr]);
            const morningLocs = Object.values(dateGroup.shifts.morning.locations);
            const afternoonLocs = Object.values(dateGroup.shifts.afternoon.locations);
            const totalTasksInDate = morningLocs.reduce((acc, loc) => acc + loc.tasks.length, 0) +
                                     afternoonLocs.reduce((acc, loc) => acc + loc.tasks.length, 0);

            return (
              <div key={dateGroup.dateStr} className="care-date-group">
                <div
                  className="care-date-header"
                  onClick={() => toggleCollapseDate(dateGroup.dateStr)}
                  title="Nhấp để thu gọn / mở rộng ngày này"
                >
                  <div className="care-date-title">
                    <span>📅</span>
                    <span>
                      {dateGroup.dateStr !== "Chưa có ngày"
                        ? new Date(dateGroup.dateStr).toLocaleDateString("vi-VN", {
                            weekday: "long",
                            year: "numeric",
                            month: "long",
                            day: "numeric",
                          })
                        : "Chưa phân ngày"}
                    </span>
                    <span style={{ fontSize: "12px", background: "#e2e8f0", padding: "2px 8px", borderRadius: "12px", color: "#475569" }}>
                      {totalTasksInDate} hoạt động
                    </span>
                  </div>
                  <span style={{ fontSize: "16px", color: "#64748b" }}>
                    {isDateCollapsed ? "▼ Mở rộng" : "▲ Thu gọn"}
                  </span>
                </div>

                {!isDateCollapsed && (
                  <div className="care-date-content">
                    {/* Ca Sáng */}
                    {morningLocs.length > 0 && (
                      <div className="care-shift-block">
                        <div className="care-shift-badge morning">
                          <span>🌅</span>
                          <span>{dateGroup.shifts.morning.label}</span>
                        </div>

                        {morningLocs.map((loc, lIdx) => (
                          <div key={lIdx} className="care-location-group">
                            <div className="care-location-header">
                              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                <span>📍</span>
                                <span>{loc.greenhouseName} → {loc.bedName}</span>
                                {loc.cropCycle && (
                                  <span style={{ fontSize: "12px", color: "#059669", fontWeight: 600 }}>
                                    (🌾 {loc.cropCycle.cycleCode || loc.cropCycle.name})
                                  </span>
                                )}
                              </div>
                              <span style={{ fontSize: "12px", color: "#64748b", fontWeight: 500 }}>
                                {loc.tasks.length} việc
                              </span>
                            </div>

                            <div className="care-activities-list">
                              {loc.tasks.map((task) => (
                                <ActivityRowItem
                                  key={task._id}
                                  task={task}
                                  getTaskTypeDisplay={getTaskTypeDisplay}
                                  isManagerOrHigher={isManagerOrHigher}
                                  onStart={handleStartTask}
                                  onOpenComplete={handleOpenCompleteModal}
                                  onOpenDelay={handleOpenDelayModal}
                                  onOpenDelegate={handleOpenDelegateModal}
                                  onCancelSchedule={triggerCancelSchedule}
                                  onDelete={triggerDeleteTask}
                                  onViewDetail={() => setDetailModal({ isOpen: true, task })}
                                  onPreviewImage={(url) => setPreviewImage(url)}
                                />
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Ca Chiều */}
                    {afternoonLocs.length > 0 && (
                      <div className="care-shift-block">
                        <div className="care-shift-badge afternoon">
                          <span>🌇</span>
                          <span>{dateGroup.shifts.afternoon.label}</span>
                        </div>

                        {afternoonLocs.map((loc, lIdx) => (
                          <div key={lIdx} className="care-location-group">
                            <div className="care-location-header">
                              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                <span>📍</span>
                                <span>{loc.greenhouseName} → {loc.bedName}</span>
                                {loc.cropCycle && (
                                  <span style={{ fontSize: "12px", color: "#059669", fontWeight: 600 }}>
                                    (🌾 {loc.cropCycle.cycleCode || loc.cropCycle.name})
                                  </span>
                                )}
                              </div>
                              <span style={{ fontSize: "12px", color: "#64748b", fontWeight: 500 }}>
                                {loc.tasks.length} việc
                              </span>
                            </div>

                            <div className="care-activities-list">
                              {loc.tasks.map((task) => (
                                <ActivityRowItem
                                  key={task._id}
                                  task={task}
                                  getTaskTypeDisplay={getTaskTypeDisplay}
                                  isManagerOrHigher={isManagerOrHigher}
                                  onStart={handleStartTask}
                                  onOpenComplete={handleOpenCompleteModal}
                                  onOpenDelay={handleOpenDelayModal}
                                  onOpenDelegate={handleOpenDelegateModal}
                                  onCancelSchedule={triggerCancelSchedule}
                                  onDelete={triggerDeleteTask}
                                  onViewDetail={() => setDetailModal({ isOpen: true, task })}
                                  onPreviewImage={(url) => setPreviewImage(url)}
                                />
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {groupedCareTasks.length === 0 && (
            <div className="care-empty-state">
              <div className="care-empty-icon">💧</div>
              <h3 className="care-empty-title">Không tìm thấy hoạt động chăm sóc nào</h3>
              <p className="care-empty-desc">
                {myTasksOnly
                  ? "Bạn hiện không có công việc nào được phân công trong bộ lọc này."
                  : "Không có hoạt động chăm sóc nào khớp với tiêu chí tìm kiếm và bộ lọc đang chọn."}
              </p>
            </div>
          )}

          <Pagination
            currentPage={carePage}
            totalItems={filteredCareTasks.length}
            pageSize={CARE_PAGE_SIZE}
            onPageChange={setCarePage}
            itemLabel="hoạt động chăm sóc"
          />
        </div>
      )}

      {/* ── 7. TAB 1: DANH SÁCH DẠNG BẢNG CHI TIẾT (TABLE VIEW) ── */}
      {activeTab === "care" && viewMode === "table" && (
        <>
        <div className="care-table-card">
          <div className="care-table-responsive">
            <table className="care-table">
              <thead>
                <tr>
                  <th style={{ minWidth: 200 }}>Hoạt động & Tiêu đề</th>
                  <th style={{ minWidth: 150 }}>Vị trí canh tác</th>
                  <th style={{ minWidth: 90 }}>Ca làm</th>
                  <th style={{ minWidth: 95 }}>Định lượng</th>
                  <th style={{ minWidth: 140 }}>Người phụ trách</th>
                  <th style={{ minWidth: 105 }}>Thời gian</th>
                  <th style={{ minWidth: 130 }}>Trạng thái</th>
                  <th style={{ width: 140, minWidth: 140, maxWidth: 140, textAlign: "center" }}>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {paginatedCareTasks.map((t) => (
                  <tr key={t._id}>
                    {/* Activity & Title */}
                    <td>
                      <div className="task-title-cell">
                        <span className={`task-type-badge ${t.taskType || "khac"}`}>
                          {getTaskTypeDisplay(t)}
                        </span>
                        <span className="task-main-title">{t.title}</span>
                        {t.isLocked && (
                          <span className="care-locked-tag" title="Hồ sơ VietGAP đã khóa">
                            🔒 Đã khóa sổ VietGAP
                          </span>
                        )}
                        {t.isOverdue && t.status !== "completed" && t.status !== "cancelled" && (
                          <span className="care-badge-overdue">
                            ⚠️ Quá hạn {t.overdueDays} ngày
                          </span>
                        )}
                        {t.notes && <span className="task-sub-notes">📝 {t.notes}</span>}
                        {t.delayReason && <span className="task-sub-notes" style={{ color: "#c2410c" }}>⏸️ Hoãn: {t.delayReason}</span>}
                      </div>
                    </td>

                    {/* Location */}
                    <td>
                      <div className="task-location-pill">
                        <span>📍</span>
                        <span>{t.greenhouse?.name || "Nhà kính"} → {t.bed?.name || "Luống"}</span>
                      </div>
                      {t.cropCycle && (
                        <div>
                          <span className="task-cycle-code">
                            🌾 {t.cropCycle.cycleCode}
                          </span>
                        </div>
                      )}
                    </td>

                    {/* Shift */}
                    <td>
                      <span className={`care-shift-badge ${t.shift === "afternoon" ? "afternoon" : "morning"}`} style={{ fontSize: "11px", padding: "2px 8px", margin: 0 }}>
                        {t.shift === "afternoon" ? "Ca Chiều" : "Ca Sáng"}
                      </span>
                    </td>

                    {/* Amount & Unit */}
                    <td>
                      {t.amount > 0 ? (
                        <strong style={{ fontSize: "13.5px", color: "#0f172a" }}>
                          {t.amount} {t.unit}
                        </strong>
                      ) : (
                        <span style={{ color: "#94a3b8" }}>--</span>
                      )}
                    </td>

                    {/* Performer & Assignee */}
                    <td>
                      <div style={{ fontSize: "13px" }}>
                        <div style={{ fontWeight: 600, color: "#334155" }}>
                          👨‍🌾 {t.assignedTo?.name || t.performedBy || "Kỹ thuật viên"}
                        </div>
                        {t.assignedTo && t.performedBy && t.performedBy !== t.assignedTo?.name && (
                          <div style={{ fontSize: "11.5px", color: "#64748b" }}>
                            Thực hiện: {t.performedBy}
                          </div>
                        )}
                      </div>
                    </td>

                    {/* Time */}
                    <td>
                      <span style={{ fontSize: "13px", color: "#475569" }}>
                        {t.taskDate || (t.performedAt ? new Date(t.performedAt).toLocaleDateString("vi-VN") : "--")}
                      </span>
                    </td>

                    {/* Status */}
                    <td>
                      {t.status === "completed" ? (
                        <span className="care-badge care-badge-completed">✓ Đã hoàn thành</span>
                      ) : t.status === "in_progress" ? (
                        <span className="care-badge care-badge-in_progress">⚡ Đang thực hiện</span>
                      ) : t.status === "delayed" ? (
                        <span className="care-badge care-badge-delayed">⏸️ Tạm hoãn</span>
                      ) : t.status === "cancelled" ? (
                        <span className="care-badge care-badge-cancelled">🚫 Đã hủy</span>
                      ) : (
                        <span className="care-badge care-badge-scheduled">⏰ Chờ thực hiện</span>
                      )}
                    </td>

                    {/* Actions */}
                    <td style={{ textAlign: "center", position: "relative" }}>
                      <div className="care-actions-cell" style={{ justifyContent: "center", gap: 6, position: "relative" }}>
                        {/* Primary context-aware action button */}
                        {t.status === "in_progress" ? (
                          <button
                            type="button"
                            className="btn-complete-early"
                            style={{ padding: "5px 10px", fontSize: "11.5px", fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 3, borderRadius: "6px" }}
                            onClick={() => handleOpenCompleteModal(t)}
                            title="Xác nhận hoàn thành ca làm việc"
                          >
                            ✓ Hoàn thành
                          </button>
                        ) : !t.isLocked && (t.status === "scheduled" || t.status === "pending" || t.status === "delayed") ? (
                          <button
                            type="button"
                            className="care-btn-ghost"
                            style={{ padding: "5px 10px", fontSize: "11.5px", fontWeight: 600, background: "#e0f2fe", borderColor: "#bae6fd", color: "#0369a1", display: "inline-flex", alignItems: "center", gap: 3, borderRadius: "6px" }}
                            onClick={() => handleStartTask(t)}
                            title="Bắt đầu thực hiện ca làm việc này"
                          >
                            ▶️ Bắt đầu
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="care-btn-ghost"
                            style={{ padding: "5px 10px", fontSize: "11.5px", fontWeight: 500, display: "inline-flex", alignItems: "center", gap: 3, borderRadius: "6px" }}
                            onClick={() => setDetailModal({ isOpen: true, task: t })}
                            title="Xem chi tiết & Lịch sử ca làm"
                          >
                            👁️ Chi tiết
                          </button>
                        )}

                        {/* More actions dropdown (...) */}
                        <div className="care-more-actions-wrapper" style={{ position: "relative" }}>
                          <button
                            type="button"
                            className="care-btn-more-actions"
                            onClick={(e) => {
                              e.stopPropagation();
                              setOpenCareActionMenuId(openCareActionMenuId === t._id ? null : t._id);
                            }}
                            title="Thao tác khác"
                            style={{
                              width: "28px",
                              height: "28px",
                              padding: 0,
                              borderRadius: "6px",
                              border: "1px solid #cbd5e1",
                              background: openCareActionMenuId === t._id ? "#e2e8f0" : "#ffffff",
                              cursor: "pointer",
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              fontSize: "14px",
                              color: "#475569",
                              fontWeight: "bold"
                            }}
                          >
                            •••
                          </button>

                          {openCareActionMenuId === t._id && (
                            <div
                              className="care-action-dropdown-menu"
                              style={{
                                position: "absolute",
                                right: 0,
                                top: "calc(100% + 4px)",
                                minWidth: "175px",
                                backgroundColor: "#ffffff",
                                borderRadius: "8px",
                                boxShadow: "0 10px 25px -5px rgba(0, 0, 0, 0.15), 0 8px 10px -6px rgba(0, 0, 0, 0.1)",
                                border: "1px solid #e2e8f0",
                                zIndex: 100,
                                padding: "5px",
                                display: "flex",
                                flexDirection: "column",
                                gap: "2px",
                                textAlign: "left"
                              }}
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                className="care-dropdown-item"
                                onClick={() => {
                                  setDetailModal({ isOpen: true, task: t });
                                  setOpenCareActionMenuId(null);
                                }}
                              >
                                👁️ Xem chi tiết
                              </button>

                              {!t.isLocked && t.status !== "completed" && t.status !== "cancelled" && t.status !== "in_progress" && (
                                <button
                                  type="button"
                                  className="care-dropdown-item"
                                  onClick={() => {
                                    handleOpenCompleteModal(t);
                                    setOpenCareActionMenuId(null);
                                  }}
                                >
                                  ✓ Hoàn thành
                                </button>
                              )}

                              {!t.isLocked && t.status !== "completed" && t.status !== "cancelled" && t.status !== "delayed" && (
                                <button
                                  type="button"
                                  className="care-dropdown-item"
                                  style={{ color: "#c2410c" }}
                                  onClick={() => {
                                    handleOpenDelayModal(t);
                                    setOpenCareActionMenuId(null);
                                  }}
                                >
                                  ⏸️ Tạm hoãn ca làm
                                </button>
                              )}

                              {!t.isLocked && isManagerOrHigher && t.status !== "completed" && t.status !== "cancelled" && (
                                <button
                                  type="button"
                                  className="care-dropdown-item"
                                  style={{ color: "#0284c7" }}
                                  onClick={() => {
                                    handleOpenDelegateModal(t);
                                    setOpenCareActionMenuId(null);
                                  }}
                                >
                                  🔄 Chuyển ca / Phụ trách
                                </button>
                              )}

                              {isManagerOrHigher && !t.isLocked && t.status !== "completed" && (
                                <>
                                  <div style={{ height: "1px", background: "#f1f5f9", margin: "2px 0" }} />
                                  <button
                                    type="button"
                                    className="care-dropdown-item care-dropdown-item-danger"
                                    style={{ color: "#e11d48" }}
                                    onClick={() => {
                                      triggerDeleteTask(t);
                                      setOpenCareActionMenuId(null);
                                    }}
                                  >
                                    🗑️ Xóa công việc
                                  </button>
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                  </tr>
                ))}

                {filteredCareTasks.length === 0 && (
                  <tr>
                    <td colSpan="8">
                      <div className="care-empty-state">
                        <div className="care-empty-icon">💧</div>
                        <h3 className="care-empty-title">Không tìm thấy hoạt động chăm sóc nào</h3>
                        <p className="care-empty-desc">
                          Không có hoạt động chăm sóc nào khớp với bộ lọc đang chọn.
                        </p>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
        <Pagination
          currentPage={carePage}
          totalItems={filteredCareTasks.length}
          pageSize={CARE_PAGE_SIZE}
          onPageChange={setCarePage}
          itemLabel="hoạt động chăm sóc"
        />
        </>
      )}

      {/* ── 8. TAB 2: QUẢN LÝ SÂU BỆNH IPM ── */}
      {activeTab === "pest" && (
        <div className="care-pest-grid">
          {paginateItems(filteredPests, pestPage, PEST_PAGE_SIZE).map((p) => {
            const isCritical = p.severity === "high" || p.severity === "critical";
            const isResolved = p.status === "resolved";

            return (
              <div
                key={p._id}
                className={`care-pest-card ${isCritical && !isResolved ? "critical-border" : ""}`}
                onClick={() => setSelectedPest(p)}
                title="Nhấp để xem chi tiết ca sâu bệnh này"
              >
                {/* Thumbnail Image */}
                <div className="care-pest-image-wrap">
                  {p.image ? (
                    <img src={p.image} alt={p.pestType} className="care-pest-img" />
                  ) : (
                    <div className="care-pest-no-img">
                      <span>🐛</span>
                      <span>Chưa có ảnh thực địa</span>
                    </div>
                  )}
                  <div className="care-pest-card-badge-zoom">
                    <span>🔍 Xem chi tiết</span>
                  </div>
                </div>

                {/* Body Content */}
                <div className="care-pest-body">
                  <div className="care-pest-header">
                    <span className={`severity-pill ${p.severity || "low"}`}>
                      {p.severity === "critical"
                        ? "🔴 Nguy cấp"
                        : p.severity === "high"
                        ? "🟠 Mức Cao"
                        : p.severity === "medium"
                        ? "🟡 Trung bình"
                        : "🟢 Mức Thấp"}
                    </span>
                    <span
                      className={`status-pill-pest ${isResolved ? "resolved" : "monitoring"}`}
                    >
                      {isResolved ? "✓ Đã khống chế" : "⚠️ Đang theo dõi"}
                    </span>
                  </div>

                  <h3 className="care-pest-title">{p.pestType}</h3>

                  <div className="care-pest-location">
                    <span>📍</span>
                    <span>
                      {p.bed?.name || "Khu vực vườn chung"}
                      {p.cropCycle ? ` • Vụ: ${p.cropCycle.name || p.cropCycle.cycleCode}` : ""}
                    </span>
                  </div>

                  <div className="care-pest-detail-row">
                    <strong>Triệu chứng quan sát:</strong>
                    <span>{p.symptoms || "Không có mô tả chi tiết."}</span>
                  </div>

                  {p.treatment?.measure && (
                    <div className="care-treatment-box">
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <strong style={{ fontSize: "11.5px", color: "#475569" }}>PHÁC ĐỒ XỬ LÝ IPM:</strong>
                        <span className="method-tag">
                          {p.treatment.method === "biological"
                            ? "🌿 Sinh học"
                            : p.treatment.method === "physical"
                            ? "🪤 Bẫy cơ học"
                            : p.treatment.method === "cultural"
                            ? "🌾 Canh tác"
                            : "🧪 Hóa học an toàn"}
                        </span>
                      </div>
                      <span>{p.treatment.measure}</span>
                    </div>
                  )}
                </div>

                {/* Footer Actions */}
                <div className="care-pest-footer">
                  <span className="care-pest-date">
                    📅 {new Date(p.detectedDate).toLocaleDateString("vi-VN")}
                  </span>

                  <div className="care-pest-actions" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      className="btn-view-pest-detail"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedPest(p);
                      }}
                      title="Xem toàn bộ thông tin chi tiết và phác đồ VietGAP"
                    >
                      🔍 Chi tiết
                    </button>
                    {!isResolved && (
                      <button
                        type="button"
                        className="btn-resolve-pest"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleResolvePest(p._id);
                        }}
                        title="Đánh dấu đã xử lý và khống chế thành công"
                      >
                        ✓ Khống chế xong
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn-delete-pest"
                      onClick={(e) => {
                        e.stopPropagation();
                        triggerDeletePest(p);
                      }}
                      title="Xóa bản ghi sâu bệnh này"
                    >
                      🗑️
                    </button>
                  </div>
                </div>
              </div>
            );
          })}

          {filteredPests.length === 0 && (
            <div style={{ gridColumn: "1 / -1" }}>
              <div className="care-empty-state">
                <div className="care-empty-icon">🛡️</div>
                <h3 className="care-empty-title">Không có cảnh báo dịch hại nào</h3>
                <p className="care-empty-desc">
                  {searchQuery ||
                  pestStatusFilter !== "all" ||
                  pestSeverityFilter !== "all" ||
                  cascadeFilters.greenhouseId !== "all" ||
                  cascadeFilters.bedId !== "all" ||
                  cascadeFilters.cropCycleId !== "all"
                    ? "Không tìm thấy ghi nhận dịch hại khớp với bộ lọc đang chọn."
                    : "Toàn bộ khu vườn và các luống canh tác hiện đang trong trạng thái an toàn sinh học!"}
                </p>
              </div>
            </div>
          )}

          {filteredPests.length > 0 && (
            <div style={{ gridColumn: "1 / -1" }}>
              <Pagination
                currentPage={pestPage}
                totalItems={filteredPests.length}
                pageSize={PEST_PAGE_SIZE}
                onPageChange={setPestPage}
                itemLabel="báo cáo dịch hại"
              />
            </div>
          )}
        </div>
      )}

      {/* ── 9. TAB 3: CHẨN ĐOÁN SÂU BỆNH AI ── */}
      {activeTab === "diagnosis" && (
        <DiagnosisSection
          beds={beds}
          crops={crops}
          onDiagnoseSuccess={(data) => {
            loadData();
            showToast(
              `✨ AI đã chẩn đoán thành công: ${data.disease_name}! (Đã kích hoạt cảnh báo hệ thống)`,
              "success"
            );
          }}
        />
      )}

      {/* ── 10. MODAL XÁC NHẬN HOÀN THÀNH KÈM ẢNH MINH CHỨNG (TC-CARE-012, 028) ── */}
      {completeModal.isOpen && completeModal.task && (
        <div className="care-modal-backdrop">
          <div className="care-modal-window">
            <div className="care-modal-header">
              <div className="care-modal-title">
                <span>📸</span>
                <span>Xác nhận hoàn thành ca chăm sóc</span>
              </div>
              <button
                type="button"
                className="btn-close-circle"
                onClick={() => setCompleteModal((prev) => ({ ...prev, isOpen: false }))}
              >
                ✕
              </button>
            </div>
            <div className="care-modal-body">
              <div style={{ background: "#f8fafc", padding: "12px", borderRadius: "8px", border: "1px solid #e2e8f0" }}>
                <strong style={{ fontSize: "14px", color: "#0f172a" }}>{completeModal.task.title}</strong>
                <div style={{ fontSize: "12.5px", color: "#64748b", marginTop: 4 }}>
                  📍 {completeModal.task.greenhouse?.name || "Nhà kính"} → {completeModal.task.bed?.name || "Luống"}
                </div>
              </div>

              <div>
                <label className="agri-label">
                  Tải ảnh chụp minh chứng hiện trường (Khuyến nghị VietGAP)
                </label>
                {completeModal.proofImagePreview ? (
                  <div style={{ position: "relative", display: "inline-block", marginTop: 6 }}>
                    <img
                      src={completeModal.proofImagePreview}
                      alt="Minh chứng"
                      style={{ maxHeight: "180px", borderRadius: "8px", border: "1px solid #cbd5e1" }}
                    />
                    <button
                      type="button"
                      className="dropzone-remove-btn"
                      onClick={() => setCompleteModal((prev) => ({ ...prev, proofImage: null, proofImagePreview: "" }))}
                      title="Xóa ảnh này"
                    >
                      ✕
                    </button>
                  </div>
                ) : (
                  <label className="agri-dropzone-box" style={{ padding: "16px" }}>
                    <span className="agri-dropzone-icon">📷</span>
                    <span className="agri-dropzone-text">Nhấp để chụp hoặc tải ảnh từ điện thoại</span>
                    <span className="agri-dropzone-hint">Hỗ trợ JPG, PNG, WebP (Tối đa 5MB)</span>
                    <input
                      type="file"
                      className="hidden"
                      accept="image/*"
                      capture="environment"
                      onChange={handleProofImageChange}
                    />
                  </label>
                )}
              </div>

              <div className="agri-field">
                <label className="agri-label">Ghi chú kết quả thực tế</label>
                <textarea
                  className="agri-textarea"
                  placeholder="Ghi chú về liều lượng thực tế, tình trạng cây sau khi tưới/bón..."
                  value={completeModal.notes}
                  onChange={(e) => setCompleteModal((prev) => ({ ...prev, notes: e.target.value }))}
                />
              </div>
            </div>
            <div className="care-modal-footer">
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setCompleteModal((prev) => ({ ...prev, isOpen: false }))}
                disabled={completeModal.submitting}
              >
                Hủy
              </button>
              <LoadingButton
                variant="primary"
                loading={completeModal.submitting}
                loadingText="Đang xác nhận..."
                onClick={handleConfirmComplete}
                icon="✓"
              >
                Xác nhận hoàn thành
              </LoadingButton>
            </div>
          </div>
        </div>
      )}

      {/* ── 11. MODAL TẠM HOÃN CÔNG VIỆC (TC-CARE-008, 025, 026) ── */}
      {delayModal.isOpen && delayModal.task && (
        <div className="care-modal-backdrop">
          <div className="care-modal-window">
            <div className="care-modal-header">
              <div className="care-modal-title" style={{ color: "#c2410c" }}>
                <span>⏸️</span>
                <span>Tạm hoãn ca chăm sóc</span>
              </div>
              <button
                type="button"
                className="btn-close-circle"
                onClick={() => setDelayModal((prev) => ({ ...prev, isOpen: false }))}
              >
                ✕
              </button>
            </div>
            <div className="care-modal-body">
              <div style={{ background: "#fff7ed", padding: "12px", borderRadius: "8px", border: "1px solid #fed7aa" }}>
                <strong style={{ fontSize: "14px", color: "#9a3412" }}>{delayModal.task.title}</strong>
                <p style={{ fontSize: "12.5px", color: "#c2410c", margin: "4px 0 0" }}>
                  Theo tiêu chuẩn VietGAP, việc tạm hoãn ca làm bắt buộc phải ghi rõ nguyên nhân cụ thể (thời tiết mưa lớn, thiếu vật tư, luống đang cách ly...).
                </p>
              </div>

              <div className="agri-field">
                <label className="agri-label">
                  Lý do tạm hoãn <span className="agri-required">*</span>
                </label>
                <textarea
                  className="agri-textarea"
                  placeholder="Nhập lý do cụ thể (Bắt buộc)..."
                  value={delayModal.reason}
                  onChange={(e) => setDelayModal((prev) => ({ ...prev, reason: e.target.value }))}
                  required
                />
              </div>
            </div>
            <div className="care-modal-footer">
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setDelayModal((prev) => ({ ...prev, isOpen: false }))}
                disabled={delayModal.submitting}
              >
                Hủy
              </button>
              <LoadingButton
                variant="warning"
                loading={delayModal.submitting}
                loadingText="Đang lưu..."
                onClick={handleConfirmDelay}
                icon="⏸️"
              >
                Xác nhận tạm hoãn
              </LoadingButton>
            </div>
          </div>
        </div>
      )}

      {/* ── 12. MODAL CHUYỂN GIAO CÔNG VIỆC (TC-CARE-016, 022, 023) ── */}
      {delegateModal.isOpen && delegateModal.task && (
        <div className="care-modal-backdrop">
          <div className="care-modal-window">
            <div className="care-modal-header">
              <div className="care-modal-title" style={{ color: "#0284c7" }}>
                <span>🔄</span>
                <span>Chuyển giao công việc (Điều phối quản lý)</span>
              </div>
              <button
                type="button"
                className="btn-close-circle"
                onClick={() => setDelegateModal((prev) => ({ ...prev, isOpen: false }))}
              >
                ✕
              </button>
            </div>
            <div className="care-modal-body">
              <div style={{ background: "#f0f9ff", padding: "12px", borderRadius: "8px", border: "1px solid #bae6fd" }}>
                <strong style={{ fontSize: "14px", color: "#0369a1" }}>{delegateModal.task.title}</strong>
                <div style={{ fontSize: "12.5px", color: "#0284c7", marginTop: 4 }}>
                  Nhà kính: {delegateModal.task.greenhouse?.name || "Nhà kính"} • Người phụ trách hiện tại:{" "}
                  <strong>{delegateModal.task.assignedTo?.name || delegateModal.task.performedBy || "Chưa phân"}</strong>
                </div>
              </div>

              <div className="agri-field">
                <label className="agri-label">
                  Chọn nhân viên tiếp nhận mới <span className="agri-required">*</span>
                </label>
                <select
                  className="agri-select"
                  value={delegateModal.newAssignee}
                  onChange={(e) => setDelegateModal((prev) => ({ ...prev, newAssignee: e.target.value }))}
                  required
                >
                  <option value="">-- Chọn nhân viên kỹ thuật phụ trách nhà kính này --</option>
                  {staffList
                    .filter((s) => {
                      const curAssigneeId = delegateModal.task.assignedTo?._id || delegateModal.task.assignedTo?.id || delegateModal.task.assignedTo;
                      return (s._id || s.id) !== curAssigneeId;
                    })
                    .map((s) => {
                      const sId = s._id || s.id;
                      const ghObj = s.greenhouse;
                      const ghName = ghObj?.name || (greenhouses.find((g) => (g._id || g.id) === (ghObj?._id || ghObj))?.name) || "Toàn trại";
                      return (
                        <option key={sId} value={sId}>
                          👨‍🌾 {s.name} ({ghName})
                        </option>
                      );
                    })}
                </select>
                <small style={{ color: "#64748b", marginTop: 4, display: "block" }}>
                  Hệ thống sẽ gửi thông báo riêng đến nhân viên được tiếp nhận và ghi nhận nhật ký chuyển giao.
                </small>
              </div>

              <div className="agri-field">
                <label className="agri-label">Lý do điều chuyển</label>
                <input
                  className="agri-input"
                  placeholder="Lý do điều chuyển (đổi ca, vắng mặt đột xuất...)"
                  value={delegateModal.reason}
                  onChange={(e) => setDelegateModal((prev) => ({ ...prev, reason: e.target.value }))}
                />
              </div>
            </div>
            <div className="care-modal-footer">
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setDelegateModal((prev) => ({ ...prev, isOpen: false }))}
                disabled={delegateModal.submitting}
              >
                Hủy
              </button>
              <LoadingButton
                variant="primary"
                loading={delegateModal.submitting}
                loadingText="Đang chuyển giao..."
                onClick={handleConfirmDelegate}
                icon="🔄"
              >
                Xác nhận chuyển giao
              </LoadingButton>
            </div>
          </div>
        </div>
      )}

      {/* ── 13. MODAL XEM CHI TIẾT & AUDIT TRAIL (TC-CARE-036) ── */}
      {detailModal.isOpen && detailModal.task && (
        <div className="care-modal-backdrop">
          <div className="care-modal-window wide">
            <div className="care-modal-header">
              <div className="care-modal-title">
                <span>📋</span>
                <span>Hồ sơ chi tiết & Nhật ký kiểm toán (Audit Trail)</span>
              </div>
              <button
                type="button"
                className="btn-close-circle"
                onClick={() => setDetailModal({ isOpen: false, task: null })}
              >
                ✕
              </button>
            </div>
            <div className="care-modal-body">
              {/* Header Info */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
                <div>
                  <h3 style={{ margin: "0 0 6px", fontSize: "18px", color: "#0f172a" }}>{detailModal.task.title}</h3>
                  <div style={{ fontSize: "13px", color: "#64748b" }}>
                    📍 {detailModal.task.greenhouse?.name || "Nhà kính"} → {detailModal.task.bed?.name || "Luống"}
                    {detailModal.task.cropCycle && ` • Vụ: ${detailModal.task.cropCycle.cycleCode || detailModal.task.cropCycle.name}`}
                  </div>
                </div>
                <div>
                  {detailModal.task.isLocked && (
                    <span className="care-locked-tag" style={{ fontSize: "12px", padding: "4px 10px" }}>
                      🔒 Đã khóa sổ VietGAP (Blockchain)
                    </span>
                  )}
                </div>
              </div>

              {/* Grid Properties */}
              <div className="agri-grid-3" style={{ background: "#f8fafc", padding: 14, borderRadius: 10, border: "1px solid #e2e8f0" }}>
                <div>
                  <span style={{ fontSize: "12px", color: "#64748b", display: "block" }}>Ngày lên lịch:</span>
                  <strong>{detailModal.task.taskDate || "--"}</strong>
                </div>
                <div>
                  <span style={{ fontSize: "12px", color: "#64748b", display: "block" }}>Ca làm việc:</span>
                  <strong>{detailModal.task.shift === "afternoon" ? "Ca Chiều (13:30 - 17:30)" : "Ca Sáng (07:00 - 11:30)"}</strong>
                </div>
                <div>
                  <span style={{ fontSize: "12px", color: "#64748b", display: "block" }}>Trạng thái:</span>
                  <strong>{detailModal.task.status}</strong>
                </div>
                <div>
                  <span style={{ fontSize: "12px", color: "#64748b", display: "block" }}>Người được giao:</span>
                  <strong>{detailModal.task.assignedTo?.name || "--"}</strong>
                </div>
                <div>
                  <span style={{ fontSize: "12px", color: "#64748b", display: "block" }}>Người hoàn thành:</span>
                  <strong>{detailModal.task.completedBy?.name || detailModal.task.performedBy || "--"}</strong>
                </div>
                <div>
                  <span style={{ fontSize: "12px", color: "#64748b", display: "block" }}>Định lượng:</span>
                  <strong>{detailModal.task.amount > 0 ? `${detailModal.task.amount} ${detailModal.task.unit}` : "--"}</strong>
                </div>
              </div>

              {/* Proof Images */}
              {detailModal.task.proofImages && detailModal.task.proofImages.length > 0 && (
                <div>
                  <strong style={{ fontSize: "13.5px", color: "#334155", display: "block", marginBottom: 8 }}>
                    📸 Ảnh minh chứng thực địa ({detailModal.task.proofImages.length} ảnh):
                  </strong>
                  <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                    {detailModal.task.proofImages.map((imgUrl, i) => (
                      <img
                        key={i}
                        src={imgUrl}
                        alt={`Minh chứng ${i + 1}`}
                        className="proof-img-thumb"
                        style={{ width: "80px", height: "80px" }}
                        onClick={() => setPreviewImage(imgUrl)}
                        title="Bấm để phóng to"
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* Delegation History */}
              {detailModal.task.delegationHistory && detailModal.task.delegationHistory.length > 0 && (
                <div>
                  <strong style={{ fontSize: "13.5px", color: "#334155", display: "block", marginBottom: 8 }}>
                    🔄 Lịch sử chuyển giao công việc:
                  </strong>
                  <div className="audit-history-list">
                    {detailModal.task.delegationHistory.map((item, idx) => (
                      <div key={idx} className="audit-history-item">
                        <div>
                          <strong>{item.fromStaffName || "Nhân viên cũ"}</strong> ➔{" "}
                          <strong>{item.toStaffName || "Nhân viên mới"}</strong>
                        </div>
                        <div style={{ fontSize: "12px", color: "#64748b", marginTop: 2 }}>
                          {item.delegatedAt ? new Date(item.delegatedAt).toLocaleString("vi-VN") : ""}{" "}
                          • Lý do: {item.reason || "Điều phối quản lý"}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <div className="care-modal-footer">
              <button
                type="button"
                className="care-btn-primary"
                onClick={() => setDetailModal({ isOpen: false, task: null })}
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── 14. MODAL PHÓNG TO ẢNH MINH CHỨNG ── */}
      {previewImage && (
        <div className="img-zoom-modal" onClick={() => setPreviewImage(null)}>
          <img src={previewImage} alt="Ảnh phóng to" className="img-zoom-full" />
        </div>
      )}

      {/* ── 15. CONFIRMATION DIALOG MODAL ── */}
      <ActionConfirmModal
        isOpen={confirmModal.isOpen}
        isLoading={confirmModal.isLoading}
        onClose={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
        onConfirm={handleModalConfirm}
        title={confirmModal.title}
        message={confirmModal.message}
        confirmText={confirmModal.confirmText}
        variant={confirmModal.confirmClass || "danger"}
        icon={
          confirmModal.confirmClass === "warning"
            ? "⚠️"
            : confirmModal.confirmClass === "success"
            ? "✓"
            : "🗑️"
        }
      />

      {/* ── 16. MODAL XEM CHI TIẾT SÂU BỆNH IPM ── */}
      <PestDetailModal
        isOpen={Boolean(selectedPest)}
        pest={selectedPest}
        onClose={() => setSelectedPest(null)}
        onResolve={handleResolvePest}
        onDelete={triggerDeletePest}
        isStaffOrHigher={isStaffOrHigher}
      />
    </div>
  );
}

// Subcomponent for each Activity Row in Grouped View
function ActivityRowItem({
  task,
  getTaskTypeDisplay,
  isManagerOrHigher,
  onStart,
  onOpenComplete,
  onOpenDelay,
  onOpenDelegate,
  onCancelSchedule,
  onDelete,
  onViewDetail,
  onPreviewImage,
}) {
  const isOverdue = task.isOverdue && task.status !== "completed" && task.status !== "cancelled";

  return (
    <div className="care-activity-row">
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", flex: 1 }}>
        <span className={`task-type-badge ${task.taskType || "khac"}`}>
          {getTaskTypeDisplay(task)}
        </span>

        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <strong style={{ fontSize: "14px", color: "#1e293b" }}>{task.title}</strong>
            {task.isLocked && (
              <span className="care-locked-tag" title="Hồ sơ VietGAP đã khóa">
                🔒 Đã khóa sổ VietGAP
              </span>
            )}
            {isOverdue && (
              <span className="care-badge-overdue">
                ⚠️ Quá hạn {task.overdueDays} ngày
              </span>
            )}
          </div>

          <div style={{ fontSize: "12px", color: "#64748b", display: "flex", gap: 12, flexWrap: "wrap" }}>
            <span>👤 Phụ trách: <strong>{task.assignedTo?.name || task.performedBy || "Kỹ thuật viên"}</strong></span>
            {task.amount > 0 && <span>⚖️ Định lượng: <strong>{task.amount} {task.unit}</strong></span>}
            {task.notes && <span>📝 {task.notes}</span>}
            {task.delayReason && <span style={{ color: "#c2410c" }}>⏸️ Lý do hoãn: {task.delayReason}</span>}
          </div>
        </div>
      </div>

      {/* Proof image preview thumbnail if completed */}
      {task.proofImages && task.proofImages.length > 0 && (
        <div style={{ display: "flex", gap: 4 }}>
          {task.proofImages.slice(0, 2).map((img, i) => (
            <img
              key={i}
              src={img}
              alt="Minh chứng"
              className="proof-img-thumb"
              onClick={() => onPreviewImage(img)}
              title="Nhấp để xem ảnh minh chứng"
            />
          ))}
        </div>
      )}

      {/* Status Badge */}
      <div>
        {task.status === "completed" ? (
          <span className="care-badge care-badge-completed">✓ Đã xong</span>
        ) : task.status === "in_progress" ? (
          <span className="care-badge care-badge-in_progress">⚡ Đang làm</span>
        ) : task.status === "delayed" ? (
          <span className="care-badge care-badge-delayed">⏸️ Tạm hoãn</span>
        ) : task.status === "cancelled" ? (
          <span className="care-badge care-badge-cancelled">🚫 Đã hủy</span>
        ) : (
          <span className="care-badge care-badge-scheduled">⏰ Chờ làm</span>
        )}
      </div>

      {/* Actions Cell */}
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <button
          type="button"
          className="care-btn-ghost"
          style={{ padding: "4px 8px", fontSize: "11px" }}
          onClick={onViewDetail}
          title="Xem chi tiết & Lịch sử"
        >
          👁️
        </button>

        {!task.isLocked && (task.status === "scheduled" || task.status === "pending" || task.status === "delayed") && (
          <button
            type="button"
            className="care-btn-ghost"
            style={{ padding: "4px 8px", fontSize: "11px", background: "#e0f2fe", borderColor: "#bae6fd", color: "#0369a1" }}
            onClick={() => onStart(task)}
            title="Bắt đầu thực hiện ca này"
          >
            ▶️ Làm
          </button>
        )}

        {!task.isLocked && task.status !== "completed" && task.status !== "cancelled" && (
          <>
            <button
              type="button"
              className="btn-complete-early"
              style={{ padding: "4px 8px", fontSize: "11px" }}
              onClick={() => onOpenComplete(task)}
              title="Hoàn thành kèm ảnh chụp minh chứng"
            >
              ✓ Xong
            </button>
            <button
              type="button"
              className="care-btn-ghost"
              style={{ padding: "4px 8px", fontSize: "11px", color: "#c2410c", borderColor: "#fed7aa" }}
              onClick={() => onOpenDelay(task)}
              title="Tạm hoãn ca này (Bắt buộc nhập lý do)"
            >
              ⏸️ Hoãn
            </button>
          </>
        )}

        {!task.isLocked && isManagerOrHigher && task.status !== "completed" && task.status !== "cancelled" && (
          <button
            type="button"
            className="care-btn-ghost"
            style={{ padding: "4px 8px", fontSize: "11px", color: "#0284c7" }}
            onClick={() => onOpenDelegate(task)}
            title="Chuyển giao cho nhân viên khác"
          >
            🔄 Chuyển
          </button>
        )}

        {/* Delete action: ONLY FOR MANAGERS on UNCOMPLETED non-locked tasks */}
        {isManagerOrHigher && !task.isLocked && task.status !== "completed" && (
          <button
            type="button"
            className="btn-delete-row"
            onClick={() => onDelete(task)}
            title="Xóa công việc chưa hoàn thành"
          >
            🗑️
          </button>
        )}
      </div>
    </div>
  );
}
