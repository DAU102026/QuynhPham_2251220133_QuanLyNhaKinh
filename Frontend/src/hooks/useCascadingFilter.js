import { useMemo, useCallback } from "react";

/**
 * Helper trích xuất String ID an toàn từ Object hoặc String ID
 */
export const getRefId = (ref) => {
  if (!ref) return "";
  if (typeof ref === "object") return String(ref._id || ref.id || "");
  return String(ref);
};

/**
 * Custom Hook: useCascadingFilter
 * Cung cấp logic lọc thông minh phân cấp 2 chiều và tự động đồng bộ (Auto-sync)
 * cho mọi module trong hệ thống Greenhouse V2.
 */
export default function useCascadingFilter({
  greenhouses = [],
  cages = [],
  beds = [],
  cropCycles = [],
  crops = [],
  filters = {},
  onChange,
}) {
  const {
    greenhouseId = "all",
    cageId = "all",
    bedId = "all",
    cropCycleId = "all",
    cropName = "all",
    cropId = "all",
  } = filters;

  /**
   * Helper lấy tên cây trồng từ ref hoặc ID
   */
  const getCropName = useCallback(
    (cropRef) => {
      if (!cropRef) return "";
      if (typeof cropRef === "object" && cropRef.name) return cropRef.name;
      const str = String(cropRef);
      const found = crops.find((c) => String(c._id || c.id) === str);
      return found ? found.name : str;
    },
    [crops]
  );

  /**
   * 1. DANH SÁCH LỒNG KÍNH / PHÂN KHU HỢP LỆ (Lọc theo Nhà kính)
   */
  const availableCages = useMemo(() => {
    if (!greenhouseId || greenhouseId === "all") {
      return cages;
    }
    return cages.filter((c) => getRefId(c.greenhouse) === String(greenhouseId));
  }, [cages, greenhouseId]);

  /**
   * 2. DANH SÁCH LUỐNG HỢP LỆ (Lọc theo Lồng màng hoặc Nhà kính)
   */
  const availableBeds = useMemo(() => {
    if (cageId && cageId !== "all") {
      return beds.filter((b) => getRefId(b.cage) === String(cageId));
    }
    if (greenhouseId && greenhouseId !== "all") {
      return beds.filter((b) => getRefId(b.greenhouse) === String(greenhouseId));
    }
    return beds;
  }, [beds, cageId, greenhouseId]);

  /**
   * 3. DANH SÁCH VỤ MÙA HỢP LỆ (Lọc theo Luống / Lồng / Nhà kính)
   */
  const availableCropCycles = useMemo(() => {
    if (bedId && bedId !== "all") {
      return cropCycles.filter((c) => getRefId(c.bed) === String(bedId));
    }
    if (cageId && cageId !== "all") {
      return cropCycles.filter((c) => getRefId(c.cage) === String(cageId));
    }
    if (greenhouseId && greenhouseId !== "all") {
      return cropCycles.filter((c) => getRefId(c.greenhouse) === String(greenhouseId));
    }
    return cropCycles;
  }, [cropCycles, bedId, cageId, greenhouseId]);

  /**
   * 4. DANH SÁCH CÂY TRỒNG HỢP LỆ (Lọc theo Vụ trồng hoặc Nhà kính / Luống)
   */
  const availableCrops = useMemo(() => {
    // Nếu đã chọn Vụ trồng cụ thể -> Chỉ hiển thị đúng cây của vụ đó
    if (cropCycleId && cropCycleId !== "all") {
      const selectedCycle = cropCycles.find(
        (c) => String(c._id || c.id) === String(cropCycleId)
      );
      if (selectedCycle) {
        const cName = getCropName(selectedCycle.crop);
        if (cName) {
          const matched = crops.find(
            (cr) => cr.name?.toLowerCase() === cName.toLowerCase()
          );
          return matched ? [matched] : [{ _id: cName, name: cName }];
        }
      }
    }

    // Nếu đã chọn Luống cụ thể
    if (bedId && bedId !== "all") {
      const targetBed = beds.find((b) => String(b._id || b.id) === String(bedId));
      if (targetBed && Array.isArray(targetBed.crops) && targetBed.crops.length > 0) {
        const bedCropNames = targetBed.crops.map((cr) =>
          typeof cr === "object" ? cr.name?.toLowerCase() : String(cr).toLowerCase()
        );
        const matched = crops.filter((cr) =>
          bedCropNames.includes(cr.name?.toLowerCase())
        );
        if (matched.length > 0) return matched;
      }
    }

    // Nếu đã chọn Nhà kính
    if (greenhouseId && greenhouseId !== "all") {
      const validNames = new Set();
      availableCropCycles.forEach((c) => {
        const name = getCropName(c.crop);
        if (name) validNames.add(name.toLowerCase());
      });

      availableBeds.forEach((b) => {
        if (Array.isArray(b.crops)) {
          b.crops.forEach((cr) => {
            const name = typeof cr === "object" ? cr.name : cr;
            if (name) validNames.add(String(name).toLowerCase());
          });
        }
      });

      if (validNames.size > 0) {
        const matched = crops.filter((cr) =>
          validNames.has(cr.name?.toLowerCase())
        );
        return matched.length > 0 ? matched : crops;
      }
    }

    return crops;
  }, [
    crops,
    cropCycles,
    availableCropCycles,
    availableBeds,
    greenhouseId,
    bedId,
    cropCycleId,
    beds,
    getCropName,
  ]);

  /**
   * HANDLER: Thay đổi Nhà kính (Downstream Reset)
   */
  const handleGreenhouseChange = useCallback(
    (newGhId) => {
      const nextFilters = {
        ...filters,
        greenhouseId: newGhId,
      };

      if (newGhId !== "all") {
        // Kiểm tra Lồng màng
        const validCages = cages.filter(
          (c) => getRefId(c.greenhouse) === String(newGhId)
        );
        if (
          filters.cageId !== "all" &&
          !validCages.some((c) => String(c._id || c.id) === String(filters.cageId))
        ) {
          nextFilters.cageId = "all";
        }

        // Kiểm tra Luống
        const validBeds = beds.filter(
          (b) => getRefId(b.greenhouse) === String(newGhId)
        );
        if (
          filters.bedId !== "all" &&
          !validBeds.some((b) => String(b._id || b.id) === String(filters.bedId))
        ) {
          nextFilters.bedId = "all";
        }

        // Kiểm tra Vụ trồng
        const validCycles = cropCycles.filter(
          (c) => getRefId(c.greenhouse) === String(newGhId)
        );
        if (
          filters.cropCycleId !== "all" &&
          !validCycles.some(
            (c) => String(c._id || c.id) === String(filters.cropCycleId)
          )
        ) {
          nextFilters.cropCycleId = "all";
        }

        // Kiểm tra Cây trồng
        const validCropNames = new Set();
        validCycles.forEach((c) => {
          const name = getCropName(c.crop);
          if (name) validCropNames.add(name.toLowerCase());
        });
        validBeds.forEach((b) => {
          if (Array.isArray(b.crops)) {
            b.crops.forEach((cr) => {
              const name = typeof cr === "object" ? cr.name : cr;
              if (name) validCropNames.add(String(name).toLowerCase());
            });
          }
        });

        if (
          filters.cropName !== "all" &&
          validCropNames.size > 0 &&
          !validCropNames.has(filters.cropName?.toLowerCase())
        ) {
          nextFilters.cropName = "all";
        }
      }

      onChange(nextFilters);
    },
    [filters, cages, beds, cropCycles, onChange, getCropName]
  );

  /**
   * HANDLER: Thay đổi Lồng kính (Auto-sync Nhà kính + Downstream Reset Luống)
   */
  const handleCageChange = useCallback(
    (newCageId) => {
      const nextFilters = {
        ...filters,
        cageId: newCageId,
      };

      if (newCageId !== "all") {
        const foundCage = cages.find(
          (c) => String(c._id || c.id) === String(newCageId)
        );
        if (foundCage) {
          const ghId = getRefId(foundCage.greenhouse);
          if (ghId) nextFilters.greenhouseId = ghId;
        }

        // Kiểm tra Luống có thuộc Lồng này không
        const validBeds = beds.filter(
          (b) => getRefId(b.cage) === String(newCageId)
        );
        if (
          filters.bedId !== "all" &&
          !validBeds.some((b) => String(b._id || b.id) === String(filters.bedId))
        ) {
          nextFilters.bedId = "all";
        }
      }

      onChange(nextFilters);
    },
    [filters, cages, beds, onChange]
  );

  /**
   * HANDLER: Thay đổi Luống (Auto-sync Lồng màng & Nhà kính)
   */
  const handleBedChange = useCallback(
    (newBedId) => {
      const nextFilters = {
        ...filters,
        bedId: newBedId,
      };

      if (newBedId !== "all") {
        const foundBed = beds.find(
          (b) => String(b._id || b.id) === String(newBedId)
        );
        if (foundBed) {
          const ghId = getRefId(foundBed.greenhouse);
          const cId = getRefId(foundBed.cage);
          if (ghId) nextFilters.greenhouseId = ghId;
          if (cId) nextFilters.cageId = cId;
        }
      }

      onChange(nextFilters);
    },
    [filters, beds, onChange]
  );

  /**
   * HANDLER: Thay đổi Vụ trồng (Auto-sync Nhà kính, Lồng, Luống & Cây trồng)
   */
  const handleCropCycleChange = useCallback(
    (newCycleId) => {
      const nextFilters = {
        ...filters,
        cropCycleId: newCycleId,
      };

      if (newCycleId !== "all") {
        const foundCycle = cropCycles.find(
          (c) => String(c._id || c.id) === String(newCycleId)
        );
        if (foundCycle) {
          const ghId = getRefId(foundCycle.greenhouse);
          const cId = getRefId(foundCycle.cage);
          const bId = getRefId(foundCycle.bed);
          if (ghId) nextFilters.greenhouseId = ghId;
          if (cId) nextFilters.cageId = cId;
          if (bId) nextFilters.bedId = bId;

          const cName = getCropName(foundCycle.crop);
          if (cName) nextFilters.cropName = cName;
        }
      }

      onChange(nextFilters);
    },
    [filters, cropCycles, onChange, getCropName]
  );

  /**
   * HANDLER: Thay đổi Cây trồng
   */
  const handleCropChange = useCallback(
    (newCropName) => {
      onChange({
        ...filters,
        cropName: newCropName,
      });
    },
    [filters, onChange]
  );

  /**
   * HANDLER: Xóa toàn bộ bộ lọc
   */
  const resetAllFilters = useCallback(() => {
    onChange({
      ...filters,
      greenhouseId: "all",
      cageId: "all",
      bedId: "all",
      cropCycleId: "all",
      cropName: "all",
      cropId: "all",
    });
  }, [filters, onChange]);

  /**
   * TẠO DANH SÁCH BREADCRUMBS PHỤC VỤ HIỂN THỊ CHIPS
   */
  const activeBreadcrumbs = useMemo(() => {
    const crumbs = [];

    if (greenhouseId && greenhouseId !== "all") {
      const gh = greenhouses.find(
        (g) => String(g._id || g.id) === String(greenhouseId)
      );
      crumbs.push({
        key: "greenhouseId",
        label: gh?.name ? `🏛️ ${gh.name}` : `🏛️ Nhà kính`,
        onRemove: () => handleGreenhouseChange("all"),
      });
    }

    if (cageId && cageId !== "all") {
      const cage = cages.find((c) => String(c._id || c.id) === String(cageId));
      crumbs.push({
        key: "cageId",
        label: cage?.name ? `📦 ${cage.name}` : `📦 Lồng kính`,
        onRemove: () => handleCageChange("all"),
      });
    }

    if (bedId && bedId !== "all") {
      const bed = beds.find((b) => String(b._id || b.id) === String(bedId));
      crumbs.push({
        key: "bedId",
        label: bed?.name ? `🌱 ${bed.name}` : `🌱 Luống`,
        onRemove: () => handleBedChange("all"),
      });
    }

    if (cropCycleId && cropCycleId !== "all") {
      const cycle = cropCycles.find(
        (c) => String(c._id || c.id) === String(cropCycleId)
      );
      crumbs.push({
        key: "cropCycleId",
        label: cycle?.name ? `📅 ${cycle.name}` : `📅 Vụ mùa`,
        onRemove: () => handleCropCycleChange("all"),
      });
    }

    if (cropName && cropName !== "all") {
      crumbs.push({
        key: "cropName",
        label: `🍅 ${cropName}`,
        onRemove: () => handleCropChange("all"),
      });
    }

    return crumbs;
  }, [
    greenhouseId,
    cageId,
    bedId,
    cropCycleId,
    cropName,
    greenhouses,
    cages,
    beds,
    cropCycles,
    handleGreenhouseChange,
    handleCageChange,
    handleBedChange,
    handleCropCycleChange,
    handleCropChange,
  ]);

  return {
    availableCages,
    availableBeds,
    availableCropCycles,
    availableCrops,
    handleGreenhouseChange,
    handleCageChange,
    handleBedChange,
    handleCropCycleChange,
    handleCropChange,
    resetAllFilters,
    activeBreadcrumbs,
    getCropName,
  };
}
